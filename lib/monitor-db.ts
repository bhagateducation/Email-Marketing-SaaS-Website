import { q } from "./db";
import { APPX_EVENTS } from "./appx-map";
import { sendingDecision } from "./sending-policy";
import { OWN_TAB_EVENTS, countsByTab, flattenPayload, isDemoRow, maskFields, type MonitorRow, type MonitorTab } from "./monitor";

export const MONITOR_LIMIT = 50;

/** Midnight today in the workspace's timezone, as a UTC instant. */
export const todayStart = (tz: string, now = new Date()) =>
  sendingDecision({ dailyLimit: 0, window: false, start: "09:00", end: "18:00", perMinute: 0 }, tz, 0, now).dayStart;

/**
 * Appx only (ruling 5): source 'appx'. The 'webhook' source is the generic receiver for other tools (forms, CRMs) with its own
 * log on Integrations › Webhooks, and Razorpay has its own; neither is the Appx feed.
 */
export const MONITOR_SOURCE = "appx";
const LIST_DAYS = 30;

/** The events of a tab. "Other Events" is every Appx event without its own tab. */
export const eventsOf = (tab: MonitorTab): string[] =>
  tab === "other" ? Object.keys(APPX_EVENTS).filter((e) => !(OWN_TAB_EVENTS as readonly string[]).includes(e)) : [tab];

type Raw = { id: number; event: string; status: string; note: string | null; created_at: Date; payload: string | null };
const COLS = "id, event, status, note, created_at, payload";
// Every demo video's stored body holds "demo" or "free" (in the title, or in the isDemo / demo / isFree key): a SQL prefilter
// that can only keep too many, never drop one. isDemoRow then decides exactly.
const DEMO_SQL = " AND (payload LIKE '%demo%' OR payload LIKE '%free%')";

/**
 * The Appx webhooks of one tab for one workspace, read per event through ws_src_event_at (workspace_id, source, event, created_at).
 *  - First page (no `after`): the newest 50 of the last 30 days.
 *  - Poll (`after` = highest id the page has): the OLDEST 50 above that id, so a burst of more than 50 in one interval is
 *    never skipped; `more` tells the page to ask again at once, from `cursor` (the highest id read).
 * `demo` keeps only demo videos (Video Watches chips), paging back through the 30 days until 50 are found.
 * Also today's count per tab. Phone numbers and emails are masked unless the viewer may export students (leads.export).
 */
export async function loadMonitor(ws: { id: number; timezone: string }, tab: MonitorTab, opts: { after?: number; canExport: boolean; demo?: boolean }) {
  const since = new Date(Date.now() - LIST_DAYS * 864e5), after = Math.max(0, Math.floor(opts.after ?? 0));
  const demo = !!opts.demo && tab === "video-watched", events = eventsOf(tab), extra = demo ? DEMO_SQL : "";
  const keep = (r: Raw) => { const fields = flattenPayload(String(r.payload ?? "")); return demo && !isDemoRow(fields) ? null : { r, fields }; };
  const picked: { r: Raw; fields: Record<string, string> }[] = [];
  let more = false, cursor = after; // cursor: the highest id read, kept or filtered out (demo), so a poll never re-reads a row
  if (after > 0) {
    // Ordered by id everywhere, so the highest id read is a safe cursor: no lower id is left behind. The created_at bound (from
    // 5 minutes before the cursor row's time) is only there so each per-event read is an index range on ws_src_event_at
    // instead of the event's whole history; ids are assigned at insert together with created_at, never minutes apart.
    const cur = await q<{ created_at: Date }>("SELECT created_at FROM inbound_events WHERE id=? AND workspace_id=?", [after, ws.id]);
    const from = cur[0] ? new Date(+new Date(cur[0].created_at) - 5 * 60e3) : since;
    const rows = await q<Raw>(events.map(() => `(SELECT ${COLS} FROM inbound_events FORCE INDEX (ws_src_event_at)
        WHERE workspace_id=? AND source=? AND event=? AND created_at >= ? AND id > ?${extra} ORDER BY id ASC LIMIT ${MONITOR_LIMIT})`).join(" UNION ALL ") +
      ` ORDER BY id ASC LIMIT ${MONITOR_LIMIT}`, events.flatMap((e) => [ws.id, MONITOR_SOURCE, e, from, after]));
    more = rows.length >= MONITOR_LIMIT;
    for (const r of rows) cursor = Math.max(cursor, Number(r.id));
    for (const r of rows) { const k = keep(r); if (k) picked.push(k); }
  } else {
    // Newest first; for demo videos, page back (created_at, id) until 50 demos are found or the 30 days are read.
    let before: { at: Date; id: number } | null = null;
    for (let page = 0; page < 40 && picked.length < MONITOR_LIMIT; page++) {
      const cursor = before ? " AND (created_at < ? OR (created_at = ? AND id < ?))" : "";
      const rows: Raw[] = await q<Raw>(events.map(() => `(SELECT ${COLS} FROM inbound_events FORCE INDEX (ws_src_event_at)
          WHERE workspace_id=? AND source=? AND event=? AND created_at >= ?${cursor}${extra} ORDER BY created_at DESC, id DESC LIMIT ${MONITOR_LIMIT})`).join(" UNION ALL ") +
        ` ORDER BY created_at DESC, id DESC LIMIT ${MONITOR_LIMIT}`,
        events.flatMap((e) => [ws.id, MONITOR_SOURCE, e, since, ...(before ? [before.at, before.at, before.id] : [])]));
      for (const r of rows) { const k = keep(r); if (k && picked.length < MONITOR_LIMIT) picked.push(k); }
      if (!demo || rows.length < MONITOR_LIMIT) break;
      const last = rows[rows.length - 1];
      before = { at: new Date(last.created_at), id: Number(last.id) };
    }
  }
  const counts = countsByTab(await q<{ event: string; n: number }>(
    "SELECT event, COUNT(*) n FROM inbound_events WHERE workspace_id=? AND source=? AND event IN (?) AND created_at >= ? GROUP BY event", // a covering range per event
    [ws.id, MONITOR_SOURCE, [...new Set([...OWN_TAB_EVENTS, ...Object.keys(APPX_EVENTS)])], todayStart(ws.timezone || "Asia/Kolkata")]));
  const out: MonitorRow[] = picked.map(({ r, fields }) => ({ id: Number(r.id), event: String(r.event), status: String(r.status), note: String(r.note ?? ""),
    created_at: new Date(r.created_at).toISOString(), fields: opts.canExport ? fields : maskFields(fields) }));
  for (const r of out) cursor = Math.max(cursor, r.id);
  return { rows: out, counts, more, cursor };
}
