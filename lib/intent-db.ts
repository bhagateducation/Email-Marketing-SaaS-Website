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
 * `at` is when it happened (defaults to now, the time it was received). `ref` names the real-world event (such as a payment id): a second
 * report of the same event from another source (Appx and Razorpay both report a failed payment) adds no second signal.
 */
export async function addSignal(ws: Row, event: string, leadId: number, courseId: number | null, at?: Date | null, ref?: string | null): Promise<boolean> {
  const kind = signalKindFor(event);
  if (!kind || !leadId) return false;
  try {
    const w = weightsOf(ws)[kind];
    const when = at && !isNaN(+at) && +at <= Date.now() ? at : null;
    const r = await run("INSERT IGNORE INTO intent_signals (workspace_id, lead_id, course_id, kind, weight, ref, created_at) VALUES (?,?,?,?,?,?,COALESCE(?, UTC_TIMESTAMP()))",
      [ws.id, leadId, courseId ?? null, kind, w, ref ? String(ref).slice(0, 80) : null, when]);
    return r.affectedRows > 0;
  } catch (e) {
    // A deadlock or lock timeout has rolled back the whole webhook transaction: carrying on would write the rest outside it.
    const errno = (e as { errno?: number })?.errno;
    if (errno === 1213 || errno === 1205) throw e;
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
    `SELECT lead_id, ${decayed} s FROM intent_signals WHERE workspace_id=? AND created_at > ? GROUP BY lead_id HAVING ROUND(s, 1) >= ? ORDER BY s DESC, lead_id DESC LIMIT ?`,
    [now, w.halfLifeDays * 86400, workspaceId, since(now, w), min, Math.max(1, Math.min(1000, Math.floor(limit) || 1))]);
  return rows.map((r) => ({ leadId: Number(r.lead_id), score: Math.max(min, roundScore(Number(r.s))) }));
}

/** How many leads are hot (score >= HOT_MIN) right now. */
export async function hotCount(workspaceId: number, opts: { now?: Date; weights?: Weights } = {}): Promise<number> {
  const now = opts.now ?? new Date(), w = opts.weights ?? (await weightsFor(workspaceId));
  const r = await one<{ n: number }>(
    `SELECT COUNT(*) n FROM (SELECT ${decayed} s FROM intent_signals WHERE workspace_id=? AND created_at > ? GROUP BY lead_id HAVING ROUND(s, 1) >= ?) t`,
    [now, w.halfLifeDays * 86400, workspaceId, since(now, w), HOT_MIN]);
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
