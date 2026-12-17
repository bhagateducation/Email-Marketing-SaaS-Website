import type { PoolConnection } from "mysql2/promise";
import { bump } from "./live";
import { one, q, run, tx, pj, isDup, type Row } from "./db";
import { Fail } from "./auth";
import { APP_URL, withLimit, money } from "./billing";
import { queueMessage, cleanHtml } from "./mail";
import { enqueue } from "./jobs";
import { emails as pack } from "./email-templates";
import { isDesigned, pastelHtml } from "./pastel";
import { fromParagraphs, kitForTrigger, toneOf } from "./pastel-kits";
import { REVENUE_PACK } from "./revenue-automations.ts";
import { timerHours } from "./pure";
import { emailWorkReady } from "./sending-engine";
export { timerHours };
import { audienceSql, parseAudience } from "./audience";
import { accessFor, autoMailAllowed, dayAtInZone, isEmail, nextTimeInZone, personalize, leadKindSql, courseKind, randomToken } from "./pure";
import { searchSql } from "./search";
import { callDecision } from "./calls-db";
import { PLACEHOLDER_DOMAIN } from "./appx-map";

export const LEAD_STATUSES = ["new", "contacted", "qualified", "demo", "enrolled", "lost"];

// ---------------------------------------------------------------- leads
export type LeadFilter = { q?: string; status?: string; source?: string; course_id?: string; tag?: string; consent?: string; smart?: string; bought?: string; bought_course?: string; not_course?: string; created_from?: string; created_to?: string; msg_campaign?: string; msg_state?: string; msg_workflow?: string; kind?: string; audience?: unknown };

const BOUGHT = "EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id = l.workspace_id AND e.lead_id = l.id AND e.status = 'active')";
const TAG = (t: string) => `FIND_IN_SET('${t}', l.tags)`; // constants only, never user input
const RMSG = (cond: string) => `EXISTS (SELECT 1 FROM messages rm WHERE rm.workspace_id = l.workspace_id AND rm.lead_id = l.id AND rm.campaign_id = ? AND ${cond})`;
/** Retarget audiences: students who got a given campaign and did (not) open it, click it, buy, or whose email failed. `n` = how many times the campaign id is used. */
export const RETARGET: Record<string, { label: string; sql: string; n: number }> = {
  not_opened: { label: "didn't open", sql: `${RMSG("rm.status = 'sent'")} AND NOT ${RMSG("rm.opened_at IS NOT NULL")}`, n: 2 },
  no_click: { label: "opened, didn't click", sql: `${RMSG("rm.opened_at IS NOT NULL")} AND NOT ${RMSG("rm.clicked_at IS NOT NULL")}`, n: 2 },
  clicked_not_bought: { label: "clicked, didn't buy", sql: `${RMSG("rm.clicked_at IS NOT NULL")} AND NOT ${BOUGHT}`, n: 1 },
  failed: { label: "failed to deliver", sql: RMSG("rm.status IN ('failed','bounced')"), n: 1 },
};
/** The part of the lead score that needs no look at the emails. */
export const SCORE_BASE = `((${TAG("cancelled-payment")} > 0) * 30 + (${TAG("appx:hot")} > 0) * 25 + (${TAG("demo")} > 0) * 20 + (${TAG("score:high")} > 0) * 15
  + (${TAG("test-taker")} > 0) * 10 + (${TAG("app-user")} > 0) * 5 + (l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)) * 10)`;
/**
 * Lead score 0-100: how likely a student is to buy soon. Built only from signals the app and emails give us.
 * Hot >= 50, warm >= 25. Constants only, never user input.
 */
export const SCORE_SQL = `LEAST(100, ${SCORE_BASE}
  + (EXISTS (SELECT 1 FROM messages sm WHERE sm.workspace_id = l.workspace_id AND sm.lead_id = l.id AND sm.clicked_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY))) * 15
  + (EXISTS (SELECT 1 FROM messages sm WHERE sm.workspace_id = l.workspace_id AND sm.lead_id = l.id AND sm.opened_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY))) * 5)`;
const LAPSED = "NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id = l.workspace_id AND e.lead_id = l.id AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY))";
// Building blocks for student categories. Constants only, never user input.
const ACTIVE_BUY = "e.workspace_id = l.workspace_id AND e.lead_id = l.id AND e.status = 'active'";
const TESTISH = "c.name REGEXP 'test|mock|quiz|practice'"; // test series and mock tests, by course name
const BUY_TESTS = `EXISTS (SELECT 1 FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE ${ACTIVE_BUY} AND ${TESTISH})`;
const BUY_COURSES = `EXISTS (SELECT 1 FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE ${ACTIVE_BUY} AND NOT ${TESTISH})`;
const BUY_PAID = `EXISTS (SELECT 1 FROM enrollments e WHERE ${ACTIVE_BUY} AND e.amount > 0)`;
const SPENT = `(SELECT COALESCE(SUM(e.amount), 0) FROM enrollments e WHERE ${ACTIVE_BUY})`;
const BUYS = `(SELECT COUNT(*) FROM enrollments e WHERE ${ACTIVE_BUY})`;
const BUY_RECENT = `EXISTS (SELECT 1 FROM enrollments e WHERE ${ACTIVE_BUY} AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY))`;
// Bought from an email: the purchase came from a campaign, or within 7 days of clicking one of our emails.
const BUY_FROM_EMAIL = `EXISTS (SELECT 1 FROM enrollments e WHERE ${ACTIVE_BUY} AND (e.campaign_id IS NOT NULL OR EXISTS (SELECT 1 FROM messages sm
  WHERE sm.workspace_id = e.workspace_id AND sm.lead_id = e.lead_id AND sm.clicked_at IS NOT NULL AND e.created_at BETWEEN sm.clicked_at AND DATE_ADD(sm.clicked_at, INTERVAL 7 DAY))))`;
const MSG = (cond: string) => `EXISTS (SELECT 1 FROM messages sm WHERE sm.workspace_id = l.workspace_id AND sm.lead_id = l.id AND ${cond})`;
const EMAILED = MSG("sm.status = 'sent'");
const OPENED_30 = MSG("sm.opened_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)");
const CLICKED_30 = MSG("sm.clicked_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)");
const EVER_OPENED = MSG("sm.opened_at IS NOT NULL");
const QUIET_90 = `NOT EXISTS (SELECT 1 FROM lead_activities a WHERE a.workspace_id = l.workspace_id AND a.lead_id = l.id AND a.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY))`;
const FROM_ADS = `(l.source REGEXP 'meta|facebook|instagram|google|youtube|ads' OR l.utm REGEXP 'facebook|instagram|meta|google|youtube|"fb"|"ig"')`;
// A student who arrived with only a phone number has a placeholder address (lib/appx-map.ts PLACEHOLDER_DOMAIN): never mailable.
const REAL_EMAIL = `l.email NOT LIKE '%@${PLACEHOLDER_DOMAIN}'`;
const CAN_MAIL = `l.consent = 1 AND l.unsubscribed_at IS NULL AND l.bounced_at IS NULL AND ${REAL_EMAIL}`;

/** Section a category is listed under in filters and audience pickers. */
export const SEGMENT_GROUPS = ["Buyers", "Not bought yet", "Hot, warm and cold", "Email engagement", "App activity", "Contact and source"] as const;
/** Audiences built from what the Appx webhooks tell us. Tags are written by lib/appx.ts. */
export const SMART_SEGMENTS: Record<string, { label: string; desc: string; sql: string; subject: string; body: string; group?: (typeof SEGMENT_GROUPS)[number] }> = {
  signup_not_bought: { label: "Signed up, not bought", desc: "Installed your app and signed up but never purchased", sql: `${TAG("app-user")} AND NOT ${BOUGHT}`, group: "Not bought yet",
    subject: "{{first_name|Hi}}, your first course is waiting", body: "You signed up on our app but have not started a course yet. Here is what students are joining this week." },
  demo_not_bought: { label: "Demo taken, not bought", desc: "Asked for a demo and have not purchased", sql: `${TAG("demo")} AND NOT ${BOUGHT}`, group: "Not bought yet",
    subject: "How was your demo, {{first_name|there}}?", body: "Thanks for trying our demo. Students who join after a demo usually ask about fees and schedule; reply and we will help." },
  cancelled_not_bought: { label: "Cancelled payment, not bought", desc: "Started paying in the app and stopped", sql: `${TAG("cancelled-payment")} AND NOT ${BOUGHT}`, group: "Not bought yet",
    subject: "Your seat is still available", body: "Your payment did not complete. If something went wrong, you can finish enrolling in the app in under a minute." },
  hot_not_bought: { label: "Hot leads from app", desc: "Appx marked them hot on a cancelled payment and they have not bought", sql: `${TAG("appx:hot")} AND NOT ${BOUGHT}`, group: "Hot, warm and cold",
    subject: "Quick help with your enrollment", body: "We saw you were about to join. Reply with your phone number and a counsellor will call you." },
  test_takers_not_bought: { label: "Took a test, not bought", desc: "Attempted a test in the app and never purchased", sql: `${TAG("test-taker")} AND NOT ${BOUGHT}`, group: "App activity",
    subject: "Turn your test score into a selection", body: "You have started practising with us. The full course adds live classes, solutions and a study plan." },
  low_score: { label: "Low scorers (under 40%)", desc: "Latest test score under 40%", sql: TAG("score:low"), group: "App activity",
    subject: "A simple plan to raise your score", body: "Your last test was tough. Here is a step-by-step plan our toppers follow to improve fast." },
  high_score_not_bought: { label: "Top scorers (70%+), not bought", desc: "Scored 70% or more and have not purchased", sql: `${TAG("score:high")} AND NOT ${BOUGHT}`, group: "App activity",
    subject: "You are selection material, {{first_name|there}}", body: "Your score puts you ahead of most aspirants. Lock in your preparation with the full course." },
  buyers: { label: "All buyers", desc: "Have at least one active purchase", sql: BOUGHT, group: "Buyers",
    subject: "Something new for our students", body: "As one of our students, you get first access to this." },
  refunded: { label: "Refunded", desc: "Received a refund", sql: TAG("refunded"), group: "Buyers",
    subject: "We would value your feedback", body: "We are sorry the course was not the right fit. Could you tell us what we could do better?" },
  test_takers: { label: "All test takers", desc: "Attempted at least one test in the app", sql: TAG("test-taker"), group: "App activity",
    subject: "A new test is live", body: "A new test is live in the app. Attempt it this week and see where you stand." },
  app_users: { label: "All app signups", desc: "Everyone who signed up in your app", sql: TAG("app-user"), group: "App activity",
    subject: "News from {{institute}}", body: "Here is what is new in the app this week." },
  hot_score_not_bought: { label: "Hot leads (score 50+), not bought", desc: "Most likely to buy soon: demos, cancelled payments, high scores, recent email clicks", sql: `${SCORE_BASE} >= 30 AND ${SCORE_SQL} >= 50 AND NOT ${BOUGHT}`, group: "Hot, warm and cold",
    subject: "{{first_name|Hi}}, your seat is waiting", body: "You are very close to joining. Reply to this email or call us and we will help you finish enrolling today." },
  lapsed_buyers: { label: "Past buyers, nothing in 90 days", desc: "Bought before but not in the last 90 days: ready for the next course or a renewal", sql: `${BOUGHT} AND ${LAPSED}`, group: "Buyers",
    subject: "Your next step after {{course}}", body: "You did great with your last course. Here is what our students take next, with a loyalty price for you." },
  never_bought: { label: "Everyone who has not bought", desc: "Every lead without an active purchase", sql: `NOT ${BOUGHT}`, group: "Not bought yet",
    subject: "Admissions are open", body: "Here is what is new at our institute this month." },
  // ---- more categories for marketing
  purchased: { group: "Buyers", label: "Purchased students (paid)", desc: "Paid for at least one course or test series", sql: BUY_PAID,
    subject: "Something new for our students", body: "As one of our students, you get first access to this." },
  course_buyers: { group: "Buyers", label: "Bought a full course", desc: "Have a course that is not only a test series", sql: BUY_COURSES,
    subject: "Add the test series to your course", body: "Practise with full mock tests to see exactly where you stand before the exam." },
  test_series_only: { group: "Buyers", label: "Only test series bought", desc: "Bought a test series or mock tests, but no full course", sql: `${BUY_TESTS} AND NOT ${BUY_COURSES}`,
    subject: "Your tests show what to study next", body: "You have been practising with our tests. The full course adds live classes and a study plan to raise your score." },
  test_series_buyers: { group: "Buyers", label: "All test series buyers", desc: "Bought any test series or mock tests", sql: BUY_TESTS,
    subject: "New mock test is live", body: "A fresh full-length mock test is live in the app. Attempt it this week." },
  bought_from_email: { group: "Buyers", label: "Bought after an email", desc: "Purchase came from a campaign, or within 7 days of clicking our email", sql: BUY_FROM_EMAIL,
    subject: "Thank you for joining, {{first_name|there}}", body: "Here is how to get the most from your course in the first week." },
  repeat_buyers: { group: "Buyers", label: "Repeat buyers (2+ purchases)", desc: "Bought two or more courses or test series", sql: `${BUYS} >= 2`,
    subject: "A loyalty price, just for you", body: "You have trusted us more than once. Here is an early-access price on our next batch." },
  big_spenders: { group: "Buyers", label: "Big spenders (₹5,000+)", desc: "Spent ₹5,000 or more in total", sql: `${SPENT} >= 5000`,
    subject: "Priority seat for our top students", body: "You are one of our most committed students. Reserve your seat in the next batch before it opens." },
  recent_buyers: { group: "Buyers", label: "Bought in last 30 days", desc: "New students: welcome and onboarding", sql: BUY_RECENT,
    subject: "Your first week plan", body: "Welcome aboard. Here is a simple plan for your first week with us." },
  free_only: { group: "Not bought yet", label: "Free course only", desc: "Joined a free course or offer, never paid", sql: `${BOUGHT} AND NOT ${BUY_PAID}`,
    subject: "Ready for the full course?", body: "You have tried our free content. The full course adds everything you need for selection." },
  new_not_bought: { group: "Not bought yet", label: "New this week, not bought", desc: "Joined in the last 7 days and have not bought", sql: `l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) AND NOT ${BOUGHT}`,
    subject: "Welcome, {{first_name|there}}", body: "Thanks for joining. Here is where most students start, and a welcome price for this week." },
  month_not_bought: { group: "Not bought yet", label: "Joined this month, not bought", desc: "Joined in the last 30 days and have not bought", sql: `l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) AND NOT ${BOUGHT}`,
    subject: "Still deciding? Here is what students say", body: "Read how students like you cleared their exam with us." },
  demo_test_not_bought: { group: "Not bought yet", label: "Demo + test taken, not bought", desc: "Took a demo and a test, still not bought: very close to buying", sql: `${TAG("demo")} AND ${TAG("test-taker")} AND NOT ${BOUGHT}`,
    subject: "You have done the hard part", body: "You took the demo and the test. Join today and start the full course right away." },
  warm_not_bought: { group: "Hot, warm and cold", label: "Warm leads (score 25 to 49)", desc: "Interested but not ready: nurture with tips and proof", sql: `${SCORE_SQL} BETWEEN 25 AND 49 AND NOT ${BOUGHT}`,
    subject: "3 mistakes that cost aspirants their selection", body: "Here are the three mistakes we see most, and how our students avoid them." },
  cold_not_bought: { group: "Hot, warm and cold", label: "Cold leads (score under 25)", desc: "Little activity: send light, useful content", sql: `${SCORE_SQL} < 25 AND NOT ${BOUGHT}`,
    subject: "Free study material for you", body: "A free set of notes and a practice test, made by our faculty." },
  quiet_90: { group: "Hot, warm and cold", label: "Gone quiet (90 days), not bought", desc: "No activity in 90 days and never bought: win-back", sql: `${QUIET_90} AND NOT ${BOUGHT}`,
    subject: "We saved your seat", body: "It has been a while. Here is what is new, and a comeback offer for this week." },
  clicked_not_bought: { group: "Email engagement", label: "Clicked an email, not bought", desc: "Clicked one of our emails in the last 30 days and did not buy", sql: `${CLICKED_30} AND NOT ${BOUGHT}`,
    subject: "Any questions before you join?", body: "You were looking at the course. Reply with any question and we will answer personally." },
  opened_not_clicked: { group: "Email engagement", label: "Opened, never clicked (30 days)", desc: "Read our emails but did not click: try a different offer", sql: `${OPENED_30} AND NOT ${CLICKED_30}`,
    subject: "One link, everything you need", body: "Here is the one page that explains the course, fees and batch dates." },
  never_opened: { group: "Email engagement", label: "Never opened an email", desc: "Got our emails but never opened one: try a new subject line", sql: `${EMAILED} AND NOT ${EVER_OPENED}`,
    subject: "{{first_name|Hi}}, is this still useful for you?", body: "We will keep it short. Tell us if you still want updates about your exam." },
  never_emailed: { group: "Email engagement", label: "Never emailed, can email", desc: "Can receive email but we have never sent them one", sql: `NOT ${EMAILED} AND ${CAN_MAIL}`,
    subject: "Welcome to {{institute}}", body: "Here is who we are and how we help students clear their exam." },
  unsubscribed: { group: "Email engagement", label: "Unsubscribed", desc: "Asked to stop emails: reach them by call or ads instead", sql: "l.unsubscribed_at IS NOT NULL",
    subject: "", body: "" },
  bounced: { group: "Email engagement", label: "Email bounced", desc: "Their email address does not work: call to get the right one", sql: "l.bounced_at IS NOT NULL",
    subject: "", body: "" },
  callable_not_bought: { group: "Contact and source", label: "Have phone, not bought", desc: "Call list: have a phone number and have not bought", sql: `l.phone IS NOT NULL AND l.phone <> '' AND NOT ${BOUGHT}`,
    subject: "", body: "" },
  no_phone: { group: "Contact and source", label: "No phone number", desc: "Ask for a phone number in your next email", sql: "(l.phone IS NULL OR l.phone = '')",
    subject: "Get batch updates on WhatsApp", body: "Reply with your phone number and we will send batch dates and offers on WhatsApp." },
  from_ads: { group: "Contact and source", label: "Came from ads", desc: "Came from Meta, Google or YouTube ads", sql: FROM_ADS,
    subject: "Thanks for your interest, {{first_name|there}}", body: "You asked about our course. Here are the fees, batch dates and a free demo." },
  from_ads_not_bought: { group: "Contact and source", label: "From ads, not bought", desc: "Ad leads who have not bought: follow up fast", sql: `${FROM_ADS} AND NOT ${BOUGHT}`,
    subject: "Your free demo is ready", body: "Watch a free demo class and see how we teach before you decide." },
};


// One WHERE builder for the list, saved segments, exports and campaign audiences. Always workspace-scoped.
export function leadWhere(wsId: number, f: LeadFilter = {}) {
  const w = ["l.workspace_id = ?"], p: unknown[] = [wsId];
  if (f.smart && SMART_SEGMENTS[f.smart]) w.push(`(${SMART_SEGMENTS[f.smart].sql})`);
  if (f.q) { const sq = searchSql(f.q); if (sq) { w.push(`(${sq.sql})`); p.push(...sq.params); } } // indexed: email prefix, phone digits or full-text words (lib/search.ts)
  if (f.status) { w.push("l.status = ?"); p.push(f.status); }
  if (f.source) { w.push("l.source = ?"); p.push(f.source); }
  if (f.course_id) { w.push("l.course_id = ?"); p.push(Number(f.course_id)); }
  if (f.tag) { w.push("FIND_IN_SET(?, l.tags)"); p.push(f.tag); }
  // "Non-paid batch": leads who have (or have not) bought one course, or any course.
  const boughtSql = f.bought_course ? "EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id = l.workspace_id AND e.lead_id = l.id AND e.status = 'active' AND e.course_id = ?)" : BOUGHT;
  if (f.bought === "yes" || f.bought === "no") { w.push(f.bought === "no" ? `NOT ${boughtSql}` : boughtSql); if (f.bought_course) p.push(Number(f.bought_course)); }
  if (f.not_course) { w.push("NOT EXISTS (SELECT 1 FROM enrollments e2 WHERE e2.workspace_id = l.workspace_id AND e2.lead_id = l.id AND e2.status = 'active' AND e2.course_id = ?)"); p.push(Number(f.not_course)); }
  const rt = RETARGET[f.msg_state ?? ""];
  if (f.msg_campaign && rt) { w.push(`(${rt.sql})`); for (let i = 0; i < rt.n; i++) p.push(Number(f.msg_campaign)); }
  if (f.kind && leadKindSql(f.kind)) w.push(leadKindSql(f.kind));
  // Automatic emails whose delivery failed and never went through later for the same automation.
  if (f.msg_workflow) {
    const j = "FROM messages rm JOIN workflow_runs wr ON wr.id = rm.run_id WHERE rm.workspace_id = l.workspace_id AND rm.lead_id = l.id AND wr.workflow_id = ?";
    w.push(`EXISTS (SELECT 1 ${j} AND rm.status IN ('failed','bounced')) AND NOT EXISTS (SELECT 1 ${j} AND rm.status = 'sent')`); p.push(Number(f.msg_workflow), Number(f.msg_workflow));
  }
  // Date filter: leads created in [created_from, created_to) (ISO times).
  if (f.created_from && !isNaN(Date.parse(f.created_from))) { w.push("l.created_at >= ?"); p.push(new Date(f.created_from)); }
  if (f.created_to && !isNaN(Date.parse(f.created_to))) { w.push("l.created_at < ?"); p.push(new Date(f.created_to)); }
  // A segment saved from the Audience page ({ kind: "audience", audience: {...} }): its dates count back from now each time it is used.
  if (f.audience) { const a = audienceSql(wsId, parseAudience(f.audience), new Date()); w.push(`l.id IN (SELECT aud.lead_id FROM (${a.sql}) aud)`); p.push(...a.params); }
  if (f.consent === "yes") w.push("l.consent = 1 AND l.unsubscribed_at IS NULL");
  if (f.consent === "no") w.push("(l.consent = 0 OR l.unsubscribed_at IS NOT NULL)");
  return { where: w.join(" AND "), params: p };
}
export const MAILABLE = `${CAN_MAIL} AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id = l.workspace_id AND s.email = l.email)`;

export const activity = (wsId: number, leadId: number, type: string, detail = "", c?: PoolConnection) =>
  run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [wsId, leadId, type, detail.slice(0, 480)], c);

export type LeadInput = { email: string; name?: string; phone?: string; source?: string; utm?: Row; consent?: boolean; consentText?: string; courseId?: number | null; tags?: string; status?: string; fillOnly?: boolean };
/** Insert-or-update by (workspace, email). New contacts count against the plan limit; updates never do. */
export async function upsertLead(wsId: number, d: LeadInput): Promise<{ id: number; created: boolean }> {
  const email = d.email.trim().toLowerCase();
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  bump(wsId); // new or updated student: open pages of this business refresh (after this write commits)
  const existing = await one("SELECT id, consent, tags FROM leads WHERE workspace_id=? AND email=?", [wsId, email]);
  const tags = (t: string) => [...new Set(t.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))].join(",").slice(0, 490);
  if (existing) {
    await run(
      // From a public form anyone can type any email, so there the saved name, phone and course are only filled in, never replaced.
      `UPDATE leads SET ${d.fillOnly ? "name = IF(name IS NULL OR name='', ?, name), phone = IF(phone IS NULL OR phone='', ?, phone), course_id = COALESCE(course_id, ?)" : "name = IF(?='', name, ?), phone = COALESCE(?, phone), course_id = COALESCE(?, course_id)"}, tags = ?,
         consent_at = IF(? AND consent = 0, UTC_TIMESTAMP(), consent_at), consent_text = IF(? AND consent = 0, ?, consent_text), consent = IF(?, 1, consent) WHERE id=?`,
      // consent last: MariaDB applies assignments left to right, so the proof columns must see the old consent value
      [...(d.fillOnly ? [d.name || null, d.phone || null, d.courseId ?? null] : [d.name ?? "", d.name ?? "", d.phone || null, d.courseId ?? null]), tags(`${existing.tags},${d.tags ?? ""}`), d.consent ? 1 : 0, d.consent ? 1 : 0, d.consentText ?? null, d.consent ? 1 : 0, existing.id],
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
export async function validateManualEnrollment(wsId: number, input: { courseId: number | null; batchId: number | null; offerId: number | null; amount: number | null }) {
  const { courseId, batchId, offerId, amount } = input;
  if (!courseId || !(await one("SELECT id FROM courses WHERE id=? AND workspace_id=? AND active=1", [courseId, wsId]))) throw new Fail("Choose an active course.");
  if (batchId && !(await one("SELECT id FROM batches WHERE id=? AND workspace_id=? AND course_id=?", [batchId, wsId, courseId]))) throw new Fail("That batch does not belong to the chosen course.");
  if (offerId && !(await one("SELECT id FROM offers WHERE id=? AND workspace_id=? AND status='active' AND (course_id IS NULL OR course_id=?)", [offerId, wsId, courseId]))) throw new Fail("Choose an active offer for this course.");
  if (amount === null || amount < 0 || amount > 2147483647) throw new Fail("Enter a valid amount paid.");
  return { courseId, batchId, offerId, amount };
}
export async function enroll(wsId: number, e: { leadId: number; courseId: number; batchId?: number | null; offerId?: number | null; amount?: number; source: "manual" | "checkout" | "appx"; paymentRef?: string | null }) {
  bump(wsId);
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
    await run("UPDATE messages SET status='skipped', error='Lead enrolled' WHERE run_id IN (?) AND status IN ('queued','paused')", [ids]);
  }
  await trigger(wsId, "enrollment.created", e.leadId, { courseId: e.courseId, key: `enr${id}` });
  return id;
}

export async function enrollFromCheckout(cs: Row, paymentRef: string) {
  const d = pj<Row>(cs.data, {});
  if (!d.leadId || !d.courseId) throw new Fail("Checkout is missing its lead or course.");
  await enroll(cs.workspace_id, { leadId: d.leadId, courseId: d.courseId, batchId: d.batchId, offerId: d.offerId, amount: cs.amount, source: "checkout", paymentRef });
}

// ---------------------------------------------------------------- workflows
export type Step =
  | { type: "email"; subject: string; html: string; id?: string } // id: stays the same when steps are moved, so a queued email finds its own step
  | { type: "delay"; mode: "for"; amount: number; unit: "minutes" | "hours" | "days" }
  | { type: "delay"; mode: "until_time"; time: string }
  | { type: "delay"; mode: "day_at"; days: number; time: string } // day N after the event (0 = same day) at HH:MM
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
  "test.submitted": { label: "Test submitted", hint: "A student submits a test in your Appx app ({{test_title}}, {{marks}}, {{total_marks}}, {{score_percent}})" },
  "app.signup": { label: "Signed up in app", hint: "A student signs up in your Appx app" },
  "payment.refunded": { label: "Payment refunded", hint: "Appx reports a refund for a purchase" },
  "course.expiring": { label: "Course access expiring", hint: "Starts at purchase; use “before event” waits to email before the access expiry date ({{expiry_date}})" },
};
/** Triggers whose runs keep going after the student buys (the rest stop for that course on enrollment). */
export const WELCOME_TRIGGERS = ["enrollment.created", "course.expiring", "payment.refunded"];

const p = (s: string) => `<p>${s}</p>`;
type FlowTpl = { key: string; name: string; category: string; trigger_type: string; trigger_config?: Row; steps: Step[] };
const RAW_FLOWS: FlowTpl[] = [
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
  // Emails go to the student with the payment link of the SAME batch they tried to buy ({{purchase_link}}), a button and a short persuasive message.
  { key: "recovery", name: "Payment recovery", category: "admissions", trigger_type: "payment.cancelled", steps: [
    { type: "delay", mode: "for", amount: 1, unit: "hours" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", ...pack().recovery1 },
    { type: "delay", mode: "day_at", days: 1, time: "06:00" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", ...pack().recovery2 },
    { type: "delay", mode: "day_at", days: 3, time: "06:00" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", ...pack().recovery3 },
  ] },
  { key: "test", name: "Test result follow-up", category: "admissions", trigger_type: "test.submitted", steps: [
    { type: "email", ...pack().test },
  ] },
  { key: "welcome", name: "Enrollment welcome", category: "welcome", trigger_type: "enrollment.created", steps: [
    { type: "email", subject: "Welcome to {{course}}", html: p("Hi {{first_name|there}},") + p("Welcome to {{institute}}. You are enrolled in {{course}}. We will share your schedule and joining details shortly.") },
    { type: "delay", mode: "for", amount: 1, unit: "days" },
    { type: "tag", tag: "student" },
    { type: "email", subject: "Getting started", html: p("Hi {{first_name|there}}, here is how to get the most out of your first week at {{institute}}.") },
  ] },
  // Appx app pack: one automation per webhook event.
  { key: "app-signup", name: "App signup nurture", category: "admissions", trigger_type: "app.signup", steps: [
    { type: "email", subject: "Welcome to {{institute}}, {{first_name|there}}", html: p("Hi {{first_name|there}},") + p("Thanks for signing up on the {{institute}} app. You can start with free tests and demo classes right inside the app.") + p("Reply to this email if you want help choosing the right course.") },
    { type: "delay", mode: "for", amount: 1, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Which exam are you preparing for?", html: p("Hi {{first_name|there}},") + p("Tell us your target exam and we will suggest the best batch, test series and study plan for you. Just reply to this email.") },
    { type: "delay", mode: "for", amount: 3, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Students are joining this week", html: p("Hi {{first_name|there}},") + p("New students joined {{institute}} this week. Seats in live batches are limited; open the app to see current courses and offers.") },
  ] },
  { key: "app-demo", name: "Demo lead follow-up", category: "admissions", trigger_type: "demo.booked", steps: [
    { type: "email", ...pack().demo },
    { type: "delay", mode: "for", amount: 1, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Any questions about {{course|the course}}?", html: p("Hi {{first_name|there}},") + p("Most students ask about the schedule, fees and study material. Reply with your question and our team will answer personally.") + p('<a href="{{purchase_link}}">See the course</a>') },
    { type: "delay", mode: "for", amount: 3, unit: "days" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "Last reminder: {{course|your course}}", html: p("Hi {{first_name|there}},") + p("This is our last reminder about {{course|the course}} you tried. We would love to have you in the batch.") + p('<a href="{{purchase_link}}">Join now</a>') },
  ] },
  { key: "test-low", name: "Low score coaching", category: "admissions", trigger_type: "test.submitted", steps: [
    { type: "condition", field: "tag", op: "is", value: "score:low" },
    { type: "email", subject: "{{score_percent}}% in {{test_title|your test}}: here is how to improve", html: p("Hi {{first_name|there}},") + p("You scored {{marks}} out of {{total_marks}} in {{test_title|the test}}. Do not worry: the first few tests are about finding gaps.") + p("Revise the questions you got wrong, then attempt the next test within 3 days. Our full course adds live doubt-solving and detailed solutions.") },
  ] },
  { key: "test-high", name: "Top scorer offer", category: "admissions", trigger_type: "test.submitted", steps: [
    { type: "condition", field: "tag", op: "is", value: "score:high" },
    { type: "condition", field: "enrolled", op: "is_not", value: "yes" },
    { type: "email", subject: "{{score_percent}}%! You are ahead of most aspirants", html: p("Hi {{first_name|there}},") + p("Great work: {{marks}} out of {{total_marks}} in {{test_title|the test}}. Students who score like this and join a full course have the best selection chances.") + p("Reply to this email to get the best batch for you.") },
  ] },
  { key: "renewal", name: "Renewal reminder", category: "welcome", trigger_type: "course.expiring", steps: [
    { type: "delay", mode: "before_event", hours: 168 },
    { type: "email", subject: "Your access to {{course}} ends on {{expiry_date}}", html: p("Hi {{first_name|there}},") + p("Your access to {{course}} ends on {{expiry_date}}. Renew in the app to keep your classes, notes and tests.") + p('<a href="{{purchase_link}}">Renew in the app</a>') },
    { type: "delay", mode: "before_event", hours: 24 },
    { type: "email", subject: "Last day of access to {{course}}", html: p("Hi {{first_name|there}},") + p("Your access to {{course}} ends tomorrow. Renew now so your preparation does not stop.") + p('<a href="{{purchase_link}}">Renew now</a>') },
  ] },
  { key: "refund", name: "Refund feedback", category: "welcome", trigger_type: "payment.refunded", steps: [
    { type: "email", subject: "Your refund from {{institute}}", html: p("Hi {{first_name|there}},") + p("Your refund of ₹{{amount}} has been processed. We are sorry the course was not the right fit.") + p("Could you reply with one line on what we could do better? It helps us improve for every student.") },
  ] },
  ...REVENUE_PACK,
];
/** The ready-made workflows with every email in the Soft Pastel design that fits its trigger and product type. */
export const WORKFLOW_TEMPLATES: FlowTpl[] = RAW_FLOWS.map((t) => {
  const kit = kitForTrigger(t.trigger_type, String(t.trigger_config?.kind ?? ""));
  return { ...t, steps: t.steps.map((st) => (st.type === "email" && !isDesigned(st.html) ? { ...st, html: pastelHtml(fromParagraphs(kit, st.subject, st.html, { alertTone: toneOf(kit) })) } : st)) };
});
/** Workflow templates that run on Appx webhook events, installed together from the Appx marketing page. */
export const APPX_PACK = ["app-signup", "app-demo", "recovery", "welcome", "test-low", "test-high", "renewal", "refund", "enquiry"];

export function validateSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw) || raw.length > 40) throw new Fail("A workflow needs between 1 and 40 steps.");
  return raw.map((s: Row, i) => {
    const bad = (m: string) => new Fail(`Step ${i + 1}: ${m}`);
    if (s.type === "email") {
      if (!String(s.subject ?? "").trim()) throw bad("email needs a subject.");
      return { type: "email", subject: String(s.subject).slice(0, 190), html: cleanHtml(String(s.html ?? "")), id: /^[a-z0-9]{6,16}$/.test(String(s.id ?? "")) ? String(s.id) : randomToken(5) };
    }
    if (s.type === "delay") {
      if (s.mode === "until_time") { if (!/^\d\d:\d\d$/.test(s.time)) throw bad("pick a time."); return { type: "delay", mode: "until_time", time: s.time }; }
      if (s.mode === "day_at") {
        if (!/^\d\d:\d\d$/.test(s.time)) throw bad("pick a time.");
        return { type: "delay", mode: "day_at", days: Math.max(0, Math.min(60, Math.round(Number(s.days) || 0))), time: s.time };
      }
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

export type TriggerCtx = { timerHours?: number; courseId?: number | null; batchId?: number | null; offerId?: number | null; pageId?: number | null; eventAt?: Date | null; key?: string; extra?: Record<string, string> };
/** The product type of a course (its own setting, else from its name); null when the event names no course. */
async function kindOfCourse(wsId: number, courseId?: number | null) {
  if (!courseId) return null;
  const c = await one("SELECT name, kind FROM courses WHERE id=? AND workspace_id=?", [courseId, wsId]);
  return c ? courseKind(String(c.name), c.kind) : null;
}
/**
 * Deletes students completely: their enrollments (so revenue and reports no longer count them), offer claims, scholarship applications,
 * automation runs, emails (waiting ones never go out), app events and activity. All or nothing. Opt-outs and bounces stay in
 * `suppressions`, so deleting and re-importing cannot email someone who said no.
 */
export async function deleteLeads(wsId: number, ids: number[]) {
  if (!ids.length) return 0;
  return tx(async (c) => {
    for (const t of ["enrollments", "offer_claims", "scholarship_applications", "workflow_runs", "messages", "inbound_events", "lead_activities", "intent_signals", "call_logs"])
      await run(`DELETE FROM ${t} WHERE workspace_id=? AND lead_id IN (?)`, [wsId, ids], c);
    return (await run("DELETE FROM leads WHERE workspace_id=? AND id IN (?)", [wsId, ids], c)).affectedRows;
  });
}

/** Starts the matching automations for an event. `onlyFlow` starts just that one (a batch launch tells each automation at its own time). */
export async function trigger(wsId: number, type: string, leadId: number, ctx: TriggerCtx = {}, onlyFlow?: number) {
  // Nothing automatic starts until your business switches this email type on (Email automation page).
  // A workflow set to "send by hand" only collects the student; its emails go when someone presses Send on the workflow page.
  const auto = autoMailAllowed((await one("SELECT automail FROM workspaces WHERE id=?", [wsId]))?.automail, type);
  // A course switched off (Courses page) gets no automatic emails.
  if (ctx.courseId && (await courseOff(wsId, ctx.courseId))) return;
  const flows = await q("SELECT id, trigger_config FROM workflows WHERE workspace_id=? AND trigger_type=? AND status='active'", [wsId, type]);
  // A counsellor's call: "not interested" or "bought" for this course stops its sales automations here. An "interested" pause does
  // not drop the event: the run starts and advanceRun holds its emails until the pause ends (lib/calls.ts autoDecision).
  if (flows.length && !WELCOME_TRIGGERS.includes(type) && (await callDecision(wsId, leadId, ctx.courseId)).action === "stop") return;
  const kind = flows.length ? await kindOfCourse(wsId, ctx.courseId) : null;
  // A product type with its own automation (say "Test series: payment recovery") gets only that one, not the "All products" one as well.
  const ownFlow = new Set(flows.map((f) => pj<Row>(f.trigger_config, {})).filter((c) => c.kind && (c.manual || auto)).map((c) => String(c.kind)));
  for (const f of flows) {
    if (onlyFlow && Number(f.id) !== onlyFlow) continue;
    const cfg = pj<Row>(f.trigger_config, {});
    if (!cfg.manual && !auto) continue;
    if (cfg.course_id && Number(cfg.course_id) !== Number(ctx.courseId)) continue;
    // An automation made for one product type only runs when the course in the event is of that type.
    if (cfg.kind && kind !== cfg.kind) continue;
    if (!cfg.kind && !cfg.course_id && kind && ownFlow.has(kind)) continue;
    try {
      const r = await run("INSERT INTO workflow_runs (workspace_id, workflow_id, lead_id, course_id, context, dedupe, status) VALUES (?,?,?,?,?,?,?)", [
        wsId, f.id, leadId, ctx.courseId ?? null, JSON.stringify(ctx), `wf${f.id}:l${leadId}:${ctx.key ?? "once"}`, cfg.manual ? "manual" : "running",
      ]);
      if (!cfg.manual) await enqueue("workflow.step", { runId: r.insertId }, { wsId, dedupe: `run:${r.insertId}:0` });
    } catch (e) {
      if (!isDup(e)) throw e; // this lead already went through this workflow for this event
    }
  }
}

const fmtWhen = (d: Date | null | undefined, tz: string) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "");

export async function mergeVars(ws: Row, lead: Row | null, ctx: TriggerCtx, loadedCourse?: Row | null) {
  const courseId = ctx.courseId ?? lead?.course_id;
  const course = loadedCourse !== undefined ? loadedCourse : courseId ? await one("SELECT name, purchase_url, fee FROM courses WHERE id=? AND workspace_id=?", [courseId, ws.id]) : null;
  const batch = ctx.batchId ? await one("SELECT name FROM batches WHERE id=? AND workspace_id=?", [ctx.batchId, ws.id]) : null;
  const offer = ctx.offerId ? await one("SELECT name, code FROM offers WHERE id=? AND workspace_id=?", [ctx.offerId, ws.id]) : null;
  const name = String(lead?.name ?? "");
  return { first_name: name.split(" ")[0], name, email: lead?.email ?? "", institute: ws.name, course: course?.name ?? "", batch: batch?.name ?? "", offer: offer?.name ?? "", offer_code: offer?.code ?? "", event_date: fmtWhen(ctx.eventAt, ws.timezone),
    test_title: "", marks: "", total_marks: "", score_percent: "", expiry_date: "", exam_link: "{{exam_link}}", ...ctx.extra,
    // The app often leaves the amount out of a cancelled-payment event; the course fee keeps {{amount}} (and the price box) filled.
    amount: ctx.extra?.amount || (Number(course?.fee) > 0 ? String(Math.round(Number(course?.fee))) : ""),
    // The live timer in an email ends this long after the email is written (the automation's setting, else 2 hours).
    timer_end: String(Math.floor(Date.now() / 1000) + Math.round(timerHours(ctx.timerHours) * 3600)), purchase_link: course?.purchase_url || ctx.extra?.purchase_link || "" };
}

const finish = (id: number, status: string, note = "") => run("UPDATE workflow_runs SET status=?, note=?, finished_at=UTC_TIMESTAMP() WHERE id=? AND status='running'", [status, note, id]);
const later = (run_: Row, at: Date, idx: number, salt = "") => enqueue("workflow.step", { runId: run_.id }, { wsId: run_.workspace_id, runAt: at, dedupe: `run:${run_.id}:${idx}${salt}` });

export type ManualSend = { wsId: number; wfId: number; idx: number; from: string; to: string; skipBought: boolean; after?: number; rank?: number; priority?: boolean; key?: string };
const leadPriority = (alias: string) => `IF(${alias}.tags LIKE '%appx:hot%', 0, IF(${alias}.tags LIKE '%appx:warm%' OR ${alias}.status IN ('qualified','demo'), 1, 2))`;
/**
 * Job: one email of a "send by hand" workflow to the students it collected in a period, 200 at a time; each chunk queues the next.
 * Everything is re-read here (the workflow may have been edited since the click). Each student gets each email once (message dedupe).
 */
export async function manualSendChunk(p: ManualSend) {
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [p.wfId, p.wsId]);
  const st = wf ? pj<Step[]>(wf.steps, [])[p.idx] : null;
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [p.wsId]);
  if (!wf || !ws || !st || st.type !== "email") return;
  const rank = leadPriority("l");
  const runs = await q(p.priority
    ? `SELECT r.id,r.lead_id,r.course_id,r.context,${rank} mail_rank FROM workflow_runs r JOIN leads l ON l.id=r.lead_id AND l.workspace_id=r.workspace_id WHERE r.workspace_id=? AND r.workflow_id=? AND r.status='manual' AND r.created_at >= ? AND r.created_at < ? AND (${rank}>? OR (${rank}=? AND r.id>?)) ORDER BY mail_rank,r.id LIMIT 200`
    : "SELECT id, lead_id, course_id, context FROM workflow_runs WHERE workspace_id=? AND workflow_id=? AND status='manual' AND created_at >= ? AND created_at < ? AND id > ? ORDER BY id LIMIT 200",
    p.priority ? [p.wsId, wf.id, new Date(p.from), new Date(p.to), p.rank ?? 0, p.rank ?? 0, p.after ?? 0] : [p.wsId, wf.id, new Date(p.from), new Date(p.to), p.after ?? 0]);
  for (const r of runs) {
    const lead = await one("SELECT * FROM leads WHERE id=? AND workspace_id=?", [r.lead_id, p.wsId]);
    if (!lead) continue;
    if (p.skipBought && (await one(`SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=? AND status='active'${r.course_id ? " AND course_id=?" : ""} LIMIT 1`, [p.wsId, lead.id, ...(r.course_id ? [r.course_id] : [])]))) continue;
    const tctx: TriggerCtx = { ...pj<TriggerCtx>(r.context, {}), timerHours: pj<Row>(wf.trigger_config, {}).timer_hours };
    if (tctx.eventAt) tctx.eventAt = new Date(tctx.eventAt);
    const vars = await mergeVars(ws, lead, tctx);
    const mid = await queueMessage({ wsId: p.wsId, leadId: lead.id, runId: r.id, to: lead.email, subject: personalize(st.subject, vars, false), html: personalize(st.html, vars), dedupe: `wf:${r.id}:${p.idx}`, stepId: st.id });
    if (mid) await run("UPDATE workflow_runs SET step_index=GREATEST(step_index, ?) WHERE id=?", [p.idx + 1, r.id]);
  }
  if (runs.length === 200) {
    const last = Number(runs[runs.length - 1].id);
    const nextRank = p.priority ? Number(runs[runs.length - 1].mail_rank) : undefined;
    await enqueue("workflow.manual_send", { ...p, after: last, ...(p.priority ? { rank: nextRank } : {}) }, { wsId: p.wsId, dedupe: `manual:${wf.id}:${p.idx}:${p.key ?? p.from}:${nextRank ?? "legacy"}:${last}` });
  }
}

/** Job handler: advances one run until it hits a delay or the end. State is re-read on every wake-up. */
/** True when this course is switched off on the Courses page: its automations stop and its emails are not sent. */
export async function courseOff(wsId: number, courseId: unknown) {
  return !!courseId && !!(await one("SELECT 1 FROM courses WHERE id=? AND workspace_id=? AND active=0", [courseId, wsId]));
}

export async function runStep(runId: number) {
  return tx(() => advanceRun(runId));
}

async function advanceRun(runId: number) {
  const r = await one("SELECT * FROM workflow_runs WHERE id=? FOR UPDATE", [runId]);
  if (!r || r.status !== "running") return;
  if (r.next_run_at && new Date(r.next_run_at) > new Date()) return later(r, new Date(r.next_run_at), r.step_index);
  await run("UPDATE workflow_runs SET next_run_at=NULL WHERE id=?", [runId]);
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
    // Switched off after this run started: stop instead of sending later.
    if (!autoMailAllowed(ws.automail, wf.trigger_type)) return finish(runId, "cancelled", "Automatic emails of this type are switched off");
  }
  const lead = await one("SELECT * FROM leads WHERE id=? AND workspace_id=?", [r.lead_id, r.workspace_id]);
  if (!lead && !r.is_test) return finish(runId, "cancelled", "Lead removed");
  if (!r.is_test && (await courseOff(r.workspace_id, r.course_id))) return finish(runId, "cancelled", "Course is switched off");

  for (let i = r.step_index; i < steps.length; i++) {
    const s = steps[i];
    if (s.type === "delay" && !r.is_test) {
      let at: Date;
      if (s.mode === "for") at = new Date(Date.now() + s.amount * { minutes: 60000, hours: 3600000, days: 86400000 }[s.unit]);
      else if (s.mode === "until_time") at = nextTimeInZone(s.time, ws.timezone);
      else if (s.mode === "day_at") {
        at = dayAtInZone(new Date(r.created_at), s.days, s.time, ws.timezone);
        if (at <= new Date()) continue; // that moment has passed: go on at once
      }
      else {
        if (!ctx.eventAt) continue;
        at = new Date(+ctx.eventAt - s.hours * 3600000);
        if (at <= new Date()) { // too late for this reminder: skip it and the email it guards
          if (steps[i + 1]?.type === "email") i++;
          continue;
        }
      }
      return tx(async () => {
        await run("UPDATE workflow_runs SET step_index=?,next_run_at=? WHERE id=?", [i + 1, at, runId]);
        await later(r, at, i + 1);
      });
    }
    if (s.type === "email") {
      // Sales emails follow the counsellor's calls: held while the student said "interested" (7 days), stopped for a course they
      // turned down or bought. Welcome, expiry and refund emails always go.
      if (!r.is_test && lead && !WELCOME_TRIGGERS.includes(wf.trigger_type)) {
        const d = await callDecision(ws.id, lead.id, r.course_id);
        if (d.action === "stop") return finish(runId, "cancelled", "Stopped by a call result");
        if (d.action === "hold") return tx(async () => {
          await run("UPDATE workflow_runs SET step_index=?, next_run_at=? WHERE id=?", [i, d.until, runId]);
          await later(r, d.until, i, `:call${+d.until}`);
        });
      }
      const vars = await mergeVars(ws, lead, { ...ctx, timerHours: pj<Row>(wf.trigger_config, {}).timer_hours });
      await queueMessage({
        wsId: ws.id, leadId: r.is_test ? null : lead!.id, runId, to: r.is_test ? ctx.testTo! : lead!.email,
        subject: (r.is_test ? "[Test] " : "") + personalize(s.subject, vars, false), html: personalize(s.html, vars), dedupe: `wf:${runId}:${i}`, stepId: s.id,
      });
    } else if (s.type === "condition" && lead) {
      const actual = s.field === "status" ? lead.status === s.value
        : s.field === "tag" ? String(lead.tags).split(",").includes(s.value.toLowerCase())
        : !!(await one("SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=? AND status='active'", [ws.id, lead.id])); // a refund is not a purchase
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
/** The workspace's saved segment for a smart audience, created on first use so campaigns can point at it. */
export async function smartSegmentId(wsId: number, key: string) {
  const def = SMART_SEGMENTS[key];
  if (!def) throw new Fail("Unknown audience.");
  return segmentFor(wsId, `App: ${def.label}`, { smart: key });
}
/** Reuses the saved segment with exactly this filter, or creates it. */
export async function segmentFor(wsId: number, name: string, f: LeadFilter) {
  const filter = JSON.stringify(f);
  const found = await one("SELECT id FROM segments WHERE workspace_id=? AND filter=?", [wsId, filter]);
  return found ? (found.id as number) : (await run("INSERT INTO segments (workspace_id, name, filter) VALUES (?,?,?)", [wsId, name.slice(0, 120), filter])).insertId;
}
/** Campaign audience picker value -> segment id (null = everyone mailable). Values: smart:key, seg:id, course_open:id, course_not:id, course_yes:id. */
export async function audienceSegment(wsId: number, value: string) {
  const [kind, raw] = value.split(":");
  if (!kind) return null;
  if (kind === "smart") return smartSegmentId(wsId, raw);
  const id = Number(raw);
  if (kind === "seg") { if (!(await one("SELECT id FROM segments WHERE id=? AND workspace_id=?", [id, wsId]))) throw new Fail("Segment not found."); return id; }
  const c = await one("SELECT id, name FROM courses WHERE id=? AND workspace_id=?", [id, wsId]);
  if (!c) throw new Fail("Course not found.");
  if (kind === "course_open") return segmentFor(wsId, `${c.name}: interested, not paid`, { course_id: String(id), bought: "no", bought_course: String(id) });
  if (kind === "course_not") return segmentFor(wsId, `${c.name}: everyone not enrolled`, { bought: "no", bought_course: String(id) });
  if (kind === "cross") {
    const other = await one("SELECT id, name FROM courses WHERE id=? AND workspace_id=?", [Number(value.split(":")[2]), wsId]);
    if (!other) throw new Fail("Course not found.");
    return segmentFor(wsId, `Bought ${c.name}, not ${other.name}`, { bought: "yes", bought_course: String(id), not_course: String(other.id) });
  }
  if (kind === "course_yes") return segmentFor(wsId, `${c.name}: enrolled students`, { bought: "yes", bought_course: String(id) });
  throw new Fail("Choose an audience.");
}
export async function campaignAudience(wsId: number, segmentId: number | null) {
  const seg = segmentId ? await one("SELECT filter FROM segments WHERE id=? AND workspace_id=?", [segmentId, wsId]) : null;
  if (segmentId && !seg) throw new Fail("The campaign audience was removed. Select a valid audience before sending.");
  const { where, params } = leadWhere(wsId, pj<LeadFilter>(seg?.filter, {}));
  return { where: `${where} AND ${MAILABLE}`, params };
}
/** Sends in chunks and reschedules itself, so a restart resumes where it stopped and nobody is mailed twice. */
export async function sendCampaignChunk(id: number, after = 0, version = 0, rank?: number) {
  return tx(() => campaignChunk(id, version, after, rank));
}

async function campaignChunk(id: number, version: number, after: number, rank?: number) {
  const c = await one("SELECT * FROM campaigns WHERE id=? FOR UPDATE", [id]);
  if (!c || !["scheduled", "sending"].includes(c.status)) return;
  if (Number(c.schedule_version) !== version || (c.scheduled_at && new Date(c.scheduled_at) > new Date())) return;
  if (c.audience_queued_at) return;
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [c.workspace_id]);
  if (!ws || accessFor(ws as never) === "blocked") return run("UPDATE campaigns SET status='draft' WHERE id=?", [id]);
  await run("UPDATE campaigns SET status='sending' WHERE id=?", [id]);
  const { where, params } = await campaignAudience(ws.id, c.segment_id);
  const priority = after === 0 || rank != null;
  const order = leadPriority("l");
  const leads = await q(priority
    ? `SELECT l.*,${order} mail_rank FROM leads l WHERE ${where} AND (${order}>? OR (${order}=? AND l.id>?)) AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.campaign_id = ? AND m.lead_id = l.id) ORDER BY mail_rank,l.id LIMIT 100`
    : `SELECT l.* FROM leads l WHERE ${where} AND l.id > ? AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.campaign_id = ? AND m.lead_id = l.id) ORDER BY l.id LIMIT 100`,
    priority ? [...params, rank ?? 0, rank ?? 0, after, id] : [...params, after, id]);
  const courseIds = [...new Set(leads.map((lead) => lead.course_id).filter(Boolean))];
  const courses = new Map((courseIds.length ? await q("SELECT id,name,purchase_url,fee FROM courses WHERE workspace_id=? AND id IN (?)", [ws.id, courseIds]) : []).map((course) => [course.id, course]));
  for (const lead of leads) {
    const vars = await mergeVars(ws, lead, {}, courses.get(lead.course_id) ?? null);
    await queueMessage({ wsId: ws.id, leadId: lead.id, campaignId: id, to: lead.email, subject: personalize(c.subject, vars, false), html: personalize(c.html ?? "", vars), dedupe: `c:${id}:${lead.id}` });
  }
  if (leads.length === 100) {
    const last = leads[leads.length - 1];
    return enqueue("campaign.send", { id, version, after: last.id, ...(priority ? { rank: Number(last.mail_rank) } : {}) }, { wsId: ws.id, dedupe: `camp:${id}:v${version}:${priority ? last.mail_rank : "legacy"}:${last.id}` });
  }
  await run("UPDATE campaigns SET audience_queued_at=UTC_TIMESTAMP() WHERE id=?", [id]);
}

// ---------------------------------------------------------------- time-based triggers (called once a minute)
export async function scheduledScan() {
  await run("UPDATE campaigns c SET c.status='sent', c.sent_at=UTC_TIMESTAMP() WHERE c.status='sending' AND c.audience_queued_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','sending','paused'))");
  for (const c of await q(`SELECT id, workspace_id, schedule_version FROM campaigns WHERE status='scheduled' AND scheduled_at <= UTC_TIMESTAMP() AND ${emailWorkReady("campaigns.workspace_id")}`)) {
    await enqueue("campaign.send", { id: c.id, version: c.schedule_version }, { wsId: c.workspace_id, dedupe: `camp:${c.id}:v${c.schedule_version}` });
  }
  // Each batch-launch automation tells each batch once, at its own "days before" (one says 7 days, another 2 days: each at its time).
  // The marker includes the start date; each student is still told about a batch once per automation (the run key).
  const flows = await q(`SELECT id, workspace_id, trigger_config FROM workflows WHERE trigger_type='batch.launch' AND status='active' AND ${emailWorkReady("workflows.workspace_id")}`);
  for (const f of flows) {
    const days = Number(pj<Row>(f.trigger_config, {}).days_before) || 7;
    const batches = await q("SELECT * FROM batches WHERE workspace_id=? AND start_date > UTC_TIMESTAMP() AND start_date <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)", [f.workspace_id, days]);
    for (const b of batches) {
      const at = +new Date(b.start_date);
      const claimed = await run("INSERT IGNORE INTO rate_limits (k, n, reset_at) VALUES (?, 1, DATE_ADD(?, INTERVAL 3 DAY))", [`launch:${f.id}:${b.id}:${at}`, b.start_date]);
      if (!claimed.affectedRows) continue;
      await run("UPDATE batches SET launch_notified=1 WHERE id=?", [b.id]);
      // Who already bought is read from enrollments (the truth), not from the lead's pipeline label, which a refund does not change.
      const leads = await q("SELECT id FROM leads l WHERE l.workspace_id=? AND l.course_id=? AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.course_id=l.course_id AND e.status='active')", [b.workspace_id, b.course_id]);
      for (const l of leads) await trigger(b.workspace_id, "batch.launch", l.id, { courseId: b.course_id, batchId: b.id, eventAt: b.start_date, key: `b${b.id}` }, Number(f.id)); // same key as before, so students told before this change are not told twice
    }
  }
  const offers = await q(
    `SELECT o.* FROM offers o WHERE o.status='active' AND o.expiry_notified=0 AND o.ends_at > UTC_TIMESTAMP() AND o.ends_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 48 HOUR)
       AND ${emailWorkReady("o.workspace_id")}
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
