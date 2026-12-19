import { courseOfVideo, scoreBand } from "./appx-map.ts";
// How ready a student is to buy, from what they do in the app. Pure rules, no database: lib/scores.ts stores the result.
// Points are on the same 0-100 scale as the lead score (hot 50+, warm 25+) and halve every few days, so an old demo does not keep someone hot.
// A course the student already has scores nothing: they are not buying it again.
// Asking to buy (leaving a payment, the contact form, marked hot by the app) and looking around (demos, tests, videos) count apart: free demos
// and tests are cheap, so together they add at most `looking` points and never make anyone hot on their own.

export type Kind = "demo" | "test" | "test-high" | "cancelled" | "contact" | "hot";
export type Scoring = { video: number; demo: number; test: number; cancelled: number; contact: number; looking: number; halfLife: number; accessVideos: number };
export const SCORING: Scoring = { video: 10, demo: 25, test: 15, cancelled: 60, contact: 20, looking: 35, halfLife: 5, accessVideos: 8 };
/** Smallest and largest value the Settings form accepts. accessVideos 0 = do not guess access from videos. */
export const SCORING_LIMITS: Record<keyof Scoring, [number, number]> = { video: [0, 100], demo: [0, 100], test: [0, 100], cancelled: [0, 100], contact: [0, 100], looking: [0, 100], halfLife: [1, 60], accessVideos: [0, 100] };

export function readScoring(json: unknown): Scoring {
  let v: Record<string, unknown> = {};
  try { v = (typeof json === "string" ? JSON.parse(json) : json) ?? {}; } catch { /* defaults */ }
  const out = { ...SCORING };
  for (const k of Object.keys(SCORING) as (keyof Scoring)[]) {
    const n = v[k] == null || v[k] === "" ? NaN : Number(v[k]), [lo, hi] = SCORING_LIMITS[k];
    if (Number.isFinite(n)) out[k] = Math.round(Math.min(hi, Math.max(lo, n)));
  }
  return out;
}

const ASKS: Kind[] = ["cancelled", "contact", "hot"];
const points = (k: Kind, s: Scoring) => k === "test-high" ? s.test + 10 : k === "hot" ? 25 : s[k];
/** Courses are matched by name: the app sends no id with a video. Case and the app's trailing "*" do not matter. */
export const courseKey = (name: string | null | undefined) => courseOfVideo(String(name ?? "")).toLowerCase();

/** The buying signals inside one app event, with the points each is worth decided later (so changing Settings changes past events too). */
export function signalsOf(event: string, body: { marks: string; total: string; status: string }): Kind[] {
  const out: Kind[] = [];
  if (event === "demo-lead") out.push("demo");
  if (event === "payment-cancelled") out.push("cancelled");
  if (event === "contact") out.push("contact");
  if (event === "test-submitted") out.push(scoreBand(body.marks, body.total)?.band === "high" ? "test-high" : "test");
  if (out.length && body.status.trim().toLowerCase() === "hot") out.push("hot");
  return out;
}

export type Activity = {
  signals: { kind: Kind; course: string; at: Date }[];
  videos: { course: string; demo: boolean; at: Date }[]; // one per different video, at the time it was last watched
  bought: string[]; // names of the courses with an active enrollment
  calls?: { outcome: string; course: string; at: Date }[]; // results of sales calls
};
export type CourseInterest = { course: string; points: number; videos: number; has: "bought" | "videos" | null };

/** Points per course (highest first) and in total. `has` says why a course scores nothing: bought here, or watched like someone who owns it. */
export function interest(a: Activity, s: Scoring, now = new Date()): { total: number; courses: CourseInterest[] } {
  const by = new Map<string, { course: string; points: number; videos: number; classes: number }>();
  const at = (name: string) => {
    const k = courseKey(name);
    if (!by.has(k)) by.set(k, { course: courseOfVideo(name), points: 0, videos: 0, classes: 0 });
    return by.get(k)!;
  };
  const decay = (t: Date) => 0.5 ** (Math.max(0, +now - +t) / 864e5 / s.halfLife);
  // "Not interested" on a call clears what the student did for that course until then; anything after it counts again.
  const no = new Map<string, number>();
  for (const c of a.calls ?? []) if (c.outcome === "not_interested") no.set(courseKey(c.course), Math.max(no.get(courseKey(c.course)) ?? 0, +c.at));
  const live = (x: { course: string; at: Date }) => +x.at > (no.get(courseKey(x.course)) ?? 0);
  for (const x of a.signals) at(x.course); // the name as these write it is the one shown
  for (const v of a.videos) {
    const c = at(v.course);
    c.videos++;
    if (!v.demo) c.classes++; // demo classes are open to everyone, so they say nothing about access
  }
  const has = [...a.bought, ...(a.calls ?? []).filter((c) => c.outcome === "bought" && courseKey(c.course)).map((c) => c.course)];
  const bought = new Set(has.map(courseKey));
  for (const n of has) at(n);
  const hasIt = (name: string) => { const k = courseKey(name); return k && bought.has(k) ? "bought" : k && s.accessVideos > 0 && (by.get(k)?.classes ?? 0) >= s.accessVideos ? "videos" : null; };
  const items = [...a.signals.map((x) => ({ ...x, p: points(x.kind, s) })), ...a.videos.map((v) => ({ ...v, kind: "video" as const, p: s.video }))]
    .filter((x) => live(x) && !hasIt(x.course)).sort((x, y) => +y.at - +x.at); // newest first
  // The newest of each kind of asking counts once per course; looking around counts newest first until its points are used up.
  // Every part fades at the same speed, so the stored total can be faded in SQL and stays equal to working it out again.
  const asked = new Set<string>();
  let left = s.looking;
  for (const x of items) {
    let p = x.p;
    if (x.kind !== "video" && ASKS.includes(x.kind)) {
      const k = `${x.kind}|${courseKey(x.course)}`;
      if (asked.has(k)) continue;
      asked.add(k);
    } else { p = Math.min(p, left); left -= p; }
    at(x.course).points += p * decay(x.at);
  }
  const courses = [...by.values()].map((c): CourseInterest => {
    const has = hasIt(c.course);
    return { course: c.course, videos: c.videos, has, points: has ? 0 : c.points };
  }).sort((x, y) => y.points - x.points || x.course.localeCompare(y.course));
  return { total: courses.reduce((n, c) => n + c.points, 0), courses };
}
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
