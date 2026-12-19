// Hot Leads list: the filters in the page's URL and how they narrow and order the students. Pure: no database here
// (app/w/[slug]/hot-leads/data.ts builds the rows from intent_signals, enrollments and call_logs).
import { DEFAULT_WEIGHTS, HOT_MIN, SIGNAL_KINDS, type SignalKind } from "./intent.ts";
import type { CallStatusKey } from "./calls.ts";

export type HotRow = {
  leadId: number;
  score: number;
  /** The course this student is most interested in now (highest course score among courses they have not bought). */
  topCourseId: number | null;
  /** Every course they showed interest in (any signal still counting). */
  courseIds: number[];
  lastAt: Date | null;
  /** How many signals still count. */
  activity: number;
  /** Courses they bought (active enrollments). */
  paidCourseIds: number[];
  call: CallStatusKey;
  calledToday: boolean;
};

export const STUDENT_OPTS = [["unpaid", "Unpaid"], ["paid_other", "Paid another course"], ["all", "All"]] as const;
export const ACTIVE_OPTS = [["any", "Any time"], ["today", "Today"], ["1", "Last 1 day"], ["3", "Last 3 days"], ["7", "Last 7 days"], ["30", "Last 30 days"]] as const;
export const CALL_OPTS = [["open", "To call"], ["now", "Call now"], ["today", "Called today"], ["all", "All"]] as const;
export const SORT_OPTS = [["score", "Score (hottest)"], ["recent", "Active most recently"], ["activity", "Most activity"]] as const;

type V<T extends readonly (readonly [string, string])[]> = T[number][0];
export type HotFilter = { course: number | null; min: number; student: V<typeof STUDENT_OPTS>; active: V<typeof ACTIVE_OPTS>; call: V<typeof CALL_OPTS>; sort: V<typeof SORT_OPTS> };

const pick = <T extends readonly (readonly [string, string])[]>(opts: T, v: string | undefined): V<T> => (opts.find(([k]) => k === v) ?? opts[0])[0];

/** The filters from the URL (?course=&min=&student=&active=&call=&sort=); anything unknown falls back to the default. */
export function hotParams(sp: Record<string, string | undefined>): HotFilter {
  const course = Number(sp.course), min = sp.min == null || sp.min.trim() === "" ? HOT_MIN : Number(sp.min);
  return {
    course: Number.isInteger(course) && course > 0 ? course : null,
    min: Number.isFinite(min) ? Math.min(999, Math.max(0, Math.round(min))) : HOT_MIN,
    student: pick(STUDENT_OPTS, sp.student),
    active: pick(ACTIVE_OPTS, sp.active),
    call: pick(CALL_OPTS, sp.call),
    sort: pick(SORT_OPTS, sp.sort),
  };
}

const dayIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

/** The rows that pass the filters, in the chosen order (ties: most recent first, then newest student). */
export function filterHot<T extends HotRow>(rows: T[], f: HotFilter, now: Date, tz: string): T[] {
  const today = dayIn(now, tz);
  const out = rows.filter((r) => {
    if (r.score < f.min) return false;
    if (f.course && !r.courseIds.includes(f.course)) return false;
    const top = f.course ?? r.topCourseId;
    if (f.student === "unpaid" && r.paidCourseIds.length) return false;
    if (f.student === "paid_other" && (!r.paidCourseIds.length || (top != null && r.paidCourseIds.includes(top)))) return false;
    if (f.active !== "any") {
      if (!r.lastAt) return false;
      if (f.active === "today" ? dayIn(r.lastAt, tz) !== today : +now - +r.lastAt > Number(f.active) * 864e5) return false;
    }
    if (f.call === "open" && (r.call === "retry" || r.call === "closed" || r.call === "bought")) return false;
    if (f.call === "now" && (r.call !== "call_now" || r.calledToday)) return false;
    if (f.call === "today" && !r.calledToday) return false;
    return true;
  });
  const recent = (r: HotRow) => (r.lastAt ? +r.lastAt : 0);
  const key = (r: HotRow) => (f.sort === "recent" ? recent(r) : f.sort === "activity" ? r.activity : r.score);
  return out.sort((a, b) => key(b) - key(a) || recent(b) - recent(a) || b.leadId - a.leadId);
}

/** How many students have each course as their top course, most first (the chips above the list). */
export function byCourse(rows: HotRow[]): { courseId: number; n: number }[] {
  const m = new Map<number, number>();
  for (const r of rows) if (r.topCourseId != null) m.set(r.topCourseId, (m.get(r.topCourseId) ?? 0) + 1);
  return [...m].map(([courseId, n]) => ({ courseId, n })).sort((a, b) => b.n - a.n || a.courseId - b.courseId);
}

/** What each intent signal means, in the student's timeline and the "Why hot" list. */
export const SIGNAL_LABEL: Record<SignalKind, string> = { cancelled: "Reached checkout (did not pay)", demo: "Demo / course page", test: "Submitted a test", contact: "Contact form", video: "Watched a video" };
const CHIP: Record<SignalKind, [string, string]> = { cancelled: ["cancelled payment", "cancelled payments"], demo: ["demo", "demos"], contact: ["contact form", "contact forms"], test: ["test", "tests"], video: ["video", "videos"] };
/** Signal kinds from the strongest (default weight) to the weakest. */
export const KINDS_BY_WEIGHT: SignalKind[] = [...SIGNAL_KINDS].sort((a, b) => DEFAULT_WEIGHTS[b] - DEFAULT_WEIGHTS[a]);

/** "1 cancelled payment", "2 demos"...: the "What they did" chips, strongest kind first. */
export function didChips(counts: Partial<Record<SignalKind, number>>): string[] {
  return KINDS_BY_WEIGHT.filter((k) => (counts[k] ?? 0) > 0).map((k) => `${counts[k]} ${CHIP[k][counts[k] === 1 ? 0 : 1]}`);
}

/** The course a student is most interested in now: the highest score among courses with a score that they have not bought (ties: lower id). */
export function topCourse(scores: Map<number | null, number>, paidCourseIds: number[]): number | null {
  let best: [number, number] | null = null;
  for (const [c, v] of scores) {
    if (c == null || v <= 0 || paidCourseIds.includes(c)) continue;
    if (!best || v > best[1] || (v === best[1] && c < best[0])) best = [c, v];
  }
  return best?.[0] ?? null;
}
