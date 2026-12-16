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
