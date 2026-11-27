import { one, q, run } from "./db";
import { leadKindSql } from "./pure.ts";
import { sendSystem } from "./mail";
import { APP_URL, money } from "./billing";
import { appxStats, type EventRow } from "./appx-map";
import { escapeHtml, readMailPrefs, toLocalInput } from "./pure";

/** Today's numbers for one workspace, in its own timezone. Used by the daily email and the Email hub. */
export async function dayNumbers(ws: { id: number; timezone: string }, since: Date, kind = "") {
  const m = (await one(
    `SELECT COUNT(*) total, SUM(status='sent') sent, SUM(status IN ('failed','bounced')) failed, SUM(status='skipped') skipped, SUM(status IN ('queued','sending')) waiting,
            SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked, SUM(campaign_id IS NOT NULL AND status='sent') campaign, SUM(run_id IS NOT NULL AND status='sent') auto
     FROM messages WHERE workspace_id=? AND created_at >= ?${kind && leadKindSql(kind) ? ` AND EXISTS (SELECT 1 FROM leads l WHERE l.id=messages.lead_id AND l.workspace_id=messages.workspace_id AND ${leadKindSql(kind)})` : ""}`, [ws.id, since]))!;
  const leads = Number((await one("SELECT COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ?", [ws.id, since]))?.n ?? 0);
  const ev = (await q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND status IN ('processed','logged') AND created_at >= ? AND event IN ('purchase','refund','signup','payment-cancelled','demo-lead') ORDER BY id LIMIT 20000", [ws.id, since])) as EventRow[];
  const st = appxStats(ev, { tz: ws.timezone });
  const num = (k: string) => Number(m[k] ?? 0);
  return { sent: num("sent"), failed: num("failed"), skipped: num("skipped"), waiting: num("waiting"), opened: num("opened"), clicked: num("clicked"), campaign: num("campaign"), auto: num("auto"), leads,
    purchases: st.count.purchase ?? 0, revenue: st.net, signups: st.count.signup ?? 0, cancelled: st.recovery.cancelled, demos: st.count["demo-lead"] ?? 0 };
}

/** Start of "today" in a timezone, as a UTC Date. */
export function startOfDay(tz: string, now = new Date()) {
  const local = toLocalInput(now, tz); // YYYY-MM-DDTHH:MM in the zone
  const offsetMin = (Date.parse(local + ":00Z") - Math.floor(+now / 60000) * 60000) / 60000;
  return new Date(Date.parse(local.slice(0, 10) + "T00:00:00Z") - offsetMin * 60000);
}

/** Runs every minute from the job loop. Sends each workspace its report once a day, at or after the chosen time. */
export async function dailyReports() {
  const list = await q("SELECT id, name, slug, timezone, mailprefs FROM workspaces WHERE mailprefs LIKE '%\"on\":true%' AND status <> 'suspended'");
  for (const ws of list) {
    const prefs = readMailPrefs(ws.mailprefs);
    if (!prefs.daily.on || !prefs.daily.to) continue;
    const local = toLocalInput(new Date(), ws.timezone), today = local.slice(0, 10);
    if (prefs.last === today || local.slice(11) < prefs.daily.time) continue;
    // Claim today's report first, so two processes never send it twice.
    const claim = await run("UPDATE workspaces SET mailprefs=? WHERE id=? AND mailprefs=?", [JSON.stringify({ ...prefs, last: today }), ws.id, ws.mailprefs]);
    if (!claim.affectedRows) continue;
    const d = await dayNumbers(ws as never, startOfDay(ws.timezone));
    const row = (l: string, v: string) => `<tr><td style="padding:6px 0;color:#6b7280">${l}</td><td style="padding:6px 0;text-align:right;font-weight:600;color:#111827">${v}</td></tr>`;
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
    const html = `<h2 style="margin:0 0 4px;font-size:18px">${escapeHtml(ws.name)}: today so far</h2><p style="margin:0 0 14px;color:#6b7280">${today}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${row("Sales", `${money(d.revenue)} · ${d.purchases} orders`)}${row("App signups", String(d.signups))}${row("Demo leads", String(d.demos))}${row("Cancelled payments", String(d.cancelled))}${row("New leads", String(d.leads))}
        ${row("Emails delivered", `${d.sent} (${d.auto} automatic, ${d.campaign} campaign)`)}${row("Opened", `${d.opened} · ${pct(d.opened, d.sent)}`)}${row("Clicked", `${d.clicked} · ${pct(d.clicked, d.sent)}`)}${row("Failed or bounced", String(d.failed))}${row("Held back or skipped", String(d.skipped))}
      </table>
      <p style="margin:18px 0 0"><a href="${APP_URL()}/${ws.slug}/emails" style="color:#4f46e5">Open Email Marketing</a> · <a href="${APP_URL()}/${ws.slug}/appx-analytics" style="color:#4f46e5">Analytics</a></p>`;
    for (const to of prefs.daily.to.split(/,\s*/).filter(Boolean)) {
      try { await sendSystem(to, `Daily report · ${ws.name} · ${today}`, html); } catch { /* one bad address must not stop the rest */ }
    }
  }
}
