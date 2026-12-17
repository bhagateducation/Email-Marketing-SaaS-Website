import { q } from "./db";
import { APPX_EVENTS, parseBody } from "./appx-map";
import { sendingDecision } from "./sending-policy";
import { OWN_TAB_EVENTS, countsByTab, isDemoRow, maskFields, type MonitorRow, type MonitorTab } from "./monitor";

export const MONITOR_LIMIT = 50;

/** Midnight today in the workspace's timezone, as a UTC instant. */
export const todayStart = (tz: string, now = new Date()) =>
  sendingDecision({ dailyLimit: 0, window: false, start: "09:00", end: "18:00", perMinute: 0 }, tz, 0, now).dayStart;

/**
 * Appx only (ruling 5): source 'appx'. The 'webhook' source is the generic receiver for other tools (forms, CRMs) with its own
 * log on Integrations › Webhooks, and Razorpay has its own; neither is the Appx feed.
 */
export const MONITOR_SOURCE = "appx";
const LIST_DAYS = 30, DEMO_SCAN = 500;

/** The events of a tab. "Other Events" is every Appx event without its own tab. */
export const eventsOf = (tab: MonitorTab): string[] =>
  tab === "other" ? Object.keys(APPX_EVENTS).filter((e) => !(OWN_TAB_EVENTS as readonly string[]).includes(e)) : [tab];

/**
 * The newest Appx webhooks of one tab (at most 50 from the last 30 days, only ids above `after` when given) and today's count
 * per tab, for one workspace. Each event is read on its own through ws_src_event_at (workspace_id, source, event, created_at),
 * newest first, so no query sorts or scans more than it returns. `demo` keeps only demo videos (Video Watches chips).
 * Phone numbers and emails are masked unless the viewer may export students (leads.export).
 */
export async function loadMonitor(ws: { id: number; timezone: string }, tab: MonitorTab, opts: { after?: number; canExport: boolean; demo?: boolean }) {
  const since = new Date(Date.now() - LIST_DAYS * 864e5), after = Math.max(0, Math.floor(opts.after ?? 0));
  const demo = !!opts.demo && tab === "video-watched", per = demo ? DEMO_SCAN : MONITOR_LIMIT;
  const parts = eventsOf(tab).map(() => `(SELECT id, event, status, note, created_at, payload FROM inbound_events FORCE INDEX (ws_src_event_at)
      WHERE workspace_id=? AND source=? AND event=? AND created_at >= ? AND id > ? ORDER BY created_at DESC LIMIT ${per})`);
  const rows = await q(`${parts.join(" UNION ALL ")} ORDER BY created_at DESC, id DESC LIMIT ${per}`,
    eventsOf(tab).flatMap((e) => [ws.id, MONITOR_SOURCE, e, since, after]));
  const counts = countsByTab(await q<{ event: string; n: number }>(
    "SELECT event, COUNT(*) n FROM inbound_events WHERE workspace_id=? AND source=? AND event IN (?) AND created_at >= ? GROUP BY event", // a covering range per event
    [ws.id, MONITOR_SOURCE, [...new Set([...OWN_TAB_EVENTS, ...Object.keys(APPX_EVENTS)])], todayStart(ws.timezone || "Asia/Kolkata")]));
  const out: MonitorRow[] = [];
  for (const r of rows) {
    let fields: Record<string, string> = {};
    try { fields = r.payload ? parseBody(String(r.payload)) : {}; } catch { /* unreadable body: the row still shows with its note */ }
    if (demo && !isDemoRow(fields)) continue;
    out.push({ id: Number(r.id), event: String(r.event), status: String(r.status), note: String(r.note ?? ""), created_at: new Date(r.created_at).toISOString(), fields: opts.canExport ? fields : maskFields(fields) });
    if (out.length >= MONITOR_LIMIT) break;
  }
  return { rows: out, counts };
}
