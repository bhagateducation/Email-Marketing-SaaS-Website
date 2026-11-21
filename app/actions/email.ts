"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { one, run, pj } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { withLimit, limitsFor, usageFor } from "@/lib/billing";
import { APPX_PACK, audienceSegment, campaignAudience, mergeVars, RETARGET, segmentFor, SMART_SEGMENTS, smartSegmentId, TRIGGERS, validateSteps, WELCOME_TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { cleanHtml, queueMessage } from "@/lib/mail";
import { enqueue } from "@/lib/jobs";
import { escapeHtml, isEmail, personalize, randomToken, readMailPrefs, zonedToUtc } from "@/lib/pure";

// ---------------------------------------------------------------- templates & campaigns
export const saveTemplate = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "template.save");
  const id = n(fd, "id"), name = s(fd, "name").slice(0, 120), subject = s(fd, "subject").slice(0, 190);
  if (!name || !subject) throw new Fail("Enter a name and subject.");
  if (s(fd, "intent") === "delete") await run("DELETE FROM templates WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  else if (id) await run("UPDATE templates SET name=?, subject=?, html=? WHERE id=? AND workspace_id=?", [name, subject, cleanHtml(s(fd, "html")), id, ctx.ws.id]);
  else await run("INSERT INTO templates (workspace_id, name, subject, html) VALUES (?,?,?,?)", [ctx.ws.id, name, subject, cleanHtml(s(fd, "html"))]);
  revalidatePath(`/w/${slug}/campaigns`, "layout");
});

export const createCampaign = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.create");
  const name = s(fd, "name").slice(0, 160);
  if (!name) throw new Fail("Name the campaign.");
  const tpl = n(fd, "template_id") ? await one("SELECT subject, html FROM templates WHERE id=? AND workspace_id=?", [n(fd, "template_id"), ctx.ws.id]) : null;
  const seg = await audienceSegment(ctx.ws.id, s(fd, "audience"));
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, name, tpl?.subject ?? "", tpl?.html ?? "<p>Hi {{first_name|there}},</p><p>Write your message here.</p>", seg, ctx.user.id]);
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
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "campaign.retargeted", target: String(r.insertId), meta: { from: c.id, state } });
  redirect(`/${slug}/campaigns/${r.insertId}`);
});

async function draftCampaign(wsId: number, id: number | null) {
  const c = await one("SELECT * FROM campaigns WHERE id=? AND workspace_id=?", [id, wsId]);
  if (!c) throw new Fail("Campaign not found.");
  return c;
}

export const saveCampaign = act(async (slug: string, _p: Result, fd: FormData) => {
  const intent = s(fd, "intent") || "save";
  const ctx = await wsAction(slug, intent === "save" || intent === "test" ? "campaigns.manage" : "campaigns.send", `campaign.${intent}`);
  const id = n(fd, "id");
  const c = await draftCampaign(ctx.ws.id, id);
  if (intent === "cancel") {
    const r = await run("UPDATE campaigns SET status='draft', scheduled_at=NULL WHERE id=? AND workspace_id=? AND status='scheduled'", [id, ctx.ws.id]);
    if (!r.affectedRows) throw new Fail("Only a scheduled campaign can be cancelled.");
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
  const [lim, use] = [await limitsFor(ctx.ws.id), await usageFor(ctx.ws.id)];
  const reserve = readMailPrefs(ctx.ws.mailprefs).reserve;
  if (use.sends + count > lim.sends - reserve) throw new Fail(`This would send ${count.toLocaleString("en-IN")} emails but only ${Math.max(0, lim.sends - reserve - use.sends).toLocaleString("en-IN")} are available for campaigns this month${reserve ? ` (${reserve.toLocaleString("en-IN")} are kept for automatic emails)` : ""}. Narrow the audience or upgrade.`);
  const at = intent === "schedule" ? zonedToUtc(s(fd, "scheduled_at"), ctx.ws.timezone) : new Date();
  if (!at || (intent === "schedule" && at <= new Date())) throw new Fail("Pick a future date and time.");
  const r = await run("UPDATE campaigns SET status='scheduled', scheduled_at=? WHERE id=? AND workspace_id=? AND status='draft'", [at, id, ctx.ws.id]);
  if (!r.affectedRows) throw new Fail("This campaign was already scheduled.");
  if (intent === "send") await enqueue("campaign.send", { id }, { wsId: ctx.ws.id, dedupe: `camp:${id}` });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `campaign.${intent === "send" ? "sent" : "scheduled"}`, target: `campaign:${id}`, meta: { recipients: count } });
  return { ok: intent === "send" ? `Sending to ${count.toLocaleString("en-IN")} recipients now.` : `Scheduled for ${count.toLocaleString("en-IN")} recipients.` };
});

/** Master switch and per-type switches for automatic emails. Turning a type off also drops its emails still waiting to send. */
export const saveAutoMail = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "automail.save");
  const next = { on: fd.get("on") === "1", types: Object.fromEntries(Object.keys(TRIGGERS).map((t) => [t, fd.get(`t:${t}`) === "1"])) };
  await run("UPDATE workspaces SET automail=? WHERE id=?", [JSON.stringify(next), ctx.ws.id]);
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
    if (intent === "resume" && wf.status === "paused") await withLimit(ctx.ws.id, "workflows", 1, (c) => run("UPDATE workflows SET status='active' WHERE id=?", [id], c));
    else await run("UPDATE workflows SET status='paused' WHERE id=? AND status='active'", [id]);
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
  const cfg: Record<string, number> = {};
  const cid = n(fd, "trigger_course_id");
  if (cid) { if (!(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [cid, ctx.ws.id]))) throw new Fail("Course not found."); cfg.course_id = cid; }
  if (trig === "batch.launch") cfg.days_before = Math.min(60, Math.max(1, n(fd, "days_before") ?? 7));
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
  if (intent !== "dismiss" && job.type === "message.send") await run("UPDATE messages SET status='queued', error=NULL WHERE id=? AND workspace_id=? AND status='failed'", [pj<{ id?: number }>(job.payload, {}).id, ctx.ws.id]);
  revalidatePath(`/w/${slug}/automations`, "layout");
  return { ok: intent === "dismiss" ? "Dismissed" : "Queued to retry" };
});

/** Delivery priority (reserve for automatic emails) and the daily report email. */
export const saveMailPrefs = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "automations.manage", "mail.prefs");
  const prev = readMailPrefs(ctx.ws.mailprefs);
  const time = s(fd, "time") || "20:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Fail("Choose a time for the daily report.");
  const to = s(fd, "to").split(/[,\s]+/).map((x) => x.toLowerCase()).filter(Boolean);
  if (to.length > 5 || to.some((x) => !isEmail(x))) throw new Fail("Enter up to 5 valid email addresses for the daily report.");
  const on = fd.get("daily") === "1";
  if (on && !to.length) throw new Fail("Add at least one email address for the daily report.");
  const reserve = Math.max(0, Math.min(1e7, n(fd, "reserve") ?? 0));
  await run("UPDATE workspaces SET mailprefs=? WHERE id=?", [JSON.stringify({ ...prev, reserve, daily: { on, time, to: to.join(", ") } }), ctx.ws.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "mail.prefs_saved" });
  revalidatePath(`/w/${slug}/emails`);
  return { ok: "Delivery settings saved" };
});

/** One click from a suggestion (cross-sell, course batch): a draft campaign aimed at that audience, opened in the editor. */
export const draftFor = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "campaign.create");
  const seg = await audienceSegment(ctx.ws.id, s(fd, "audience"));
  const name = (s(fd, "name") || "Campaign").slice(0, 140);
  const html = `<p>Hi {{first_name|there}},</p><p>${escapeHtml(s(fd, "body").slice(0, 600))}</p><p>Reply to this email if you have any questions.</p><p>Team {{institute}}</p>`;
  const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,?)", [ctx.ws.id, `${name} · ${new Date().toISOString().slice(0, 10)}`, s(fd, "subject").slice(0, 190), html, seg, ctx.user.id]);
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
  await run("UPDATE workspaces SET brand=? WHERE id=?", [JSON.stringify({ ...ctx.brand, mail }), ctx.ws.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "email.design_saved" });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Email design saved. Every email from now on uses it." };
});

/** Adds ready-made colourful templates to this institute's templates (once each). */
export const addStarterTemplates = act(async (slug: string, _p: Result) => {
  const ctx = await wsAction(slug, "campaigns.manage", "template.starters");
  const c = ctx.brand.color ?? "#4f46e5";
  const btn = (t: string, href = "{{purchase_link}}") => `<p style="text-align:center;margin:22px 0"><a href="${href}" style="background-color:${c};color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">${t}</a></p>`;
  const list: [string, string, string][] = [
    ["Course launch (colourful)", "New batch: {{course|our new course}} starts soon", `<h2 style="color:${c};font-size:24px;margin:0 0 8px">A new batch is starting</h2><p>Hi {{first_name|there}},</p><p><b>{{course|Our new course}}</b> opens for admission this week. Seats are limited.</p><div style="background-color:#eef2ff;border-radius:12px;padding:14px 16px;margin:16px 0"><p style="margin:0">✔ Live classes &nbsp; ✔ Daily practice &nbsp; ✔ Full mock tests</p></div>${btn("Reserve my seat")}`],
    ["Limited-time offer with coupon", "{{first_name|Hi}}, your discount ends Sunday", `<h2 style="color:${c};font-size:24px;margin:0 0 8px">A special price, just for you</h2><p>Hi {{first_name|there}}, join {{course|your course}} this week and save.</p><div style="border:2px dashed ${c};border-radius:12px;padding:16px;margin:18px 0;text-align:center"><p style="margin:0 0 4px;font-size:13px;color:#6b7280">Use code</p><p style="margin:0;font-size:26px;font-weight:bold;color:${c}">SAVE20</p><p style="margin:4px 0 0;font-size:12px;color:#6b7280">Valid till Sunday midnight</p></div>${btn("Use my discount")}`],
    ["Test result follow-up", "{{score_percent}}% in your last test: here is your next step", `<h2 style="color:${c};font-size:22px;margin:0 0 8px">Your score: {{score_percent}}%</h2><p>Hi {{first_name|there}}, well done for attempting the test. Students who practise daily with our full course improve their score fastest.</p><table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0"><tr><td width="50%" style="padding:0 8px 0 0;vertical-align:top"><p style="margin:0"><b>Step-by-step solutions</b><br>Learn from every mistake</p></td><td width="50%" style="padding:0 0 0 8px;vertical-align:top"><p style="margin:0"><b>All-India rank</b><br>See where you stand</p></td></tr></table>${btn("Start the full course")}`],
    ["Payment reminder (soft)", "Your seat in {{course|the course}} is still waiting", `<p>Hi {{first_name|there}},</p><p>Your payment for <b>{{course|the course}}</b> did not finish. No problem: you can complete it in the app in under a minute.</p>${btn("Complete my enrollment")}<p style="font-size:13px;color:#6b7280">Facing an issue with payment? Just reply to this email and we will help.</p>`],
  ];
  let added = 0;
  for (const [name, subject, html] of list) {
    if (await one("SELECT id FROM templates WHERE workspace_id=? AND name=?", [ctx.ws.id, name])) continue;
    await run("INSERT INTO templates (workspace_id, name, subject, html) VALUES (?,?,?,?)", [ctx.ws.id, name, subject, cleanHtml(html)]);
    added++;
  }
  revalidatePath(`/w/${slug}/campaigns`);
  return { ok: added ? `${added} colourful templates added.` : "You already have these templates." };
});
