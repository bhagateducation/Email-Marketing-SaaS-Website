// Stores each student's buying interest (rules: lib/intent.ts), so lists, segments and the dashboard can sort and filter by it in SQL.
// lead_scores keeps the points and the moment they were worked out; the database applies the decay since then (INTENT_SQL in lib/domain.ts).
// It is always rebuilt from what happened, never added up, so a purchase, a refund or new settings can only make it right, not drift.
import { one, q, run, type Row } from "./db";
import { courseOfVideo, normalize, parseBody } from "./appx-map";
import { interest, readScoring, signalsOf, type Activity, type Kind } from "./intent";
import { enqueue } from "./jobs";
import { bump } from "./live";

export const SIGNAL_DAYS = 90; // after this even the slowest half-life leaves little; older signals are deleted daily
const EVENTS = ["demo-lead", "payment-cancelled", "contact", "test-submitted"];

/** Records what an app event says about buying. The same thing for the same course counts once a day, however often it is sent. */
export async function addSignals(wsId: number, leadId: number, event: string, d: ReturnType<typeof normalize>, courseName: string, at = new Date()) {
  const kinds = signalsOf(event, d);
  if (!kinds.length) return;
  await run("INSERT IGNORE INTO intent_signals (workspace_id, lead_id, day, kind, course, at) VALUES ?",
    [kinds.map((k) => [wsId, leadId, at.toISOString().slice(0, 10), k, courseOfVideo(courseName).slice(0, 160), at])]);
}

export async function activityOf(wsId: number, ids: number[]) {
  const [signals, videos, bought, calls] = await Promise.all([
    q("SELECT lead_id, kind, course, at FROM intent_signals WHERE workspace_id=? AND lead_id IN (?) AND at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)", [wsId, ids, SIGNAL_DAYS]),
    q("SELECT lead_id, course, demo, last_at at FROM video_views WHERE workspace_id=? AND lead_id IN (?)", [wsId, ids]),
    q("SELECT e.lead_id, c.name course FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.workspace_id=? AND e.lead_id IN (?) AND e.status='active'", [wsId, ids]),
    q("SELECT lead_id, outcome, course, created_at at FROM call_logs WHERE workspace_id=? AND lead_id IN (?) AND outcome IN ('not_interested','bought')", [wsId, ids]),
  ]);
  const out = new Map<number, Activity>(ids.map((id) => [Number(id), { signals: [], videos: [], bought: [], calls: [] }]));
  for (const r of signals) out.get(Number(r.lead_id))?.signals.push({ kind: r.kind as Kind, course: r.course, at: new Date(r.at) });
  for (const r of videos) out.get(Number(r.lead_id))?.videos.push({ course: r.course, demo: !!r.demo, at: new Date(r.at) });
  for (const r of bought) out.get(Number(r.lead_id))?.bought.push(r.course);
  for (const r of calls) out.get(Number(r.lead_id))?.calls!.push({ outcome: r.outcome, course: r.course, at: new Date(r.at) });
  return out;
}
const scoringOf = async (wsId: number) => readScoring((await one("SELECT scoring FROM workspaces WHERE id=?", [wsId]))?.scoring);

/** Works out and saves the points of these students. */
export async function rescore(wsId: number, ids: number[]) {
  if (!ids.length) return;
  const [s, acts] = await Promise.all([scoringOf(wsId), activityOf(wsId, ids)]), now = new Date();
  now.setMilliseconds(0);
  const rows: unknown[][] = [], zero: number[] = [];
  for (const [id, a] of acts) {
    const { total, courses } = interest(a, s, now), seen = Math.max(0, ...a.signals.map((x) => +x.at), ...a.videos.map((x) => +x.at));
    if (total >= 0.5) rows.push([wsId, id, total, now, s.halfLife, courses[0].course.slice(0, 160), seen ? new Date(seen) : null]); else zero.push(id);
  }
  if (rows.length) await run("INSERT INTO lead_scores (workspace_id, lead_id, points, at, half_life, top_course, seen_at) VALUES ? ON DUPLICATE KEY UPDATE points=VALUES(points), at=VALUES(at), half_life=VALUES(half_life), top_course=VALUES(top_course), seen_at=VALUES(seen_at)", [rows]);
  if (zero.length) await run("DELETE FROM lead_scores WHERE workspace_id=? AND lead_id IN (?)", [wsId, zero]);
}

/** One student's interest per course, for their page. */
export async function interestOf(ws: Row, leadId: number) {
  return interest((await activityOf(ws.id, [leadId])).get(Number(leadId))!, readScoring(ws.scoring));
}

/** Works out every student again in the background, for example after the points were changed in Settings. */
export const queueRebuild = (wsId: number) => enqueue("scores.rebuild", {}, { wsId, dedupe: `scores:${wsId}:${Date.now()}` });

type Step = { backfill?: boolean; after?: number };
/**
 * One slice of a rebuild; queues the next slice, so a business with lakhs of students never holds a worker for long.
 * `backfill` (once, when this feature arrives) first reads the app events of the last 60 days into intent_signals, so scores are right from day one.
 */
export async function rebuildSlice(wsId: number, p: Step, jobId: number, size = 1000) {
  const after = Number(p.after) || 0, next = (s: Step) => enqueue("scores.rebuild", s, { wsId, dedupe: `scores:${wsId}:after:${jobId}` });
  if (p.backfill) {
    const rows = await q(`SELECT id, event, lead_id, payload, created_at FROM inbound_events WHERE workspace_id=? AND id > ? AND lead_id IS NOT NULL AND event IN (?)
      AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY) ORDER BY id LIMIT ?`, [wsId, after, EVENTS, size]);
    for (const e of rows) { const d = normalize(parseBody(String(e.payload ?? ""))); await addSignals(wsId, e.lead_id, e.event, d, d.course, new Date(e.created_at)); }
    return next(rows.length < size ? {} : { backfill: true, after: Number(rows[rows.length - 1].id) });
  }
  const ids = (await q(`SELECT lead_id FROM intent_signals WHERE workspace_id=? AND lead_id > ? UNION SELECT lead_id FROM video_views WHERE workspace_id=? AND lead_id > ?
    UNION SELECT lead_id FROM lead_scores WHERE workspace_id=? AND lead_id > ? ORDER BY lead_id LIMIT ?`, [wsId, after, wsId, after, wsId, after, size])).map((r) => Number(r.lead_id));
  await rescore(wsId, ids);
  if (ids.length === size) return next({ after: ids[ids.length - 1] });
  bump(wsId);
}

/** Daily: signals too old to matter, and scores that have faded to nothing. */
export async function sweepScores() {
  for (const w of await q("SELECT id FROM workspaces")) {
    for (let i = 0, n = 5000; i < 10 && n === 5000; i++) n = (await run("DELETE FROM intent_signals WHERE workspace_id=? AND at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY) LIMIT 5000", [w.id, SIGNAL_DAYS])).affectedRows;
    await run("DELETE FROM lead_scores WHERE workspace_id=? AND points * POW(0.5, TIMESTAMPDIFF(SECOND, at, UTC_TIMESTAMP()) / (half_life * 86400)) < 0.5 LIMIT 50000", [w.id]);
  }
}
