// Buying intent: how close a student is to buying, from what they did in the app. Pure: no database here (lib/intent-db.ts reads the rows).
// Each signal is worth its weight on the day it happens and half as much every `halfLifeDays` after, so recent activity counts most.

export type Weights = { video: number; demo: number; test: number; cancelled: number; contact: number; halfLifeDays: number };
/** The intent signal kinds stored in intent_signals.kind, one per weight. */
export type SignalKind = Exclude<keyof Weights, "halfLifeDays">;
export const SIGNAL_KINDS: SignalKind[] = ["video", "demo", "test", "cancelled", "contact"];

export const DEFAULT_WEIGHTS: Readonly<Weights> = Object.freeze({ video: 2, demo: 5, test: 3, cancelled: 15, contact: 4, halfLifeDays: 7 });
/** One "hot" line everywhere (Hot Leads, Courses, Analytics, Overview): a score of 10 or more is hot. */
export const HOT_MIN = 10;
/** A score of 20 or more is "Very hot". */
export const VERY_HOT_MIN = 20;
export const WEIGHT_MAX = 100;
export const HALF_LIFE_MAX = 365;

const DAY = 864e5;
/** Scores are shown to 1 decimal; the database helpers round with this too, so every page shows the same number. */
export const roundScore = (n: number) => Math.round(n * 10) / 10;
/** Signals older than this many half-lives add under 0.002 each (at most weight 100) and are left out of database reads. */
export const HALF_LIVES_KEPT = 16;

/** Sum of each weight halved every `halfLifeDays` of age, rounded to 1 decimal. A signal dated after `now` counts in full. */
export function scoreFor(signals: { weight: number; at: Date }[], now: Date, halfLifeDays: number): number {
  const hl = halfLifeDays > 0 ? halfLifeDays : DEFAULT_WEIGHTS.halfLifeDays;
  let sum = 0;
  for (const s of signals) {
    const age = Math.max(0, (+now - +s.at) / DAY);
    if (Number.isFinite(age) && Number.isFinite(s.weight)) sum += s.weight * 0.5 ** (age / hl);
  }
  return roundScore(sum);
}

export function heatWord(score: number): "Very hot" | "Warm" | "Low" {
  return score >= VERY_HOT_MIN ? "Very hot" : score >= HOT_MIN ? "Warm" : "Low";
}

/** Score per course; signals with no known course are scored together under `null`. */
export function scoresByCourse(rows: { courseId: number | null; weight: number; at: Date }[], now: Date, halfLifeDays: number): Map<number | null, number> {
  const groups = new Map<number | null, { weight: number; at: Date }[]>();
  for (const r of rows) {
    const k = r.courseId ?? null;
    const g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  }
  return new Map([...groups].map(([k, g]) => [k, scoreFor(g, now, halfLifeDays)]));
}

/**
 * The workspace's scoring settings (workspaces.scoring, JSON text or an object). Missing or unreadable values fall back to the
 * defaults; numbers out of range are clamped (weights 0-100, half-life 1-365 days) and rounded to whole numbers.
 */
export function parseWeights(json: unknown): Weights {
  let o: unknown = json;
  if (typeof json === "string") { try { o = JSON.parse(json); } catch { o = null; } }
  const src = o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN; // plain decimals only, not "0x10" or "1e2"
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };
  const out = { ...DEFAULT_WEIGHTS };
  for (const k of SIGNAL_KINDS) out[k] = num(src[k], DEFAULT_WEIGHTS[k], 0, WEIGHT_MAX);
  out.halfLifeDays = num(src.halfLifeDays, DEFAULT_WEIGHTS.halfLifeDays, 1, HALF_LIFE_MAX);
  return out;
}

const EVENT_SIGNAL: Record<string, SignalKind> = { video: "video", "demo-lead": "demo", "test-submitted": "test", "payment-cancelled": "cancelled", contact: "contact" };
/** The signal kind an Appx event adds, if any. */
export function signalKindFor(event: string): SignalKind | null {
  return Object.hasOwn(EVENT_SIGNAL, event) ? EVENT_SIGNAL[event] : null;
}
