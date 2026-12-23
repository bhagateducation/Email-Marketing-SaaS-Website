"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { one, q, run, tx, pj, updateWsJson, type Row } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, wsCtx, type Result } from "@/lib/auth";
import { withLimit } from "@/lib/billing";
import { APPX_PACK, audienceSegment, campaignAudience, mergeVars, RETARGET, segmentFor, SMART_SEGMENTS, smartSegmentId, timerHours, TRIGGERS, validateSteps, WELCOME_TRIGGERS, WORKFLOW_TEMPLATES, type ManualSend, type Step, type TriggerCtx } from "@/lib/domain";
import { spanOf } from "@/lib/range";
import { cleanHtml, queueMessage } from "@/lib/mail";
import { enqueue } from "@/lib/jobs";
import { templateLibrary } from "@/lib/email-templates";
import { REVENUE_PACK_KEYS } from "@/lib/revenue-automations";
import { SOCIALS } from "@/lib/kinds";
import { KINDS, activeHalt, autoMailAllowed, escapeHtml, isEmail, personalize, randomToken, readAutoMail, readMailPrefs, zonedToUtc } from "@/lib/pure";
import { validateSendingPolicy } from "@/lib/sending-policy";
import { forget } from "@/lib/memo";
import { refreshSendingEngine } from "@/lib/sending-engine";

// ---------------------------------------------------------------- templates & campaigns
export const saveTemplate = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "template.save");
  const id = n(fd, "id"), name = s(fd, "name").slice(0, 120), subject = s(fd, "subject").slice(0, 190);
  if (s(fd, "intent") !== "delete" && (!name || !subject)) throw new Fail("Enter a name and subject.");
  if (s(fd, "intent") === "delete") await run("DELETE FROM templates WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  else if (id) await run("UPDATE templates SET name=?, subject=?, html=? WHERE id=? AND workspace_id=?", [name, subject, cleanHtml(s(fd, "html")), id, ctx.ws.id]);
  else await run("INSERT INTO templates (workspace_id, name, subject, html) VALUES (?,?,?,?)", [ctx.ws.id, name, subject, cleanHtml(s(fd, "html"))]);
  revalidatePath(`/w/${slug}/campaigns`, "layout");
});

/** One template's email, read when its editor opens (the gallery itself never loads the bodies). */
export async function loadTemplate(slug: string, id: number): Promise<string | null> {
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return null;
  const t = await one("SELECT html FROM templates WHERE id=? AND workspace_id=?", [Number(id) || 0, ctx.ws.id]);
  return t ? String(t.html ?? "") : null;
}

export const createCampaign = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.create");
  const name = s(fd, "name").slice(0, 160);
  if (!name) throw new Fail("Name the campaign.");
  const tpl = n(fd, "template_id") ? await one("SELECT subject, html FROM templates WHERE id=? AND workspace_id=?", [n(fd, "template_id"), ctx.ws.id]) : null;
  const seg = await audienceSegment(ctx.ws.id, s(fd, "audience"));
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, name, tpl?.subject ?? "", tpl?.html ?? "<p>Hi {{first_name|there}},</p><p>Write your message here.</p>", seg, ctx.user.id]);
  forget(`campaign-list|${ctx.ws.id}`);
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

/** Retarget: a new DRAFT campaign for the students of a sent campaign who did (not) open it, click it or buy, or whose email failed. Nothing is sent until the user presses Send. */
export const retargetCampaign = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.retarget");
  const state = s(fd, "state"), rt = RETARGET[state];
  const c = await one("SELECT * FROM campaigns WHERE id=? AND workspace_id=? AND status IN ('sent','sending')", [n(fd, "campaign_id"), ctx.ws.id]);
  if (!c || !rt) throw new Fail("Choose a sent campaign and who to retarget.");
  const seg = await segmentFor(ctx.ws.id, `${c.name}: ${rt.label}`, { msg_campaign: String(c.id), msg_state: state });
  const subject = state === "not_opened" && !/^reminder:/i.test(String(c.subject)) ? `Reminder: ${c.subject}`.slice(0, 190) : String(c.subject);
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, `Retarget: ${c.name} (${rt.label})`.slice(0, 160), subject, c.html, seg, ctx.user.id]);
  forget(`campaign-list|${ctx.ws.id}`);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "campaign.retargeted", target: String(r.insertId), meta: { from: c.id, state } });
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

/** Automatic emails that failed to deliver cannot be retargeted like a campaign: this makes a DRAFT campaign with the same message for the students who never got it. Nothing is sent until Send is pressed. */
export const retryWorkflowFailed = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.retry_automatic");
  const wf = await one("SELECT id, name FROM workflows WHERE id=? AND workspace_id=?", [n(fd, "workflow_id"), ctx.ws.id]);
  if (!wf) throw new Fail("Automation not found.");
  // Sent emails hold one student's merged text, so the draft takes the automation's own template (its first email step) instead; the user reviews it before sending.
  const full = await one("SELECT steps, draft_steps FROM workflows WHERE id=?", [wf.id]);
  const step = pj<{ type: string; subject?: string; html?: string }[]>(full?.steps || full?.draft_steps, []).find((x) => x.type === "email" && x.html);
  if (!step) throw new Fail("This automation has no email step to copy.");
  const m = { subject: step.subject ?? "", html: step.html };
  const seg = await segmentFor(ctx.ws.id, `${wf.name}: failed to deliver`, { msg_workflow: String(wf.id) });
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, `Retry: ${wf.name} (failed to deliver)`.slice(0, 160), String(m.subject).slice(0, 190), m.html, seg, ctx.user.id]);
  forget(`campaign-list|${ctx.ws.id}`);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "campaign.retry_automatic", target: String(r.insertId), meta: { workflow: wf.id } });
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

async function draftCampaign(wsId: number, id: number | null) {
  const c = await one("SELECT * FROM campaigns WHERE id=? AND workspace_id=?", [id, wsId]);
  if (!c) throw new Fail("Campaign not found.");
  return c;
}

export const saveCampaign = act(async (slug: string, _p: Result, fd: FormData) => {
  const intent = s(fd, "intent") || "save";
  if (!["save", "test", "send", "schedule", "cancel"].includes(intent)) throw new Fail("Unknown action.");
  const ctx = await wsAction(slug, intent === "save" || intent === "test" ? "campaigns.manage" : "campaigns.send", `campaign.${intent}`);
  const id = n(fd, "id");
  const c = await draftCampaign(ctx.ws.id, id);
  if (intent === "cancel") {
    const r = await run("UPDATE campaigns SET status='draft', scheduled_at=NULL, schedule_version=schedule_version+1 WHERE id=? AND workspace_id=? AND status='scheduled'", [id, ctx.ws.id]);
    if (!r.affectedRows) throw new Fail("Only a scheduled campaign can be cancelled.");
    forget(`campaign-list|${ctx.ws.id}`);
    revalidatePath(`/w/${slug}/campaigns`, "layout");
    return { ok: "Schedule cancelled. The campaign is a draft again." };
  }
  if (c.status !== "draft") throw new Fail("This campaign has already been scheduled or sent and can no longer be edited.");
  const subject = s(fd, "subject").slice(0, 190), html = cleanHtml(s(fd, "html")), segmentId = n(fd, "segment_id");
  if (segmentId && !(await one("SELECT id FROM segments WHERE id=? AND workspace_id=?", [segmentId, ctx.ws.id]))) throw new Fail("Segment not found.");
  await run("UPDATE campaigns SET name=?, subject=?, html=?, segment_id=? WHERE id=? AND workspace_id=?", [s(fd, "name").slice(0, 160) || c.name, subject, html, segmentId, id, ctx.ws.id]);
  revalidatePath(`/w/${slug}/campaigns`, "layout");
  if (intent === "save") return { ok: "Draft saved" };
  if (!subject || !html.replace(/<[^>]+>/g, "").trim()) throw new Fail("Add a subject and some content first.");

  if (intent === "test") {
    const vars = await mergeVars(ctx.ws, { name: ctx.user.name, email: ctx.user.email }, {});
    await queueMessage({ wsId: ctx.ws.id, to: ctx.user.email, subject: "[Test] " + personalize(subject, vars, false), html: personalize(html, vars), campaignId: null, dedupe: `test:${id}:${randomToken(4)}` });
    return { ok: `Test queued to ${ctx.user.email}. It arrives within a minute and counts as one send.` };
  }
  const { where, params } = await campaignAudience(ctx.ws.id, segmentId);
  const count = Number((await one(`SELECT COUNT(*) n FROM leads l WHERE ${where}`, params))!.n);
  if (!count) throw new Fail("No one in this audience can be emailed. Recipients need marketing consent and must not be unsubscribed or bounced.");
  const prefs = readMailPrefs(ctx.ws.mailprefs);
  const halt = intent === "send" ? activeHalt(prefs.halt) : null; // a scheduled send may fall after the switch turns back on
  if (halt) throw new Fail(`All email sending is ${halt.mode === "pause" ? "paused" : "stopped"} on the Live sending page. Switch it on there first, or schedule this campaign for later.`);
  const at = intent === "schedule" ? zonedToUtc(s(fd, "scheduled_at"), ctx.ws.timezone) : new Date();
  if (!at || (intent === "schedule" && at <= new Date())) throw new Fail("Pick a future date and time.");
  const r = await run("UPDATE campaigns SET status='scheduled', scheduled_at=?, audience_queued_at=NULL, schedule_version=schedule_version+1 WHERE id=? AND workspace_id=? AND status='draft'", [at, id, ctx.ws.id]);
  if (!r.affectedRows) throw new Fail("This campaign was already scheduled.");
  forget(`campaign-list|${ctx.ws.id}`);
  if (intent === "send") await enqueue("campaign.send", { id, version: Number(c.schedule_version) + 1 }, { wsId: ctx.ws.id, dedupe: `camp:${id}:v${Number(c.schedule_version) + 1}` });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `campaign.${intent === "send" ? "sent" : "scheduled"}`, target: `campaign:${id}`, meta: { recipients: count } });
  return { ok: intent === "send" ? `Sending to ${count.toLocaleString("en-IN")} recipients now.` : `Scheduled for ${count.toLocaleString("en-IN")} recipients.` };
});

/** Master switch and per-type switches for automatic emails. Turning a type off also drops its emails still waiting to send. */
export const saveAutoMail = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "automail.save");
  const next = { on: fd.get("on") === "1", types: Object.fromEntries(Object.keys(TRIGGERS).map((t) => [t, fd.get(`t:${t}`) === "1"])) };
  await updateWsJson(ctx.ws.id, "automail", () => next); // the whole switch board is this form
  const off = Object.keys(TRIGGERS).filter((t) => !next.on || !next.types[t]);
  if (off.length) {
    await run(`UPDATE messages m JOIN workflow_runs r ON r.id=m.run_id JOIN workflows w ON w.id=r.workflow_id
      SET m.status='skipped', m.error='Automatic emails switched off' WHERE m.workspace_id=? AND m.status='queued' AND r.is_test=0 AND w.trigger_type IN (?)`, [ctx.ws.id, off]);
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "automail.saved", meta: next });
  revalidatePath(`/w/${slug}`, "layout");
  const n = Object.values(next.types).filter(Boolean).length;
  return { ok: next.on ? `Automatic emails on for ${n} type${n === 1 ? "" : "s"}.` : "All automatic emails are off." };
});

/** One click from an Appx audience: a draft campaign aimed at that audience, opened in the editor. */
export const emailAudience = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.create");
  const key = s(fd, "audience"), def = SMART_SEGMENTS[key];
  if (!def) throw new Fail("Choose an audience.");
  const seg = await smartSegmentId(ctx.ws.id, key);
  const html = `<p>Hi {{first_name|there}},</p><p>${def.body}</p><p>Reply to this email if you have any questions.</p><p>Team {{institute}}</p>`;
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, `${def.label} · ${new Date().toISOString().slice(0, 10)}`, def.subject, html, seg, ctx.user.id]);
  forget(`campaign-list|${ctx.ws.id}`);
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

/** Installs the Appx automation pack. "activate" also publishes them; existing ones are left as they are. */
export const appxPack = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.appx_pack");
  const only = s(fd, "key"), activate = s(fd, "intent") === "activate";
  let added = 0, live = 0;
  for (const key of APPX_PACK.filter((k) => !only || k === only)) {
    const t = WORKFLOW_TEMPLATES.find((x) => x.key === key)!;
    const have = await one("SELECT id, status FROM workflows WHERE workspace_id=? AND name=?", [ctx.ws.id, t.name]);
    if (!have) {
      const ins = (status: string, c?: import("mysql2/promise").PoolConnection) => run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,?,?,?,?,?)",
        [ctx.ws.id, t.name, t.category, t.trigger_type, JSON.stringify(t.trigger_config ?? {}), status === "active" ? JSON.stringify(t.steps) : null, JSON.stringify(t.steps), status], c);
      if (activate) await withLimit(ctx.ws.id, "workflows", 1, (c) => ins("active", c)); else await ins("draft");
      added++; if (activate) live++;
    } else if (activate && have.status !== "active") {
      await withLimit(ctx.ws.id, "workflows", 1, (c) => run("UPDATE workflows SET steps=COALESCE(steps, draft_steps), status='active' WHERE id=?", [have.id], c));
      live++;
    }
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.appx_pack", meta: { added, live } });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: activate ? `${live} automation${live === 1 ? "" : "s"} turned on.` : `${added} automation${added === 1 ? "" : "s"} added as drafts.` };
});

/** Adds the revenue pack (about 22 sales automations) as DRAFTS. Nothing runs until each one is switched on; ones that already exist are skipped. */
export const addRevenuePack = act(async (slug: string, _p: Result) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.revenue_pack");
  let added = 0;
  for (const t of WORKFLOW_TEMPLATES.filter((x) => REVENUE_PACK_KEYS.includes(x.key))) {
    if (await one("SELECT id FROM workflows WHERE workspace_id=? AND name=?", [ctx.ws.id, t.name])) continue;
    await run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, draft_steps) VALUES (?,?,?,?,?,?)", [ctx.ws.id, t.name, t.category, t.trigger_type, JSON.stringify(t.trigger_config ?? {}), JSON.stringify(t.steps)]);
    added++;
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.revenue_pack", meta: { added } });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: added ? `${added} automations added as drafts. Open one, check the emails, then turn it on.` : "You already have all the revenue automations." };
});

// ---------------------------------------------------------------- workflows
export const createWorkflow = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.create");
  const t = WORKFLOW_TEMPLATES.find((x) => x.key === s(fd, "template"));
  const name = s(fd, "name").slice(0, 160) || t?.name || "Untitled workflow";
  const r = await run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, draft_steps) VALUES (?,?,?,?,?,?)", [
    ctx.ws.id, name, t?.category ?? "admissions", t?.trigger_type ?? "lead.created", JSON.stringify(t?.trigger_config ?? {}), JSON.stringify(t?.steps ?? []),
  ]);
  redirect(`/${slug}/automations/${r.insertId}`);
});

export const saveWorkflow = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.save");
  const id = n(fd, "id"), intent = s(fd, "intent") || "save";
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!wf) throw new Fail("Workflow not found.");
  const path = `/w/${slug}/automations`;
  if (intent === "pause" || intent === "resume") {
    if (intent === "resume" && wf.status === "paused") await withLimit(ctx.ws.id, "workflows", 1, (c) => run("UPDATE workflows SET status='active' WHERE id=? AND workspace_id=? AND status='paused'", [id, ctx.ws.id], c));
    else await run("UPDATE workflows SET status='paused' WHERE id=? AND workspace_id=? AND status='active'", [id, ctx.ws.id]);
    revalidatePath(path, "layout");
    return { ok: intent === "pause" ? "Paused. Runs in progress wait and continue when you resume." : "Resumed" };
  }
  if (intent === "delete") {
    await run("UPDATE workflow_runs SET status='cancelled', note='Workflow deleted', finished_at=UTC_TIMESTAMP() WHERE workflow_id=? AND status='running'", [id]);
    await run("DELETE FROM workflows WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
    redirect(path);
  }
  const trig = s(fd, "trigger_type");
  if (!TRIGGERS[trig]) throw new Fail("Choose a trigger.");
  const steps = validateSteps(pj(s(fd, "steps"), null));
  const cfg: Record<string, number | string> = {};
  const cid = n(fd, "trigger_course_id");
  if (cid) { if (!(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [cid, ctx.ws.id]))) throw new Fail("Course not found."); cfg.course_id = cid; }
  if (KINDS.some(([k]) => k === s(fd, "trigger_kind"))) cfg.kind = s(fd, "trigger_kind");
  if (trig === "batch.launch") cfg.days_before = Math.min(60, Math.max(1, n(fd, "days_before") ?? 7));
  const th = Number(s(fd, "timer_hours"));
  if (th > 0 && th !== 2) cfg.timer_hours = timerHours(th); // the live timer in this workflow's emails (2 hours when not set)
  if (pj<{ manual?: unknown }>(wf.trigger_config, {}).manual) cfg.manual = 1; // "send by hand" is set on the workflow page, not in this form
  const category = trig === "offer.expiring" ? "offer" : WELCOME_TRIGGERS.includes(trig) ? "welcome" : "admissions";
  await run("UPDATE workflows SET name=?, trigger_type=?, trigger_config=?, category=?, draft_steps=? WHERE id=?", [s(fd, "name").slice(0, 160) || wf.name, trig, JSON.stringify(cfg), category, JSON.stringify(steps), id]);
  revalidatePath(path, "layout");
  if (intent === "save") return { ok: "Draft saved. The live version is unchanged until you publish." };
  if (!steps.some((x) => x.type === "email")) throw new Fail("Add at least one email step before publishing or testing.");

  if (intent === "test") {
    const r = await run("INSERT INTO workflow_runs (workspace_id, workflow_id, lead_id, context, is_test) VALUES (?,?,0,?,1)", [ctx.ws.id, id, JSON.stringify({ testTo: ctx.user.email, eventAt: new Date(Date.now() + 3 * 864e5) })]);
    await enqueue("workflow.step", { runId: r.insertId }, { wsId: ctx.ws.id, dedupe: `run:${r.insertId}:0` });
    return { ok: `Test run started. Every email in this draft is sent to ${ctx.user.email} without the waits.` };
  }
  // publish
  const go = (c?: import("mysql2/promise").PoolConnection) => run("UPDATE workflows SET steps=draft_steps, status='active' WHERE id=?", [id], c);
  if (wf.status === "active") await go();
  else await withLimit(ctx.ws.id, "workflows", 1, (c) => go(c));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.published", target: `workflow:${id}` });
  return { ok: "Published and active. New triggers use this version." };
});

export const retryJob = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "job.retry");
  const intent = s(fd, "intent");
  const sql = intent === "dismiss" ? "UPDATE jobs SET status='cancelled' WHERE id=? AND workspace_id=? AND status='failed'" : "UPDATE jobs SET status='pending', attempts=0, run_at=UTC_TIMESTAMP() WHERE id=? AND workspace_id=? AND status='failed'";
  const job = await one("SELECT type, payload FROM jobs WHERE id=? AND workspace_id=? AND status='failed'", [n(fd, "id"), ctx.ws.id]);
  if (!job) throw new Fail("That job is no longer in the failed list.");
  await run(sql, [n(fd, "id"), ctx.ws.id]);
  if (intent !== "dismiss" && job.type === "message.send") {
    const mid = Number(pj<{ id?: number }>(job.payload, {}).id);
    const [fresh] = mid ? await (await import("@/lib/batch")).freshen([mid]) : [];
    if (fresh) await run("UPDATE messages SET status='queued', error=NULL WHERE id=? AND workspace_id=? AND status='failed'", [fresh, ctx.ws.id]);
  }
  revalidatePath(`/w/${slug}/automations`, "layout");
  return { ok: intent === "dismiss" ? "Dismissed" : "Queued to retry" };
});

/** Daily report settings; policy and the manual sending switch are preserved. */
export const saveMailPrefs = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "mail.prefs");
  const time = s(fd, "time") || "20:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Fail("Choose a time for the daily report.");
  const to = s(fd, "to").split(/[,\s]+/).map((x) => x.toLowerCase()).filter(Boolean);
  if (to.length > 5 || to.some((x) => !isEmail(x))) throw new Fail("Enter up to 5 valid email addresses for the daily report.");
  const on = fd.get("daily") === "1";
  if (on && !to.length) throw new Fail("Add at least one email address for the daily report.");
  // Only these settings change: a pause switched on at the same moment (mailprefs.halt) is kept.
  await updateWsJson(ctx.ws.id, "mailprefs", (cur) => ({ ...cur, daily: { ...(cur.daily as object), on, time, to: to.join(", ") } }));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "mail.prefs_saved" });
  revalidatePath(`/w/${slug}/emails`);
  return { ok: "Delivery settings saved" };
});

export const saveSendingPolicy = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "mail.sending_policy");
  const raw = s(fd, "daily_limit");
  let sending;
  try {
    if (!raw.trim()) throw new Error("Enter a daily quota, or 0 for unlimited.");
    sending = validateSendingPolicy({ dailyLimit: Number(raw), window: fd.get("sending_window") === "1", start: s(fd, "sending_start"), end: s(fd, "sending_end"), perMinute: Number(s(fd, "per_minute") || 0) });
  } catch (e) { throw new Fail((e as Error).message); }
  await tx(async () => {
    await one("SELECT id FROM workspaces WHERE id=? FOR UPDATE", [ctx.ws.id]);
    await updateWsJson(ctx.ws.id, "mailprefs", cur => ({ ...cur, sending }));
    await refreshSendingEngine(ctx.ws.id);
  });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "mail.sending_policy_saved", meta: sending });
  revalidatePath(`/w/${slug}`, "layout");
  (await import("@/lib/mail")).dropTransports(); // the new speed applies from the next email
  return { ok: "Speed, daily quota and sending hours saved. Waiting emails resume automatically when allowed." };
});

/** One click from a suggestion (cross-sell, course batch): a draft campaign aimed at that audience, opened in the editor. */
export const draftFor = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.create");
  const seg = await audienceSegment(ctx.ws.id, s(fd, "audience"));
  const name = (s(fd, "name") || "Campaign").slice(0, 140);
  const html = `<p>Hi {{first_name|there}},</p><p>${escapeHtml(s(fd, "body").slice(0, 600))}</p><p>Reply to this email if you have any questions.</p><p>Team {{institute}}</p>`;
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, `${name} · ${new Date().toISOString().slice(0, 10)}`, s(fd, "subject").slice(0, 190), html, seg, ctx.user.id]);
  forget(`campaign-list|${ctx.ws.id}`);
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

/** Uploads an image for an email and returns its full public link. */
export const uploadEmailImage = async (slug: string, _p: Result, fd: FormData): Promise<Result & { url?: string }> => {
  try {
    const ctx = await wsAction(slug, "campaigns.manage", "email.image");
    const { saveImage } = await import("@/lib/assets");
    const path = await saveImage(fd.get("file"), ctx.ws.id);
    if (!path) return { error: "Choose an image." };
    const { APP_URL } = await import("@/lib/billing");
    return { ok: "Image added", url: `${APP_URL()}${path}` };
  } catch (e) {
    return { error: e instanceof Fail ? e.message : "Upload failed. Try again." };
  }
};

/** Header, colours, signature and footer used by every email this institute sends. */
export const saveEmailDesign = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "email.design");
  const header = ["logo", "band", "name", "none"].includes(s(fd, "header")) ? s(fd, "header") : "name";
  const color = (k: string, d: string) => (/^#[0-9a-f]{6}$/i.test(s(fd, k)) ? s(fd, k) : d);
  const mail = { header, accent: color("accent", ctx.brand.color ?? "#4f46e5"), bg: color("bg", "#f5f6fb"), signature: cleanHtml(s(fd, "signature")).slice(0, 4000), footer: cleanHtml(s(fd, "footer")).slice(0, 4000) };
  // Merged into brand.mail: replacing it used to drop the footer (brand.mail.foot) saved by the footer form.
  await updateWsJson(ctx.ws.id, "brand", (cur) => ({ ...cur, mail: { ...((cur.mail as object) ?? {}), ...mail } }));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "email.design_saved" });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Email design saved. Every email from now on uses it." };
});

/** The footer under every email: tagline, contact line, links, social icons, copyright. Phone, email and website are your business's own details (same as the business profile). */
export const saveEmailFooter = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "email.footer");
  const url = (v: string) => { const t = v.trim(); if (!t) return ""; const u = /^(https?:\/\/|mailto:|tel:)/i.test(t) ? t : /^[\w.-]+\.[a-z]{2,}/i.test(t) ? `https://${t}` : ""; return u.slice(0, 300); };
  const labels = fd.getAll("link_label").map((x) => String(x).trim().slice(0, 40)), urls = fd.getAll("link_url").map((x) => url(String(x)));
  const links = labels.map((label, i) => ({ label, url: urls[i] ?? "" })).filter((l) => l.label && l.url).slice(0, 8);
  const kinds = fd.getAll("social_k").map(String), surls = fd.getAll("social_url").map((x) => url(String(x)));
  const socials = kinds.map((k, i) => ({ k, url: surls[i] ?? "" })).filter((x) => x.url && SOCIALS.some(([k]) => k === x.k)).slice(0, 8);
  const email = s(fd, "email");
  if (email && !isEmail(email)) throw new Fail("Enter a valid contact email.");
  const foot = { tagline: s(fd, "tagline").slice(0, 120), copy: s(fd, "copy").slice(0, 160), note: s(fd, "note").slice(0, 500), contact: fd.get("contact") === "1", links, socials };
  await updateWsJson(ctx.ws.id, "brand", (cur) => ({ ...cur, phone: s(fd, "phone").slice(0, 30), email, website: url(s(fd, "website")), mail: { ...((cur.mail as object) ?? {}), foot } }));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "email.footer_saved" });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Email footer saved. Every email from now on carries it." };
});

/** Adds the ready-made email designs (payment failed, test taken, demo, launch, offer, renewal...) to this business's templates, in its colour (once each). */
export const addStarterTemplates = act(async (slug: string, _p: Result) => {
  const ctx = await wsAction(slug, "campaigns.manage", "template.starters");
  let added = 0;
  for (const t of templateLibrary(ctx.brand.color ?? "#4f46e5")) {
    if (await one("SELECT id FROM templates WHERE workspace_id=? AND name=?", [ctx.ws.id, t.name])) continue;
    await run("INSERT INTO templates (workspace_id, name, subject, html) VALUES (?,?,?,?)", [ctx.ws.id, t.name, t.subject, cleanHtml(t.html)]);
    added++;
  }
  revalidatePath(`/w/${slug}/campaigns`);
  return { ok: added ? `${added} ready-made templates added. Open one to edit it.` : "You already have all the ready-made templates." };
});

/** Puts the recommended steps (and emails) of a built-in automation into this workflow's DRAFT. Nothing changes for students until it is published. */
export const useRecommendedEmails = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.recommended");
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [n(fd, "id"), ctx.ws.id]);
  const tpl = wf && WORKFLOW_TEMPLATES.find((t) => t.name === wf.name && t.trigger_type === wf.trigger_type);
  if (!wf || !tpl) throw new Fail("There is no recommended version of this workflow.");
  if (s(fd, "on") === "0") { // the switch turned off: the draft goes back to what is published
    await run("UPDATE workflows SET draft_steps=steps WHERE id=?", [wf.id]);
    revalidatePath(`/w/${slug}/automations`, "layout");
    return { ok: "Draft is back to the published version." };
  }
  await run("UPDATE workflows SET draft_steps=? WHERE id=?", [JSON.stringify(tpl.steps), wf.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.recommended_applied", target: String(wf.id) });
  revalidatePath(`/w/${slug}/automations`, "layout");
  return { ok: "Recommended emails loaded as a draft. Review them, then press Publish to make them live." };
});

/** One switch per automation. ON publishes it if needed and makes it run; OFF stops it and cancels its queued emails. Turning one on never wakes another that was silent. */
/**
 * "Send by hand" for any workflow. On: new events only collect the student, nobody is emailed until you press Send on the workflow page.
 * Off (the default): emails go out by themselves, on the workflow's own timing.
 */
export const workflowMode = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.mode");
  const id = n(fd, "id"), manual = s(fd, "on") === "1";
  const wf = await one("SELECT trigger_config FROM workflows WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!wf) throw new Fail("Automation not found.");
  const cfg = pj<Record<string, unknown>>(wf.trigger_config, {});
  if (manual) cfg.manual = 1; else delete cfg.manual;
  await run("UPDATE workflows SET trigger_config=? WHERE id=? AND workspace_id=?", [JSON.stringify(cfg), id, ctx.ws.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: manual ? "workflow.manual_on" : "workflow.manual_off", target: String(id) });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: manual ? "Send by hand is on. New students are collected here; press Send when you want their email to go." : "Automatic sending is back on for new events. Students collected by hand stay here to send." };
});

/** Sends one email of a "by hand" workflow to the students it collected in a period. Each student gets each email once; buyers can be skipped. */
export const manualSend = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.manual_send");
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [n(fd, "id"), ctx.ws.id]);
  if (!wf) throw new Fail("Automation not found.");
  const steps = pj<Step[]>(wf.steps, []), idx = n(fd, "step") ?? -1, st = steps[idx];
  if (!st || st.type !== "email") throw new Fail("Pick which email to send. Publish the workflow first if no email is listed.");
  const span = spanOf({ range: s(fd, "range"), from: s(fd, "from"), to: s(fd, "to") }, ctx.ws.timezone, "today")!;
  const count = Number((await one("SELECT COUNT(*) n FROM workflow_runs WHERE workspace_id=? AND workflow_id=? AND status='manual' AND created_at >= ? AND created_at < ?", [ctx.ws.id, wf.id, span.from, span.to]))?.n ?? 0);
  if (!count) throw new Fail(`Nobody was collected ${span.label.toLowerCase().startsWith("last") ? "in the " : "on "}${span.label.toLowerCase()}. Pick a longer period.`);
  // The emails are built in the background, 200 students at a time, so a big period never times out halfway. Each student gets this email once.
  await enqueue("workflow.manual_send", { wsId: ctx.ws.id, wfId: wf.id, idx, from: span.from.toISOString(), to: span.to.toISOString(), skipBought: fd.get("skip_bought") === "on", priority: true, key: randomToken(8) } satisfies ManualSend, { wsId: ctx.ws.id, dedupe: `manual:${wf.id}:${idx}:${Date.now()}` });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.manual_send", target: String(wf.id), meta: { step: idx, students: count, period: span.label } });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: `Sending to ${count.toLocaleString("en-IN")} student${count === 1 ? "" : "s"} (${span.label}). Emails are being prepared now; students who already had this email${fd.get("skip_bought") === "on" ? " or have bought" : ""} are skipped. Follow them on Live sending.` };
});

/**
 * Switches one automation on or off. Off: nothing new starts and its waiting emails are cancelled. On: it needs an email
 * step and a free workflow slot, and its email type is switched on. Shared by the row switch and the bulk action.
 */
async function switchWorkflow(ctx: Awaited<ReturnType<typeof wsAction>>, slug: string, id: number | null, on: boolean): Promise<string> {
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!wf) throw new Fail("Automation not found.");
  if (!on) {
    await run("UPDATE workflows SET status='paused' WHERE id=? AND workspace_id=? AND status='active'", [id, ctx.ws.id]);
    await run(`UPDATE messages m JOIN workflow_runs r ON r.id=m.run_id SET m.status='skipped', m.error='Automation switched off'
      WHERE m.workspace_id=? AND m.status='queued' AND r.is_test=0 AND r.workflow_id=?`, [ctx.ws.id, id]);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.switched_off", target: String(id) });
    return "Switched off. Nothing new starts, and its waiting emails are cancelled.";
  }
  const steps = pj<{ type: string }[]>(wf.status === "draft" ? wf.draft_steps : wf.steps ?? wf.draft_steps, []);
  if (!steps.some((x) => x.type === "email")) throw new Fail(`“${wf.name}” has no email step yet: add one in the editor first.`);
  // Automations that are marked active but silent (their type or the main switch is off) stay off: pause them before anything is switched on.
  // Read the email switches fresh: in a bulk action an earlier automation in the same request may have just switched a type on.
  const automail = (await one("SELECT automail FROM workspaces WHERE id=?", [ctx.ws.id]))?.automail ?? ctx.ws.automail;
  const silent = (await q("SELECT id, trigger_type FROM workflows WHERE workspace_id=? AND status='active' AND id<>?", [ctx.ws.id, id])).filter((f) => !autoMailAllowed(automail, f.trigger_type));
  if (silent.length) await run("UPDATE workflows SET status='paused' WHERE workspace_id=? AND id IN (?)", [ctx.ws.id, silent.map((f) => f.id)]);
  if (wf.status !== "active") await withLimit(ctx.ws.id, "workflows", 1, (c) => run(wf.status === "draft" ? "UPDATE workflows SET steps=COALESCE(steps, draft_steps), status='active' WHERE id=?" : "UPDATE workflows SET status='active' WHERE id=?", [id], c));
  await updateWsJson(ctx.ws.id, "automail", (cur) => ({ on: true, types: { ...readAutoMail(JSON.stringify(cur)).types, [wf.trigger_type]: true } }));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.switched_on", target: String(id), meta: { paused_silent: silent.map((f) => f.id) } });
  return "Switched on. It runs for new events from now.";
}

export const toggleWorkflow = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.toggle");
  const msg = await switchWorkflow(ctx, slug, n(fd, "id"), s(fd, "on") === "1");
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: msg };
});

/** Switch the ticked automations on or off together. Each one follows the same rules as its own switch; the reply says which could not. */
export const bulkWorkflows = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.bulk");
  const op = s(fd, "op"), ids = fd.getAll("ids").map(Number).filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, 500);
  if (op !== "on" && op !== "off") throw new Fail("Choose an action.");
  if (!ids.length) throw new Fail("Tick at least one automation.");
  let done = 0; const problems: string[] = [];
  for (const id of ids) {
    try { await switchWorkflow(ctx, slug, id, op === "on"); done++; } catch (e) { if (e instanceof Fail) problems.push(e.message); else throw e; }
  }
  revalidatePath(`/w/${slug}`, "layout");
  const head = `${done} automation${done === 1 ? "" : "s"} switched ${op}.`;
  if (problems.length && !done) throw new Fail(problems[0]);
  return { ok: problems.length ? `${head} ${problems.length} could not: ${problems[0]}${problems.length > 1 ? " …" : ""}` : head };
});

/** "Apply this style to every automation email": the colours, sizes, alignment and header of one email copied onto the designer emails
 *  of every other workflow (live and draft steps). The open workflow is left out: its editor restyles its own steps and saves them. */
export const applyStyleToAll = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "workflow.restyle");
  const { restyle } = await import("@/lib/pastel");
  const raw = pj<Row>(s(fd, "style"), {});
  const style = { look: raw.look && typeof raw.look === "object" ? raw.look : {}, headAlign: ["left", "center", "right"].includes(raw.headAlign) ? raw.headAlign : undefined, tagline: String(raw.tagline ?? "").slice(0, 160),
    tiles: (Array.isArray(raw.tiles) ? raw.tiles : []).slice(0, 12).map((x: Row) => ({ icon: String(x?.icon ?? "").slice(0, 40), color: String(x?.color ?? "").slice(0, 20), title: String(x?.title ?? "").slice(0, 80), sub: String(x?.sub ?? "").slice(0, 80) })) };
  const over = await (await import("@/lib/email-layouts")).layoutOverrides();
  let emails = 0;
  for (const w of await q("SELECT id, steps, draft_steps FROM workflows WHERE workspace_id=? AND id<>?", [ctx.ws.id, Number(s(fd, "except")) || 0])) {
    const conv = (v: unknown, count: boolean) => JSON.stringify(pj<Row[]>(v, []).map((st) => {
      if (st.type !== "email") return st;
      const html = restyle(String(st.html ?? ""), style, over);
      if (html === st.html) return st;
      if (count) emails++;
      return { ...st, html: cleanHtml(html) };
    }));
    const steps = conv(w.steps, true), draft = w.steps === w.draft_steps ? steps : conv(w.draft_steps, false);
    await run("UPDATE workflows SET steps=?, draft_steps=? WHERE id=? AND workspace_id=?", [steps, draft, w.id, ctx.ws.id]);
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "workflow.restyled", target: String(emails) });
  revalidatePath(`/w/${slug}/automations`, "layout");
  return { ok: `Style applied to ${emails} emails in other workflows. Press Save to keep it on this workflow's emails too.` };
});

/**
 * "Apply new designs": every template and automation email of this workspace in the Soft Pastel design.
 * Built-in templates take their new version; older emails are rebuilt from their text (heading, paragraphs, button, points) with the design
 * that fits their automation or name; designer emails are rebuilt with the current layout code. Emails with your own uploaded pictures are left as they are.
 */
export const applyNewDesigns = act(async (slug: string, _p: Result) => {
  const ctx = await wsAction(slug, "campaigns.manage", "template.redesign");
  const over = await (await import("@/lib/email-layouts")).layoutOverrides();
  const { isDesigned, readDesign, pastelHtml } = await import("@/lib/pastel");
  const { fromHtml, guessKit, kitForTrigger } = await import("@/lib/pastel-kits");
  const ownPictures = (h: string) => !isDesigned(h) && /<img[^>]+src="[^"]*\/(uploads|a)\//i.test(h);
  const redo = (html: string, kit: string, subject: string) => cleanHtml(pastelHtml(isDesigned(html) ? readDesign(html)! : fromHtml(kit, subject, html), over));
  const lib = new Map(templateLibrary().map((t) => [t.name, t.html]));
  let templates = 0, emails = 0, kept = 0;
  for (const t of await q("SELECT id, name, subject, html FROM templates WHERE workspace_id=?", [ctx.ws.id])) {
    const html = String(t.html ?? "");
    if (ownPictures(html)) { kept++; continue; }
    const built = lib.get(String(t.name));
    const fresh = built && !isDesigned(html) ? cleanHtml(pastelHtml(readDesign(built)!, over)) : redo(html, guessKit(`${t.name} ${t.subject}`), String(t.subject));
    await run("UPDATE templates SET html=? WHERE id=? AND workspace_id=?", [fresh, t.id, ctx.ws.id]);
    templates++;
  }
  if (ctx.can("automations.manage")) {
    for (const w of await q("SELECT id, trigger_type, trigger_config, steps, draft_steps FROM workflows WHERE workspace_id=?", [ctx.ws.id])) {
      const kit = kitForTrigger(String(w.trigger_type), String(pj<Row>(w.trigger_config, {}).kind ?? ""));
      const conv = (raw: unknown) => pj<Row[]>(raw, []).map((st) => {
        if (st.type !== "email" || ownPictures(String(st.html ?? ""))) { if (st.type === "email") kept++; return st; }
        emails++;
        return { ...st, html: redo(String(st.html ?? ""), kit, String(st.subject ?? "")) };
      });
      const same = w.steps === w.draft_steps, steps = JSON.stringify(conv(w.steps)), draft = same ? steps : JSON.stringify(conv(w.draft_steps));
      await run("UPDATE workflows SET steps=?, draft_steps=? WHERE id=? AND workspace_id=?", [steps, draft, w.id, ctx.ws.id]);
    }
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "templates.redesigned", target: `${templates}/${emails}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: `${templates} templates and ${emails} automation emails now use the new design.${kept ? ` ${kept} with your own pictures were left as they are.` : ""}` };
});
