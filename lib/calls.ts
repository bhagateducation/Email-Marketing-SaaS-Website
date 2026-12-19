import { courseKey } from "./intent.ts";
// What a sales call changes. Pure rules, no database: lib/call-log.ts stores the calls.

export type Outcome = "interested" | "no_answer" | "not_interested" | "bought";
export const OUTCOMES: Record<Outcome, { label: string; tone: string; effect: string }> = {
  interested: { label: "Interested", tone: "green", effect: "No automatic sales emails for 7 days. Back on the call list in 2 days." },
  no_answer: { label: "No answer", tone: "orange", effect: "Back on the call list tomorrow. After 3 in a row, only when the student does something new in the app." },
  not_interested: { label: "Not interested", tone: "gray", effect: "No automatic sales emails about this course any more, and what they did so far for it stops counting." },
  bought: { label: "Bought", tone: "blue", effect: "This course stops counting and is not offered again. Record the enrollment on their page if it is missing." },
};
export type Call = { outcome: Outcome; course: string; at: Date };
export const NEVER = new Date("9999-12-31T00:00:00Z");
const DAY = 864e5, INTERESTED_PAUSE = 7, INTERESTED_BACK = 2, MISSES = 3;

/** When the student is next due on the call list, and how many calls in a row went unanswered. `calls` may be in any order. */
export function callState(calls: Call[]): { hideUntil: Date | null; misses: number; last: Call | null } {
  const list = [...calls].sort((a, b) => +b.at - +a.at), last = list[0] ?? null;
  let misses = 0;
  while (list[misses]?.outcome === "no_answer") misses++;
  if (!last) return { hideUntil: null, misses: 0, last };
  if (last.outcome === "no_answer") return { hideUntil: misses >= MISSES ? NEVER : new Date(+last.at + DAY), misses, last };
  // After "not interested" or "bought" that course scores nothing, so the student is only here again for something else they want.
  return { hideUntil: new Date(+last.at + (last.outcome === "interested" ? INTERESTED_BACK : 1) * DAY), misses, last };
}

/** True while automatic sales emails (about this course, if one is given) must not go to the student. */
export function salesMailPaused(calls: Call[], course: string | null, now = new Date()): boolean {
  const last = [...calls].sort((a, b) => +b.at - +a.at).find((c) => c.outcome !== "no_answer");
  if (last?.outcome === "interested" && +now - +last.at < INTERESTED_PAUSE * DAY) return true;
  const key = courseKey(course);
  return !!key && calls.some((c) => (c.outcome === "not_interested" || c.outcome === "bought") && courseKey(c.course) === key);
}

// Append-only call log API used by Hot Leads forms and automated workflow checks.
export const OUTCOME_LABEL = Object.fromEntries(Object.entries(OUTCOMES).map(([k, v]) => [k, v.label])) as Record<Outcome, string>;
export const isOutcome = (v: unknown): v is Outcome => typeof v === "string" && Object.hasOwn(OUTCOMES, v);
export type CallLog = { outcome: Outcome; at: Date; courseId: number | null };
export type CallInput = { leadId: number; courseId: number | null; outcome: Outcome; note: string; idem: string };
export type AutoDecision = { action: "send" } | { action: "hold"; until: Date } | { action: "stop" };
export type CallStatusKey = "call_now" | "retry" | "interested" | "bought" | "closed";
export const RECORD_CALL_SQL = "INSERT IGNORE INTO call_logs (workspace_id, lead_id, course_id, outcome, note, user_id, idem, created_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())";
export const forCourse = <T extends { courseId: number | null }>(logs: T[], courseId: number | null) => logs.filter((l) => l.courseId == null || l.courseId === courseId);
export function autoDecision(logs: CallLog[], courseId: number | null, now = new Date()): AutoDecision {
  const scoped = forCourse(logs, courseId).sort((a, b) => +b.at - +a.at), last = scoped.find((c) => c.outcome !== "no_answer");
  if (last?.outcome === "bought" || last?.outcome === "not_interested") return { action: "stop" };
  if (last?.outcome === "interested" && +now - +last.at < 7 * DAY) return { action: "hold", until: new Date(+last.at + 7 * DAY) };
  return { action: "send" };
}
export function parseCall(f: Record<string, unknown>): CallInput | { error: string } {
  const leadId = Number(f.lead_id), courseId = f.course_id == null || f.course_id === "" ? null : Number(f.course_id), outcome = f.outcome;
  const note = String(f.note ?? "").trim().slice(0, 500), idem = String(f.idem ?? "");
  if (!Number.isSafeInteger(leadId) || leadId < 1) return { error: "Choose a student." };
  if (courseId !== null && (!Number.isSafeInteger(courseId) || courseId < 1)) return { error: "Choose a valid course." };
  if (!isOutcome(outcome)) return { error: "Choose a call outcome." };
  if (!/^[0-9a-f]{32}$/i.test(idem)) return { error: "Refresh the page and try again." };
  return { leadId, courseId, outcome, note, idem };
}
export function callStatus(logs: CallLog[], now = new Date(), tz = "UTC") {
  const ordered = [...logs].sort((a, b) => +b.at - +a.at), first = ordered[0] ?? null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  const calledToday = !!first && new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(first.at) === today;
  const state = callState(ordered.map((x) => ({ outcome: x.outcome, course: "", at: x.at })));
  const key: "call_now" | "retry" | "interested" | "bought" | "closed" = first?.outcome === "bought" ? "bought" : first?.outcome === "not_interested" ? "closed" : calledToday ? "interested" : state.misses ? "retry" : "call_now";
  return { key, label: first ? OUTCOME_LABEL[first.outcome] : "Call now", calledToday, until: state.hideUntil };
}

// Compatibility helpers for the Hot Leads call form and its append-only call log.
