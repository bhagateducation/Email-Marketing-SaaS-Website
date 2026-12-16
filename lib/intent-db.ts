// Buying intent, database side: stores intent signals and reads scores. The scoring rules are in lib/intent.ts (pure).
// Every read is limited to one workspace and to signals young enough to still count (HALF_LIVES_KEPT half-lives), through the
// intent_signals keys ws_lead (workspace_id, lead_id, created_at) and ws_created (workspace_id, created_at, lead_id, weight).
import { one, q, run, type Row } from "./db";
import { HALF_LIVES_KEPT, HOT_MIN, parseWeights, roundScore, scoresByCourse, signalKindFor, type Weights } from "./intent.ts";

/** The workspace's scoring weights (workspaces.scoring), with defaults for anything unset. */
export const weightsOf = (ws: Row | null | undefined): Weights => parseWeights(ws?.scoring);

export async function weightsFor(workspaceId: number): Promise<Weights> {
  return weightsOf(await one("SELECT scoring FROM workspaces WHERE id=?", [workspaceId]));
}

/**
 * Stores one intent signal for an Appx event (video, demo-lead, test-submitted, payment-cancelled, contact), weighted with the
 * workspace's weights at this moment. Never throws: a webhook must not fail because of its score, so a failure is logged and skipped.
 * `at` is when it happened (defaults to now, the time it was received).
 */
export async function addSignal(ws: Row, event: string, leadId: number, courseId: number | null, at?: Date | null): Promise<boolean> {
  const kind = signalKindFor(event);
  if (!kind || !leadId) return false;
  try {
    const w = weightsOf(ws)[kind];
    const when = at && !isNaN(+at) && +at <= Date.now() ? at : null;
    await run("INSERT INTO intent_signals (workspace_id, lead_id, course_id, kind, weight, created_at) VALUES (?,?,?,?,?,COALESCE(?, UTC_TIMESTAMP()))",
      [ws.id, leadId, courseId ?? null, kind, w, when]);
    return true;
  } catch (e) {
    console.error(`[intent] signal not stored (workspace ${ws.id}, lead ${leadId}, ${kind}):`, (e as Error)?.message ?? e);
    return false;
  }
}

// The decayed sum for each lead; rounding happens in JS (roundScore) so it matches scoreFor exactly.
const decayed = "SUM(weight * POW(0.5, GREATEST(0, TIMESTAMPDIFF(SECOND, created_at, ?)) / ?))";
const since = (now: Date, w: Weights) => new Date(+now - HALF_LIVES_KEPT * w.halfLifeDays * 864e5);

/**
 * Current intent score per lead. With `leadIds`, only those leads (each present in the result, 0 when it has no signals);
 * without, every lead with a signal recent enough to count.
 */
export async function leadScores(workspaceId: number, leadIds?: number[], opts: { now?: Date; weights?: Weights } = {}): Promise<Map<number, number>> {
  const now = opts.now ?? new Date(), w = opts.weights ?? (await weightsFor(workspaceId));
  const out = new Map<number, number>();
  const ids = leadIds ? [...new Set(leadIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : null;
  if (ids && !ids.length) return out;
  for (const id of ids ?? []) out.set(id, 0);
  const rows = await q<{ lead_id: number; s: number }>(
    `SELECT lead_id, ${decayed} s FROM intent_signals WHERE workspace_id=? ${ids ? "AND lead_id IN (?)" : ""} AND created_at > ? GROUP BY lead_id`,
    [now, w.halfLifeDays * 86400, workspaceId, ...(ids ? [ids] : []), since(now, w)]);
  for (const r of rows) out.set(Number(r.lead_id), roundScore(Number(r.s)));
  return out;
}

/** The hottest leads first: those scoring at least `minScore` (default HOT_MIN), at most `limit`. */
export async function topHot(workspaceId: number, limit = 50, opts: { now?: Date; weights?: Weights; minScore?: number } = {}): Promise<{ leadId: number; score: number }[]> {
  const now = opts.now ?? new Date(), w = opts.weights ?? (await weightsFor(workspaceId)), min = opts.minScore ?? HOT_MIN;
  const rows = await q<{ lead_id: number; s: number }>(
    `SELECT lead_id, ${decayed} s FROM intent_signals WHERE workspace_id=? AND created_at > ? GROUP BY lead_id HAVING s >= ? ORDER BY s DESC, lead_id DESC LIMIT ?`,
    [now, w.halfLifeDays * 86400, workspaceId, since(now, w), min - 0.05, Math.max(1, Math.min(1000, Math.floor(limit) || 1))]);
  return rows.map((r) => ({ leadId: Number(r.lead_id), score: roundScore(Number(r.s)) })).filter((r) => r.score >= min);
}

/** How many leads are hot (score >= HOT_MIN) right now. */
export async function hotCount(workspaceId: number, opts: { now?: Date; weights?: Weights } = {}): Promise<number> {
  const now = opts.now ?? new Date(), w = opts.weights ?? (await weightsFor(workspaceId));
  const r = await one<{ n: number }>(
    `SELECT COUNT(*) n FROM (SELECT ${decayed} s FROM intent_signals WHERE workspace_id=? AND created_at > ? GROUP BY lead_id HAVING s >= ?) t`,
    [now, w.halfLifeDays * 86400, workspaceId, since(now, w), HOT_MIN - 0.05]);
  return Number(r?.n ?? 0);
}

/** One lead's score per course (null = signals with no known course), for the student profile. */
export async function courseScores(workspaceId: number, leadId: number, opts: { now?: Date; weights?: Weights } = {}): Promise<Map<number | null, number>> {
  const now = opts.now ?? new Date(), w = opts.weights ?? (await weightsFor(workspaceId));
  const rows = await q<{ course_id: number | null; weight: number; created_at: Date }>(
    "SELECT course_id, weight, created_at FROM intent_signals WHERE workspace_id=? AND lead_id=? AND created_at > ? ORDER BY created_at DESC LIMIT 5000",
    [workspaceId, leadId, since(now, w)]);
  return scoresByCourse(rows.map((r) => ({ courseId: r.course_id == null ? null : Number(r.course_id), weight: Number(r.weight), at: new Date(r.created_at) })), now, w.halfLifeDays);
}
