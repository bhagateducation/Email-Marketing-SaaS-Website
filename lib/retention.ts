// Keeping the database small as years go by, per business, without heavy queries:
//  - year by year: see how many emails and app events each year holds, download a year as CSV, then delete it;
//  - automatically: each business can choose to clear old email text, old email logs and failed app events after N days.
// Every delete runs in batches of 5,000 rows on the (workspace_id, created_at) indexes, so the database is never locked for long
// and other businesses are not slowed down.
import { getSetting, q, run, setSetting } from "./db";
import { forgetIntegrationEvents } from "./memo";
import { SLIM_EVENTS, slimBody } from "./appx-map";
import { RETENTION_DAYS, type Retention } from "./retention-rules";
export { RETENTION_DAYS, readRetention, type Retention } from "./retention-rules";

export type YearRow = { year: number; emails: number; events: number };
const memo = new Map<number, { at: number; rows: YearRow[] }>();

/** Emails and app events per calendar year (UTC), newest first. Kept for 10 minutes per business. */
export async function yearCounts(wsId: number, fresh = false): Promise<YearRow[]> {
  const hit = memo.get(wsId);
  if (!fresh && hit && Date.now() - hit.at < 10 * 60_000) return hit.rows;
  const [m, e] = await Promise.all([
    q("SELECT YEAR(created_at) y, COUNT(*) n FROM messages WHERE workspace_id=? GROUP BY y", [wsId]),
    q("SELECT YEAR(created_at) y, COUNT(*) n FROM inbound_events WHERE workspace_id=? GROUP BY y", [wsId]),
  ]);
  const by = new Map<number, YearRow>();
  const row = (y: number) => by.get(y) ?? (by.set(y, { year: y, emails: 0, events: 0 }), by.get(y)!);
  for (const r of m) row(Number(r.y)).emails = Number(r.n);
  for (const r of e) row(Number(r.y)).events = Number(r.n);
  const rows = [...by.values()].sort((a, b) => b.year - a.year);
  memo.set(wsId, { at: Date.now(), rows });
  return rows;
}
export const forgetYearCounts = (wsId: number) => memo.delete(wsId);

/** The calendar year as a [from, to) pair of UTC dates. */
export const yearSpan = (y: number) => [new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y + 1, 0, 1))] as const;

export const ARCHIVE: Record<"emails" | "events", { table: string; cols: string[]; label: string }> = {
  // No email bodies in the archive: they are large and the log is what people look back at.
  emails: { table: "messages", cols: ["id", "created_at", "to_email", "subject", "status", "sent_at", "opened_at", "clicked_at", "campaign_id", "run_id", "lead_id", "error"], label: "Email log" },
  events: { table: "inbound_events", cols: ["id", "created_at", "source", "event", "status", "lead_id", "note", "payload"], label: "App events" },
};

/** Rows of one year in id order, a page at a time (keyset paging: each page is one index range read, however big the year). */
export async function* archiveRows(wsId: number, kind: keyof typeof ARCHIVE, year: number) {
  const a = ARCHIVE[kind], [from, to] = yearSpan(year);
  for (let after = 0; ;) {
    const rows = await q(`SELECT ${a.cols.join(",")} FROM ${a.table} WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND id > ? ORDER BY id LIMIT 2000`, [wsId, from, to, after]);
    if (!rows.length) return;
    yield rows;
    after = Number(rows[rows.length - 1].id);
    if (rows.length < 2000) return;
  }
}

/** Deletes one year's rows, up to `max` this call. Returns how many went and whether more remain. Years still in progress cannot be deleted. */
export async function deleteYear(wsId: number, kind: keyof typeof ARCHIVE, year: number, max = 200_000) {
  if (year >= new Date().getUTCFullYear()) throw new Error("Only past years can be deleted.");
  const a = ARCHIVE[kind], [from, to] = yearSpan(year);
  // Emails still waiting or being sent are never touched.
  const extra = kind === "emails" ? " AND status NOT IN ('queued','sending','paused')" : "";
  let rows = 0, last = 0;
  do { last = (await run(`DELETE FROM ${a.table} WHERE workspace_id=? AND created_at >= ? AND created_at < ?${extra} LIMIT 5000`, [wsId, from, to])).affectedRows; rows += last; } while (last === 5000 && rows < max);
  forgetYearCounts(wsId);
  if (kind === "events") forgetIntegrationEvents(wsId);
  return { rows, more: last === 5000 };
}

export const retentionOf = (wsId: number) => getSetting<Partial<Retention>>(`retention:${wsId}`, {}).then((v) => ({ bodies: 0, emails: 0, events: 0, ...v }) as Retention);
export const saveRetention = (wsId: number, r: Retention) => setSetting(`retention:${wsId}`, r);

export const VIDEO_DAYS = 180;
/** Daily, for every business: videos not watched again for VIDEO_DAYS days go. Without this the table would only ever grow. */
export async function sweepVideos() {
  const cutoff = new Date(Date.now() - VIDEO_DAYS * 864e5);
  for (const w of await q("SELECT id FROM workspaces"))
    for (let i = 0, n = 5000; i < 10 && n === 5000; i++) n = (await run("DELETE FROM video_views WHERE workspace_id=? AND last_at < ? LIMIT 5000", [w.id, cutoff])).affectedRows;
}

/** Finished background jobs are only a record; the email or student they were for has its own row. */
export const DONE_JOB_DAYS = 7;
/**
 * Daily, for every business, no setting needed: storage that only ever grew.
 *  - finished jobs older than a week (every email leaves one),
 *  - the text of emails already sent (new sends no longer keep it; this clears what older ones kept),
 *  - the raw body of test-result and demo events, cut down to the fields the panel reads (see slimBody), oldest first, a slice a night.
 * Students, payments, refunds and the log of what happened to each student are never touched here.
 */
export async function sweepStorage(budgetMs = 90_000) {
  const until = Date.now() + budgetMs;
  for (let i = 0, n = 5000; i < 20 && n === 5000 && Date.now() < until; i++)
    n = (await run("DELETE FROM jobs WHERE status='done' AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY) LIMIT 5000", [DONE_JOB_DAYS])).affectedRows;
  for (let i = 0, n = 5000; i < 20 && n === 5000 && Date.now() < until; i++)
    n = (await run("UPDATE messages SET html=NULL WHERE html IS NOT NULL AND status IN ('sent','bounced','skipped','simulated') AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) LIMIT 5000")).affectedRows;
  for (const w of await q("SELECT id FROM workspaces")) { if (Date.now() >= until) break; await slimOldEvents(Number(w.id), until); }
}

/** Cuts the stored body of old test-result and demo events down, from where the last night stopped (the place is remembered per business). */
export async function slimOldEvents(wsId: number, until: number, slice = 2000) {
  const key = `slim_events_cursor:${wsId}`;
  let after = Number(await getSetting<number>(key, 0)) || 0, done = 0;
  while (Date.now() < until) {
    const rows = await q("SELECT id, event, status, payload FROM inbound_events WHERE workspace_id=? AND id > ? ORDER BY id LIMIT ?", [wsId, after, slice]);
    if (!rows.length) break;
    for (const r of rows) {
      if (SLIM_EVENTS.has(String(r.event)) && (r.status === "processed" || r.status === "logged") && r.payload) {
        const cut = slimBody(String(r.payload));
        if (cut !== r.payload) { await run("UPDATE inbound_events SET payload=? WHERE id=?", [cut, r.id]); done++; }
      }
    }
    after = Number(rows[rows.length - 1].id);
    await setSetting(key, after);
    if (rows.length < slice) break;
  }
  return done;
}

/**
 * Daily, for every business that turned it on: clears what is older than its chosen age. At most 50,000 rows per business per
 * kind each day, so a first run on years of data spreads over several nights instead of one long, heavy night.
 */
export async function retentionSweep() {
  await sweepStorage().catch((e) => console.error("[retention] storage sweep", e));
  await sweepVideos();
  await (await import("./scores")).sweepScores();
  const rows = await q("SELECT k, v FROM settings WHERE k LIKE 'retention:%'");
  for (const r of rows) {
    const wsId = Number(String(r.k).slice(10));
    let v: Retention; try { v = { bodies: 0, emails: 0, events: 0, ...JSON.parse(String(r.v)) }; } catch { continue; }
    const jobs: [number, string][] = [
      [v.bodies, "UPDATE messages SET html=NULL WHERE workspace_id=? AND html IS NOT NULL AND status IN ('sent','bounced','skipped','failed','simulated') AND created_at < ? LIMIT 5000"],
      [v.emails, "DELETE FROM messages WHERE workspace_id=? AND status IN ('sent','failed','bounced','skipped','simulated') AND created_at < ? LIMIT 5000"],
      // Only app calls that created nothing; sales and signups stay, analytics are built from them.
      [v.events, "DELETE FROM inbound_events WHERE workspace_id=? AND status IN ('duplicate','rejected','ignored') AND created_at < ? LIMIT 5000"],
    ];
    for (const [days, sql] of jobs) {
      if (!RETENTION_DAYS.includes(days) || !days) continue;
      const cutoff = new Date(Date.now() - days * 864e5);
      for (let i = 0, n = 5000; i < 10 && n === 5000; i++) n = (await run(sql, [wsId, cutoff])).affectedRows;
    }
    forgetYearCounts(wsId);
    if (v.events) forgetIntegrationEvents(wsId);
  }
}
