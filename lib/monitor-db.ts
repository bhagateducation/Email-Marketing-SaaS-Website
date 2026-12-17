import { q } from "./db";
import { parseBody } from "./appx-map";
import { sendingDecision } from "./sending-policy";
import { OWN_TAB_EVENTS, countsByTab, maskFields, type MonitorRow, type MonitorTab } from "./monitor";

export const MONITOR_LIMIT = 50;

/** Midnight today in the workspace's timezone, as a UTC instant. */
export const todayStart = (tz: string, now = new Date()) =>
  sendingDecision({ dailyLimit: 0, window: false, start: "09:00", end: "18:00", perMinute: 0 }, tz, 0, now).dayStart;

/**
 * The newest webhooks of one tab (at most 50, only those after `after` when given) and today's count per tab, for one
 * workspace. Phone numbers and emails are masked unless the viewer may export students (leads.export).
 */
export async function loadMonitor(ws: { id: number; timezone: string }, tab: MonitorTab, opts: { after?: number; canExport: boolean }) {
  const own = OWN_TAB_EVENTS as readonly string[];
  const where = tab === "other" ? "event NOT IN (?)" : "event = ?";
  const rows = await q(
    `SELECT id, event, status, note, created_at, payload FROM inbound_events WHERE workspace_id=? AND ${where} AND id > ? ORDER BY created_at DESC, id DESC LIMIT ${MONITOR_LIMIT}`,
    [ws.id, tab === "other" ? own : tab, Math.max(0, Math.floor(opts.after ?? 0))],
  );
  const counts = countsByTab(await q<{ event: string; n: number }>(
    "SELECT event, COUNT(*) n FROM inbound_events WHERE workspace_id=? AND created_at >= ? GROUP BY event", [ws.id, todayStart(ws.timezone || "Asia/Kolkata")]));
  const out: MonitorRow[] = rows.map((r) => {
    let fields: Record<string, string> = {};
    try { fields = r.payload ? parseBody(String(r.payload)) : {}; } catch { /* unreadable body: the row still shows with its note */ }
    return { id: Number(r.id), event: String(r.event), status: String(r.status), note: String(r.note ?? ""), created_at: new Date(r.created_at).toISOString(), fields: opts.canExport ? fields : maskFields(fields) };
  });
  return { rows: out, counts };
}
