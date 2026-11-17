import type { PoolConnection } from "mysql2/promise";
import { one, q, run, pj, isDup, type Row } from "./db";
import { Fail } from "./auth";
import { APP_URL, withLimit, money } from "./billing";
import { queueMessage, cleanHtml } from "./mail";
import { enqueue } from "./jobs";
import { accessFor, isEmail, nextTimeInZone, personalize } from "./pure";

export const LEAD_STATUSES = ["new", "contacted", "qualified", "demo", "enrolled", "lost"];

// ---------------------------------------------------------------- leads
export type LeadFilter = { q?: string; status?: string; source?: string; course_id?: string; tag?: string; consent?: string };
// One WHERE builder for the list, saved segments, exports and campaign audiences. Always workspace-scoped.
export function leadWhere(wsId: number, f: LeadFilter = {}) {
  const w = ["l.workspace_id = ?"], p: unknown[] = [wsId];
  if (f.q) { w.push("(l.email LIKE ? OR l.name LIKE ? OR l.phone LIKE ?)"); const s = `%${f.q}%`; p.push(s, s, s); }
  if (f.status) { w.push("l.status = ?"); p.push(f.status); }
  if (f.source) { w.push("l.source = ?"); p.push(f.source); }
  if (f.course_id) { w.push("l.course_id = ?"); p.push(Number(f.course_id)); }
  if (f.tag) { w.push("FIND_IN_SET(?, l.tags)"); p.push(f.tag); }
  if (f.consent === "yes") w.push("l.consent = 1 AND l.unsubscribed_at IS NULL");
  if (f.consent === "no") w.push("(l.consent = 0 OR l.unsubscribed_at IS NOT NULL)");
  return { where: w.join(" AND "), params: p };
}
export const MAILABLE = "l.consent = 1 AND l.unsubscribed_at IS NULL AND l.bounced_at IS NULL AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id = l.workspace_id AND s.email = l.email)";

export const activity = (wsId: number, leadId: number, type: string, detail = "", c?: PoolConnection) =>
  run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [wsId, leadId, type, detail.slice(0, 480)], c);

export type LeadInput = { email: string; name?: string; phone?: string; source?: string; utm?: Row; consent?: boolean; consentText?: string; courseId?: number | null; tags?: string; status?: string };
/** Insert-or-update by (workspace, email). New contacts count against the plan limit; updates never do. */
export async function upsertLead(wsId: number, d: LeadInput): Promise<{ id: number; created: boolean }> {
  const email = d.email.trim().toLowerCase();
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  const existing = await one("SELECT id, consent, tags FROM leads WHERE workspace_id=? AND email=?", [wsId, email]);
  const tags = (t: string) => [...new Set(t.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))].join(",").slice(0, 490);
  if (existing) {
    await run(
      `UPDATE leads SET name = IF(?='', name, ?), phone = COALESCE(?, phone), course_id = COALESCE(?, course_id), tags = ?,
         consent = IF(?, 1, consent), consent_at = IF(? AND consent = 0, UTC_TIMESTAMP(), consent_at), consent_text = IF(? AND consent = 0, ?, consent_text) WHERE id=?`,
      [d.name ?? "", d.name ?? "", d.phone || null, d.courseId ?? null, tags(`${existing.tags},${d.tags ?? ""}`), d.consent ? 1 : 0, d.consent ? 1 : 0, d.consent ? 1 : 0, d.consentText ?? null, existing.id],
    );
    return { id: existing.id, created: false };
  }
  try {
    const id = await withLimit(wsId, "contacts", 1, async (c) => {
      const r = await run(
        "INSERT INTO leads (workspace_id, email, name, phone, status, source, utm, consent, consent_at, consent_text, course_id, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        [wsId, email, d.name ?? "", d.phone || null, d.status ?? "new", d.source ?? "manual", d.utm ? JSON.stringify(d.utm) : null, d.consent ? 1 : 0, d.consent ? new Date() : null, d.consent ? d.consentText ?? "Consent recorded" : null, d.courseId ?? null, tags(d.tags ?? "")], c,
      );
      await activity(wsId, r.insertId, "lead.created", `Source: ${d.source ?? "manual"}`, c);
      return r.insertId;
    });
    return { id, created: true };
  } catch (e) {
    if (isDup(e)) return upsertLead(wsId, d); // lost a race with another request for the same email
    throw e;
  }
}

/** Opt-outs outlive the lead record: the address stays in suppressions even if the lead is later deleted or re-imported. */
export async function unsubscribe(wsId: number, email: string, leadId?: number | null) {
  await run("INSERT IGNORE INTO suppressions (workspace_id, email, reason) VALUES (?,?, 'unsubscribe')", [wsId, email]);
  const lead = leadId ? { id: leadId } : await one("SELECT id FROM leads WHERE workspace_id=? AND email=?", [wsId, email]);
  if (!lead) return;
  const r = await run("UPDATE leads SET unsubscribed_at = UTC_TIMESTAMP() WHERE id=? AND workspace_id=? AND unsubscribed_at IS NULL", [lead.id, wsId]);
  if (r.affectedRows) await activity(wsId, lead.id, "unsubscribed", "Opted out of marketing email");
}

// ---------------------------------------------------------------- offers
export function offerPrice(fee: number, o: Row | null) {
  if (!o) return fee;
  return Math.max(0, o.type === "fixed" ? fee - o.value : Math.round(fee * (1 - o.value / 100)));
}
export const offerLive = (o: Row, now = new Date()) => o.status === "active" && (!o.starts_at || o.starts_at <= now) && (!o.ends_at || o.ends_at > now);

/** Claims a slot. The single conditional UPDATE is what makes the redemption limit hold under concurrent requests. */
export async function claimOffer(wsId: number, offerId: number, leadId: number): Promise<"claimed" | "already" | "unavailable"> {
  if (await one("SELECT 1 FROM offer_claims WHERE offer_id=? AND lead_id=?", [offerId, leadId])) return "already";
  const r = await run(
    `UPDATE offers SET claimed_count = claimed_count + 1 WHERE id=? AND workspace_id=? AND status='active'
       AND (starts_at IS NULL OR starts_at <= UTC_TIMESTAMP()) AND (ends_at IS NULL OR ends_at > UTC_TIMESTAMP())
       AND (max_redemptions IS NULL OR claimed_count < max_redemptions)`,
    [offerId, wsId],
  );
  if (!r.affectedRows) return "unavailable";
  try {
    await run("INSERT INTO offer_claims (workspace_id, offer_id, lead_id) VALUES (?,?,?)", [wsId, offerId, leadId]);
  } catch (e) {
    if (!isDup(e)) throw e;
    await run("UPDATE offers SET claimed_count = claimed_count - 1 WHERE id=?", [offerId]); // same lead twice: give the slot back
    return "already";
  }
  await activity(wsId, leadId, "offer.claimed", `Offer #${offerId}`);
  return "claimed";
}

// ---------------------------------------------------------------- enrollments
export async function enroll(wsId: number, e: { leadId: number; courseId: number; batchId?: number | null; offerId?: number | null; amount?: number; source: "manual" | "checkout" | "appx"; paymentRef?: string | null }) {
  const lead = await one("SELECT id FROM leads WHERE id=? AND workspace_id=?", [e.leadId, wsId]);
  const course = await one("SELECT id, name FROM courses WHERE id=? AND workspace_id=?", [e.courseId, wsId]);
  if (!lead || !course) throw new Fail("Lead or course not found.");
  // Attribute to the most recent campaign email this lead received in the last 30 days.
  const camp = await one("SELECT campaign_id FROM messages WHERE workspace_id=? AND lead_id=? AND campaign_id IS NOT NULL AND status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) ORDER BY clicked_at IS NULL, sent_at DESC LIMIT 1", [wsId, e.leadId]);
  let id: number;
  try {
    id = (await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, batch_id, offer_id, campaign_id, amount, source, payment_ref) VALUES (?,?,?,?,?,?,?,?,?)", [
      wsId, e.leadId, e.courseId, e.batchId ?? null, e.offerId ?? null, camp?.campaign_id ?? null, e.amount ?? 0, e.source, e.paymentRef ?? null,
    ])).insertId;
  } catch (err) {
    if (!isDup(err)) throw err;
    // A refunded enrollment can be bought again: reactivate it instead of refusing.
    const old = await one("SELECT id FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='refunded'", [wsId, e.leadId, e.courseId]);
    if (!old) throw new Fail("This lead is already enrolled in that course.");
    await run("UPDATE enrollments SET status='active', refunded_at=NULL, amount=?, source=?, payment_ref=?, created_at=UTC_TIMESTAMP() WHERE id=?", [e.amount ?? 0, e.source, e.paymentRef ?? null, old.id]);
    id = old.id;
  }
  await run("UPDATE leads SET status='enrolled', course_id=? WHERE id=?", [e.courseId, e.leadId]);
  await activity(wsId, e.leadId, "enrolled", `${course.name} (${e.source})`);
  if (e.offerId) {
    await run("INSERT IGNORE INTO offer_claims (workspace_id, offer_id, lead_id) VALUES (?,?,?)", [wsId, e.offerId, e.leadId]);
    const r = await run("UPDATE offer_claims SET status='confirmed', confirmed_at=UTC_TIMESTAMP() WHERE offer_id=? AND lead_id=? AND status<>'confirmed'", [e.offerId, e.leadId]);
    if (r.affectedRows) await run("UPDATE offers SET redeemed_count = redeemed_count + 1 WHERE id=? AND workspace_id=?", [e.offerId, wsId]);
  }
  // Stop admissions and offer reminders for this course; welcome flows are a different category and keep running.
  const stopped = await q(
    `SELECT r.id FROM workflow_runs r JOIN workflows w ON w.id = r.workflow_id
     WHERE r.workspace_id=? AND r.lead_id=? AND r.status='running' AND w.category IN ('admissions','offer') AND (r.course_id IS NULL OR r.course_id = ?)`,
    [wsId, e.leadId, e.courseId],
  );
  if (stopped.length) {
    const ids = stopped.map((r) => r.id);
    await run("UPDATE workflow_runs SET status='cancelled', note='Lead enrolled in this course', finished_at=UTC_TIMESTAMP() WHERE id IN (?)", [ids]);
    await run("UPDATE messages SET status='skipped', error='Lead enrolled' WHERE run_id IN (?) AND status='queued'", [ids]);
  }
  await trigger(wsId, "enrollment.created", e.leadId, { courseId: e.courseId, key: `enr${id}` });
  return id;
}

export async function enrollFromCheckout(cs: Row, paymentRef: string) {
  const d = pj<Row>(cs.data, {});
  if (!d.leadId || !d.courseId) return;
  await enroll(cs.workspace_id, { leadId: d.leadId, courseId: d.courseId, batchId: d.batchId, offerId: d.offerId, amount: cs.amount, source: "checkout", paymentRef }).catch((e) => {
    if (!(e instanceof Fail)) throw e; // already enrolled: a repeated provider event, nothing to do
  });
}

// ---------------------------------------------------------------- workflows
export type Step =
  | { type: "email"; subject: string; html: string }
  | { type: "delay"; mode: "for"; amount: number; unit: "minutes" | "hours" | "days" }
  | { type: "delay"; mode: "until_time"; time: string }
  | { type: "delay"; mode: "before_event"; hours: number }
  | { type: "condition"; field: "status" | "tag" | "enrolled"; op: "is" | "is_not"; value: string }
  | { type: "tag"; tag: string }
  | { type: "status"; status: string };

export const TRIGGERS: Record<string, { label: string; hint: string }> = {
  "lead.created": { label: "New enquiry", hint: "A lead is captured from a form, import or manual entry" },
  "demo.booked": { label: "Demo class booked", hint: "A lead registers on a demo page" },
  "batch.launch": { label: "Batch launching soon", hint: "A batch of the lead's course starts within the chosen number of days" },
  "offer.expiring": { label: "Offer about to expire", hint: "A claimed offer ends within 48 hours and the lead has not enrolled" },
  "enrollment.created": { label: "Enrollment recorded", hint: "A lead buys the course in your Appx app, or staff record it" },
  "payment.cancelled": { label: "Payment cancelled in app", hint: "A student starts paying for a course in your Appx app and cancels" },
  "test.submitted": { label: "Test submitted", hint: "A student submits a test in your Appx app ({{test_title}}, {{marks}}, {{total_marks}})" },
};

const p = (s: string) => `<p>${s}</p>`;
export const WORKFLOW_TEMPLATES: { key: string; name: string; category: string; trigger_type: string; trigger_config?: Row; steps: Step[] }[] = [
  { key: "enquiry", name: "Enquiry follow-up", category: "admissions", trigger_type: "lead.created", steps: [
    { type: "email", subject: "Thanks for your interest in {{course|our courses}}", html: p("Hi {{first_name|there}},") + p("Thank you for enquiring with {{institute}}. Our admissions team will reach out shortly. Reply to this email if you have any questions.") },
    { type: "delay", mode: "for", amount: 2, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Still deciding, {{first_name|there}}?", html: p("Hi {{first_name|there}},") + p("Seats for {{course|our upcoming batches}} are filling up. Would a quick call with a counsellor help?") + p('<a href="{{purchase_link}}">See the course and enroll in the app</a>') },
    { type: "delay", mode: "for", amount: 4, unit: "days" },
    { type: "email", subject: "Last note from {{institute}}", html: p("Hi {{first_name|there}},") + p("We will keep your enquiry open. Whenever you are ready, just reply and we will pick it up from there.") },
  ] },
  { key: "demo", name: "Demo class reminders", category: "admissions", trigger_type: "demo.booked", steps: [
    { type: "email", subject: "Your demo class is confirmed", html: p("Hi {{first_name|there}},") + p("You are registered for the demo class of {{course|our course}} on {{event_date|the scheduled date}}.") },
    { type: "delay", mode: "before_event", hours: 24 },
    { type: "email", subject: "Reminder: demo class tomorrow", html: p("Hi {{first_name|there}},") + p("Your demo class is on {{event_date}}. See you there.") },
    { type: "delay", mode: "before_event", hours: 1 },
    { type: "email", subject: "Starting in 1 hour", html: p("Hi {{first_name|there}}, your demo class starts in about an hour.") },
  ] },
  { key: "batch", name: "Batch launch announcement", category: "admissions", trigger_type: "batch.launch", trigger_config: { days_before: 7 }, steps: [
    { type: "email", subject: "New batch of {{course}} starts {{event_date}}", html: p("Hi {{first_name|there}},") + p("A new batch, {{batch}}, begins on {{event_date}}. Reply to reserve your seat.") },
    { type: "delay", mode: "before_event", hours: 48 },
    { type: "email", subject: "2 days to go: {{batch}}", html: p("Hi {{first_name|there}}, {{batch}} starts on {{event_date}}. A few seats are still open.") },
  ] },
  { key: "offer", name: "Offer expiry reminder", category: "offer", trigger_type: "offer.expiring", steps: [
    { type: "email", subject: "Your offer {{offer}} ends soon", html: p("Hi {{first_name|there}},") + p("The offer you claimed, {{offer}}, ends on {{event_date}}. Complete your enrollment before then to keep it.") },
    { type: "delay", mode: "before_event", hours: 6 },
    { type: "email", subject: "Final hours for {{offer}}", html: p("Hi {{first_name|there}}, this is the last reminder: {{offer}} ends today.") },
  ] },
  { key: "recovery", name: "Payment recovery", category: "admissions", trigger_type: "payment.cancelled", steps: [
    { type: "delay", mode: "for", amount: 30, unit: "minutes" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Your seat in {{course}} is still waiting", html: p("Hi {{first_name|there}},") + p("Your payment for {{course}} did not go through. If something went wrong, you can complete it here:") + p('<a href="{{purchase_link}}">Complete enrollment in the app</a>') + p("Reply to this email if you need help with payment.") },
    { type: "delay", mode: "for", amount: 1, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Need help enrolling, {{first_name|there}}?", html: p("Hi {{first_name|there}},") + p("Many students pay by UPI or EMI in the app. If you have a question about {{course}}, just reply and our team will call you.") + p('<a href="{{purchase_link}}">Open the course</a>') },
  ] },
  { key: "test", name: "Test result follow-up", category: "admissions", trigger_type: "test.submitted", steps: [
    { type: "email", subject: "Your result: {{test_title|your test}}", html: p("Hi {{first_name|there}},") + p("You scored {{marks}} out of {{total_marks}} in {{test_title|the test}}. Our full course helps you close the gap with live classes and detailed solutions.") + p('<a href="{{purchase_link}}">Explore {{course|the full course}}</a>') },
  ] },
  { key: "welcome", name: "Enrollment welcome", category: "welcome", trigger_type: "enrollment.created", steps: [
    { type: "email", subject: "Welcome to {{course}}", html: p("Hi {{first_name|there}},") + p("Welcome to {{institute}}. You are enrolled in {{course}}. We will share your schedule and joining details shortly.") },
    { type: "delay", mode: "for", amount: 1, unit: "days" },
    { type: "tag", tag: "student" },
    { type: "email", subject: "Getting started", html: p("Hi {{first_name|there}}, here is how to get the most out of your first week at {{institute}}.") },
  ] },
];

export function validateSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw) || raw.length > 40) throw new Fail("A workflow needs between 1 and 40 steps.");
  return raw.map((s: Row, i) => {
    const bad = (m: string) => new Fail(`Step ${i + 1}: ${m}`);
    if (s.type === "email") {
      if (!String(s.subject ?? "").trim()) throw bad("email needs a subject.");
      return { type: "email", subject: String(s.subject).slice(0, 190), html: cleanHtml(String(s.html ?? "")) };
    }
    if (s.type === "delay") {
      if (s.mode === "until_time") { if (!/^\d\d:\d\d$/.test(s.time)) throw bad("pick a time."); return { type: "delay", mode: "until_time", time: s.time }; }
      if (s.mode === "before_event") return { type: "delay", mode: "before_event", hours: Math.max(0, Math.min(720, Number(s.hours) || 0)) };
      const amount = Number(s.amount);
      if (!(amount > 0) || amount > 365) throw bad("wait must be between 1 and 365.");
      return { type: "delay", mode: "for", amount, unit: ["minutes", "hours", "days"].includes(s.unit) ? s.unit : "days" };
    }
    if (s.type === "condition") return { type: "condition", field: ["status", "tag", "enrolled"].includes(s.field) ? s.field : "status", op: s.op === "is_not" ? "is_not" : "is", value: String(s.value ?? "").slice(0, 60) };
    if (s.type === "tag") { if (!String(s.tag ?? "").trim()) throw bad("enter a tag."); return { type: "tag", tag: String(s.tag).trim().toLowerCase().slice(0, 40) }; }
    if (s.type === "status") { if (!LEAD_STATUSES.includes(s.status)) throw bad("pick a status."); return { type: "status", status: s.status }; }
    throw bad("unknown step type.");
  });
}

export type TriggerCtx = { courseId?: number | null; batchId?: number | null; offerId?: number | null; pageId?: number | null; eventAt?: Date | null; key?: string; extra?: Record<string, string> };
export async function trigger(wsId: number, type: string, leadId: number, ctx: TriggerCtx = {}) {
  const flows = await q("SELECT id, trigger_config FROM workflows WHERE workspace_id=? AND trigger_type=? AND status='active'", [wsId, type]);
  for (const f of flows) {
    const cfg = pj<Row>(f.trigger_config, {});
    if (cfg.course_id && Number(cfg.course_id) !== Number(ctx.courseId)) continue;
    try {
      const r = await run("INSERT INTO workflow_runs (workspace_id, workflow_id, lead_id, course_id, context, dedupe) VALUES (?,?,?,?,?,?)", [
        wsId, f.id, leadId, ctx.courseId ?? null, JSON.stringify(ctx), `wf${f.id}:l${leadId}:${ctx.key ?? "once"}`,
      ]);
      await enqueue("workflow.step", { runId: r.insertId }, { wsId, dedupe: `run:${r.insertId}:0` });
    } catch (e) {
      if (!isDup(e)) throw e; // this lead already went through this workflow for this event
    }
  }
}

const fmtWhen = (d: Date | null | undefined, tz: string) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "");

export async function mergeVars(ws: Row, lead: Row | null, ctx: TriggerCtx) {
  const courseId = ctx.courseId ?? lead?.course_id;
  const course = courseId ? await one("SELECT name, purchase_url FROM courses WHERE id=? AND workspace_id=?", [courseId, ws.id]) : null;
  const batch = ctx.batchId ? await one("SELECT name FROM batches WHERE id=? AND workspace_id=?", [ctx.batchId, ws.id]) : null;
  const offer = ctx.offerId ? await one("SELECT name, code FROM offers WHERE id=? AND workspace_id=?", [ctx.offerId, ws.id]) : null;
  const name = String(lead?.name ?? "");
  return { first_name: name.split(" ")[0], name, email: lead?.email ?? "", institute: ws.name, course: course?.name ?? "", batch: batch?.name ?? "", offer: offer?.name ?? "", offer_code: offer?.code ?? "", event_date: fmtWhen(ctx.eventAt, ws.timezone),
    test_title: "", marks: "", total_marks: "", amount: "", ...ctx.extra, purchase_link: course?.purchase_url || ctx.extra?.purchase_link || "" };
}

const finish = (id: number, status: string, note = "") => run("UPDATE workflow_runs SET status=?, note=?, finished_at=UTC_TIMESTAMP() WHERE id=? AND status='running'", [status, note, id]);
const later = (run_: Row, at: Date, idx: number, salt = "") => enqueue("workflow.step", { runId: run_.id }, { wsId: run_.workspace_id, runAt: at, dedupe: `run:${run_.id}:${idx}${salt}` });

/** Job handler: advances one run until it hits a delay or the end. State is re-read on every wake-up. */
export async function runStep(runId: number) {
  const r = await one("SELECT * FROM workflow_runs WHERE id=?", [runId]);
  if (!r || r.status !== "running") return;
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [r.workflow_id, r.workspace_id]);
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [r.workspace_id]);
  if (!wf || !ws) return finish(runId, "cancelled", "Workflow removed");
  const steps = pj<Step[]>(r.is_test ? wf.draft_steps : wf.steps, []);
  const ctx = pj<TriggerCtx & { testTo?: string }>(r.context, {});
  if (ctx.eventAt) ctx.eventAt = new Date(ctx.eventAt);
  if (!r.is_test) {
    if (wf.status === "draft") return finish(runId, "cancelled", "Workflow unpublished");
    // Paused workflow or paused workspace: hold the run and look again later instead of dropping it.
    if (wf.status === "paused") return later(r, new Date(Date.now() + 15 * 60000), r.step_index, `:p${Date.now()}`);
    if (accessFor(ws as never) !== "full") return later(r, new Date(Date.now() + 60 * 60000), r.step_index, `:a${Date.now()}`);
  }
  const lead = await one("SELECT * FROM leads WHERE id=? AND workspace_id=?", [r.lead_id, r.workspace_id]);
  if (!lead && !r.is_test) return finish(runId, "cancelled", "Lead removed");

  for (let i = r.step_index; i < steps.length; i++) {
    const s = steps[i];
    if (s.type === "delay" && !r.is_test) {
      let at: Date;
      if (s.mode === "for") at = new Date(Date.now() + s.amount * { minutes: 60000, hours: 3600000, days: 86400000 }[s.unit]);
      else if (s.mode === "until_time") at = nextTimeInZone(s.time, ws.timezone);
      else {
        if (!ctx.eventAt) continue;
        at = new Date(+ctx.eventAt - s.hours * 3600000);
        if (at <= new Date()) { // too late for this reminder: skip it and the email it guards
          if (steps[i + 1]?.type === "email") i++;
          continue;
        }
      }
      await run("UPDATE workflow_runs SET step_index=? WHERE id=?", [i + 1, runId]);
      return later(r, at, i + 1);
    }
    if (s.type === "email") {
      const vars = await mergeVars(ws, lead, ctx);
      await queueMessage({
        wsId: ws.id, leadId: r.is_test ? null : lead!.id, runId, to: r.is_test ? ctx.testTo! : lead!.email,
        subject: (r.is_test ? "[Test] " : "") + personalize(s.subject, vars, false), html: personalize(s.html, vars), dedupe: `wf:${runId}:${i}`,
      });
    } else if (s.type === "condition" && lead) {
      const actual = s.field === "status" ? lead.status === s.value
        : s.field === "tag" ? String(lead.tags).split(",").includes(s.value.toLowerCase())
        : !!(await one("SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=?", [ws.id, lead.id]));
      if (actual !== (s.op === "is")) return finish(runId, "completed", `Stopped at step ${i + 1}: condition not met`);
    } else if (s.type === "tag" && lead && !r.is_test) {
      await run("UPDATE leads SET tags = TRIM(BOTH ',' FROM CONCAT_WS(',', NULLIF(tags,''), ?)) WHERE id=? AND NOT FIND_IN_SET(?, tags)", [s.tag, lead.id, s.tag]);
    } else if (s.type === "status" && lead && !r.is_test) {
      await run("UPDATE leads SET status=? WHERE id=?", [s.status, lead.id]);
    }
    await run("UPDATE workflow_runs SET step_index=? WHERE id=?", [i + 1, runId]);
  }
  return finish(runId, "completed");
}

// ---------------------------------------------------------------- campaigns
export async function campaignAudience(wsId: number, segmentId: number | null) {
  const seg = segmentId ? await one("SELECT filter FROM segments WHERE id=? AND workspace_id=?", [segmentId, wsId]) : null;
  const { where, params } = leadWhere(wsId, pj<LeadFilter>(seg?.filter, {}));
  return { where: `${where} AND ${MAILABLE}`, params };
}
/** Sends in chunks and reschedules itself, so a restart resumes where it stopped and nobody is mailed twice. */
export async function sendCampaignChunk(id: number) {
  const c = await one("SELECT * FROM campaigns WHERE id=?", [id]);
  if (!c || !["scheduled", "sending"].includes(c.status)) return;
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [c.workspace_id]);
  if (!ws || accessFor(ws as never) !== "full") return run("UPDATE campaigns SET status='draft' WHERE id=?", [id]);
  await run("UPDATE campaigns SET status='sending' WHERE id=?", [id]);
  const { where, params } = await campaignAudience(ws.id, c.segment_id);
  const leads = await q(`SELECT l.* FROM leads l WHERE ${where} AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.campaign_id = ? AND m.lead_id = l.id) ORDER BY l.id LIMIT 100`, [...params, id]);
  for (const lead of leads) {
    const vars = await mergeVars(ws, lead, {});
    await queueMessage({ wsId: ws.id, leadId: lead.id, campaignId: id, to: lead.email, subject: personalize(c.subject, vars, false), html: personalize(c.html ?? "", vars), dedupe: `c:${id}:${lead.id}` });
  }
  if (leads.length === 100) return enqueue("campaign.send", { id }, { wsId: ws.id, dedupe: `camp:${id}:${Date.now()}` });
  await run("UPDATE campaigns SET status='sent', sent_at=UTC_TIMESTAMP() WHERE id=?", [id]);
}

// ---------------------------------------------------------------- time-based triggers (called once a minute)
export async function scheduledScan() {
  for (const c of await q("SELECT id, workspace_id FROM campaigns WHERE status='scheduled' AND scheduled_at <= UTC_TIMESTAMP()")) {
    await enqueue("campaign.send", { id: c.id }, { wsId: c.workspace_id, dedupe: `camp:${c.id}` });
  }
  const flows = await q("SELECT workspace_id, trigger_config FROM workflows WHERE trigger_type='batch.launch' AND status='active'");
  for (const f of flows) {
    const days = Number(pj<Row>(f.trigger_config, {}).days_before) || 7;
    const batches = await q("SELECT * FROM batches WHERE workspace_id=? AND launch_notified=0 AND start_date > UTC_TIMESTAMP() AND start_date <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)", [f.workspace_id, days]);
    for (const b of batches) {
      const claimed = await run("UPDATE batches SET launch_notified=1 WHERE id=? AND launch_notified=0", [b.id]);
      if (!claimed.affectedRows) continue;
      const leads = await q("SELECT id FROM leads l WHERE l.workspace_id=? AND l.course_id=? AND l.status<>'enrolled'", [b.workspace_id, b.course_id]);
      for (const l of leads) await trigger(b.workspace_id, "batch.launch", l.id, { courseId: b.course_id, batchId: b.id, eventAt: b.start_date, key: `b${b.id}` });
    }
  }
  const offers = await q(
    `SELECT o.* FROM offers o WHERE o.status='active' AND o.expiry_notified=0 AND o.ends_at > UTC_TIMESTAMP() AND o.ends_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 48 HOUR)
       AND EXISTS (SELECT 1 FROM workflows w WHERE w.workspace_id=o.workspace_id AND w.trigger_type='offer.expiring' AND w.status='active')`,
  );
  for (const o of offers) {
    const claimed = await run("UPDATE offers SET expiry_notified=1 WHERE id=? AND expiry_notified=0", [o.id]);
    if (!claimed.affectedRows) continue;
    for (const cl of await q("SELECT lead_id FROM offer_claims WHERE offer_id=? AND status='claimed'", [o.id])) {
      await trigger(o.workspace_id, "offer.expiring", cl.lead_id, { courseId: o.course_id, offerId: o.id, eventAt: o.ends_at, key: `o${o.id}` });
    }
  }
  await run("UPDATE offers SET status='expired' WHERE status='active' AND ends_at IS NOT NULL AND ends_at <= UTC_TIMESTAMP()");
  await run("UPDATE offer_claims c JOIN offers o ON o.id=c.offer_id SET c.status='expired' WHERE c.status='claimed' AND o.status='expired'");
}

// ---------------------------------------------------------------- landing pages
export const PAGE_TYPES: Record<string, string> = { course: "Course", batch: "Batch", demo: "Demo class", scholarship: "Scholarship", offer: "Offer" };
export type PageContent = { headline: string; subheadline: string; body: string; highlights: string[]; cta: string; consent: string; eventAt: string | null; checkout: boolean; askPhone: boolean; seoTitle: string; seoDescription: string };
export function defaultPage(type: string, name: string): PageContent {
  const t: Record<string, [string, string, string]> = {
    course: [`Master ${name}`, "Live classes, expert faculty and structured practice.", "Request details"],
    batch: [`New batch: ${name}`, "Limited seats. Reserve yours today.", "Reserve my seat"],
    demo: [`Free demo class: ${name}`, "Experience a live class before you decide.", "Book my demo"],
    scholarship: [`Scholarship for ${name}`, "Merit and need-based support for deserving students.", "Apply now"],
    offer: [`Special offer on ${name}`, "Enroll before the offer ends.", "Claim offer"],
  };
  const [headline, subheadline, cta] = t[type] ?? t.course;
  return { headline, subheadline, body: "<p>Tell students what they will learn, who teaches it and how classes run.</p>", highlights: ["Live interactive classes", "Doubt-solving sessions", "Recorded lectures and notes"], cta, consent: "I agree to receive emails about courses and admissions. I can unsubscribe at any time.", eventAt: null, checkout: false, askPhone: true, seoTitle: "", seoDescription: "" };
}
export const pageUrl = (wsSlug: string, pageSlug: string) => `${APP_URL()}/p/${wsSlug}/${pageSlug}`;
export { money };
