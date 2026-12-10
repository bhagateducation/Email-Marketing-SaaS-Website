import { one, q, run } from "./db";
import { sendSystem } from "./mail";
import { APP_URL, money } from "./billing";
import { appxStats, type EventRow } from "./appx-map";
import { escapeHtml, readMailPrefs, toLocalInput } from "./pure";
import { eventPages } from "./event-pages";
import { sendingDecision } from "./sending-policy";
import { createHash } from "node:crypto";

/** Email counts of one workspace for emails created in a period (all time when none). `mail` = extra SQL on `m`, starting with AND. */
export async function mailNumbers(wsId: number, span: { from: Date; to?: Date } | null, mail = "") {
  const m = (await one(
    `SELECT SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.status='skipped') skipped, SUM(m.status IN ('queued','sending')) waiting,
            SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked, SUM(m.campaign_id IS NOT NULL AND m.status='sent') campaign, SUM(m.run_id IS NOT NULL AND m.status='sent') auto
     FROM messages m WHERE m.workspace_id=?${span ? " AND m.created_at >= ?" : ""}${span?.to ? " AND m.created_at < ?" : ""}${mail}`, [wsId, ...(span ? [span.from] : []), ...(span?.to ? [span.to] : [])]))!;
  const num = (k: string) => Number(m[k] ?? 0);
  return { sent: num("sent"), failed: num("failed"), skipped: num("skipped"), waiting: num("waiting"), opened: num("opened"), clicked: num("clicked"), campaign: num("campaign"), auto: num("auto") };
}

/** Today's numbers for one workspace, in its own timezone, for the daily email. */
export async function dayNumbers(ws: { id: number; timezone: string }, since: Date) {
  const mail = await mailNumbers(ws.id, { from: since });
  const leads = Number((await one("SELECT COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ?", [ws.id, since]))?.n ?? 0);
  const ev = (await eventPages("SELECT id, event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND status IN ('processed','logged') AND created_at >= ? AND event IN ('purchase','refund','signup','payment-cancelled','demo-lead')", [ws.id, since])) as EventRow[];
  const st = appxStats(ev, { tz: ws.timezone });
  return { ...mail, leads,
    purchases: st.count.purchase ?? 0, revenue: st.net, signups: st.count.signup ?? 0, cancelled: st.recovery.cancelled, demos: st.count["demo-lead"] ?? 0 };
}

/** Start of "today" in a timezone, as a UTC Date. */
export function startOfDay(tz: string, now = new Date()) {
  return sendingDecision({ dailyLimit: 0, window: false, start: "09:00", end: "18:00" }, tz, 0, now).dayStart;
}

/** Runs every minute from the job loop. Sends each workspace its report once a day, at or after the chosen time. */
export async function dailyReports() {
  const list = await q("SELECT id, name, slug, timezone, mailprefs FROM workspaces WHERE mailprefs LIKE '%\"on\":true%' AND status <> 'suspended'");
  for (const ws of list) {
    const prefs = readMailPrefs(ws.mailprefs);
    if (!prefs.daily.on || !prefs.daily.to) continue;
    const local = toLocalInput(new Date(), ws.timezone), today = local.slice(0, 10);
    if (prefs.last === today || local.slice(11) < prefs.daily.time) continue;
    const recipients = [...new Set(prefs.daily.to.split(/,\s*/).map((to) => to.trim().toLowerCase()).filter(Boolean))];
    const d = await dayNumbers(ws as never, startOfDay(ws.timezone));
    const row = (l: string, v: string) => `<tr><td style="padding:6px 0;color:#6b7280">${l}</td><td style="padding:6px 0;text-align:right;font-weight:600;color:#111827">${v}</td></tr>`;
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
    const html = `<h2 style="margin:0 0 4px;font-size:18px">${escapeHtml(ws.name)}: today so far</h2><p style="margin:0 0 14px;color:#6b7280">${today}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${row("Sales", `${money(d.revenue)} · ${d.purchases} orders`)}${row("App signups", String(d.signups))}${row("Demo leads", String(d.demos))}${row("Cancelled payments", String(d.cancelled))}${row("New leads", String(d.leads))}
        ${row("Emails delivered", `${d.sent} (${d.auto} automatic, ${d.campaign} campaign)`)}${row("Opened", `${d.opened} · ${pct(d.opened, d.sent)}`)}${row("Clicked", `${d.clicked} · ${pct(d.clicked, d.sent)}`)}${row("Failed or bounced", String(d.failed))}${row("Held back or skipped", String(d.skipped))}
      </table>
      <p style="margin:18px 0 0"><a href="${APP_URL()}/${ws.slug}/emails" style="color:#4f46e5">Open Email Marketing</a> · <a href="${APP_URL()}/${ws.slug}/appx-analytics" style="color:#4f46e5">Analytics</a></p>`;
    let allSent = true;
    for (const to of recipients) {
      const key = `daily-report:${ws.id}:${today}:${createHash("sha256").update(to).digest("hex")}`;
      await run("INSERT IGNORE INTO rate_limits(k,n,reset_at) VALUES (?,0,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 DAY))", [key]);
      if ((await one("SELECT n FROM rate_limits WHERE k=?", [key]))?.n === 1) continue;
      // One worker owns each recipient. A worker lost during SMTP leaves a held
      // claim for review rather than silently risking a duplicate delivery.
      const claim = await run("UPDATE rate_limits SET n=2 WHERE k=? AND n=0", [key]);
      if (!claim.affectedRows) { allSent = false; continue; }
      try {
        await sendSystem(to, `Daily report · ${ws.name} · ${today}`, html);
        await run("UPDATE rate_limits SET n=1 WHERE k=? AND n=2", [key]);
      } catch (error) {
        console.error("[daily report] delivery failed", ws.id, today, error);
        await run("UPDATE rate_limits SET n=0 WHERE k=? AND n=2", [key]);
        allSent = false;
      }
    }
    if (allSent && recipients.length) await run("UPDATE workspaces SET mailprefs=JSON_SET(mailprefs,'$.last',?) WHERE id=? AND mailprefs=?", [today, ws.id, ws.mailprefs]);
  }
}
