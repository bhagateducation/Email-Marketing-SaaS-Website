import { courseOfVideo, scoreBand } from "./appx-map.ts";
// How ready a student is to buy, from what they do in the app. Pure rules, no database: lib/scores.ts stores the result.
// Points are on the same 0-100 scale as the lead score (hot 50+, warm 25+) and halve every few days, so an old demo does not keep someone hot.
// A course the student already has scores nothing: they are not buying it again.

export type Kind = "demo" | "test" | "test-high" | "cancelled" | "contact" | "hot";
export type Scoring = { video: number; demo: number; test: number; cancelled: number; contact: number; halfLife: number; accessVideos: number };
export const SCORING: Scoring = { video: 10, demo: 25, test: 15, cancelled: 75, contact: 20, halfLife: 7, accessVideos: 8 };
/** Smallest and largest value the Settings form accepts. accessVideos 0 = do not guess access from videos. */
export const SCORING_LIMITS: Record<keyof Scoring, [number, number]> = { video: [0, 100], demo: [0, 100], test: [0, 100], cancelled: [0, 100], contact: [0, 100], halfLife: [1, 60], accessVideos: [0, 100] };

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
  for (const x of a.signals) if (live(x)) at(x.course).points += points(x.kind, s) * decay(x.at);
  for (const v of a.videos) {
    const c = at(v.course);
    if (live(v)) c.points += s.video * decay(v.at);
    c.videos++;
    if (!v.demo) c.classes++; // demo classes are open to everyone, so they say nothing about access
  }
  const has = [...a.bought, ...(a.calls ?? []).filter((c) => c.outcome === "bought" && courseKey(c.course)).map((c) => c.course)];
  const bought = new Set(has.map(courseKey));
  for (const n of has) at(n);
  const courses = [...by].map(([k, c]): CourseInterest => {
    const has = k && bought.has(k) ? "bought" : k && s.accessVideos > 0 && c.classes >= s.accessVideos ? "videos" : null;
    return { course: c.course, videos: c.videos, has, points: has ? 0 : c.points };
  }).sort((x, y) => y.points - x.points || x.course.localeCompare(y.course));
  return { total: courses.reduce((n, c) => n + c.points, 0), courses };
}
