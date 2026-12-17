// Calls to hot students: what each call result means for the list and for automatic messages. Pure: no database here
// (lib/calls-db.ts reads and writes call_logs; lib/domain.ts trigger() and advanceRun() ask autoDecision before sales emails).
//   interested      -> no automatic sales message to the STUDENT for 7 days (any course): automations wait, then go on
//   no_answer       -> hidden from the call list for 1 day; after 3 in a row, off the call list (gaveUp). Automatic offers still go.
//   not_interested  -> that course is never offered again (a call about no course: nothing is)
//   bought          -> same as not interested, for that course
// The latest call decides: a later "interested" reopens a student, and an answered call resets the no-answer count.

export type Outcome = "interested" | "no_answer" | "not_interested" | "bought";
export const OUTCOMES: Outcome[] = ["interested", "no_answer", "not_interested", "bought"];
export const OUTCOME_LABEL: Record<Outcome, string> = { interested: "Interested", no_answer: "No answer", not_interested: "Not interested", bought: "Bought" };
export const PAUSE_DAYS = 7;
export const NO_ANSWER_HIDE_DAYS = 1;
export const NO_ANSWER_MAX = 3;

const DAY = 864e5;
export type CallLog = { outcome: Outcome; at: Date };
export type CallState = { hideUntil: Date | null; never: boolean; gaveUp: boolean; autoPauseUntil: Date | null };

export const isOutcome = (v: unknown): v is Outcome => typeof v === "string" && (OUTCOMES as string[]).includes(v);

export function callState(logs: CallLog[], now: Date): CallState {
  void now; // the state is a fact about the calls; callers compare its dates with now
  const sorted = logs.filter((l) => isOutcome(l.outcome) && !isNaN(+l.at)).sort((a, b) => +a.at - +b.at);
  let never = false, noAnswers = 0, hideUntil: Date | null = null, autoPauseUntil: Date | null = null;
  for (const l of sorted) {
    if (l.outcome === "no_answer") {
      noAnswers++;
      hideUntil = new Date(+l.at + NO_ANSWER_HIDE_DAYS * DAY);
    } else {
      noAnswers = 0;
      hideUntil = null;
      if (l.outcome === "interested") { never = false; autoPauseUntil = new Date(+l.at + PAUSE_DAYS * DAY); }
      else never = true;
    }
  }
  return { hideUntil, never, gaveUp: noAnswers >= NO_ANSWER_MAX, autoPauseUntil };
}

/** The calls that count for one course: those about that course and those about the student in general (no course). */
export const forCourse = <T extends { courseId: number | null }>(logs: T[], courseId: number | null) => logs.filter((l) => l.courseId == null || l.courseId === courseId);

export type AutoDecision = { action: "send" } | { action: "hold"; until: Date } | { action: "stop" };
/**
 * Before an automatic sales message about `courseId` (null: about no course): "stop" when a call said not interested or bought for
 * that course (or about the student in general); "hold" until 7 days after the latest "interested" call about any course; else "send".
 * No answers never block: the offer may still go.
 */
export function autoDecision(logs: (CallLog & { courseId: number | null })[], courseId: number | null, now: Date): AutoDecision {
  if (callState(forCourse(logs, courseId), now).never) return { action: "stop" };
  const until = callState(logs.filter((l) => l.outcome === "interested"), now).autoPauseUntil;
  return until && +until > +now ? { action: "hold", until } : { action: "send" };
}

const dayIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

export type CallStatusKey = "call_now" | "retry" | "interested" | "bought" | "closed";
/** The call column of Hot Leads: what to do next, and whether someone called today (in the workspace's timezone). */
export function callStatus(logs: CallLog[], now: Date, tz: string): { key: CallStatusKey; label: string; calledToday: boolean; until: Date | null } {
  const s = callState(logs, now), today = dayIn(now, tz);
  const calledToday = logs.some((l) => !isNaN(+l.at) && dayIn(l.at, tz) === today);
  const last = [...logs].sort((a, b) => +b.at - +a.at)[0];
  if (s.never) return last?.outcome === "bought" ? { key: "bought", label: "Bought", calledToday, until: null } : { key: "closed", label: "Not interested", calledToday, until: null };
  if (s.gaveUp) return { key: "closed", label: `No answer ×${NO_ANSWER_MAX}`, calledToday, until: null };
  if (s.hideUntil && +s.hideUntil > +now) return { key: "retry", label: "No answer, try later", calledToday, until: s.hideUntil };
  if (s.autoPauseUntil && +s.autoPauseUntil > +now) return { key: "interested", label: "Interested", calledToday, until: s.autoPauseUntil };
  return { key: "call_now", label: "Call now", calledToday, until: null };
}

/** The key each outcome form carries so a double click or a resent form stores one call only (call_logs UNIQUE (workspace_id, idem)). */
export const isIdem = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

/** How a call is stored (lib/calls-db.ts recordCall): a second insert with the same (workspace_id, idem) is ignored. */
export const RECORD_CALL_SQL = "INSERT IGNORE INTO call_logs (workspace_id, lead_id, course_id, outcome, note, user_id, idem, created_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())";

export type CallInput = { leadId: number; courseId: number | null; outcome: Outcome; note: string; idem: string };
/** Reads the outcome form. */
export function parseCall(f: Record<string, unknown>): CallInput | { error: string } {
  const str = (k: string) => String(f[k] ?? "").trim();
  const leadId = Number(str("lead_id")), course = str("course_id"), courseId = course ? Number(course) : null;
  if (!Number.isInteger(leadId) || leadId <= 0) return { error: "Student not found." };
  if (courseId !== null && (!Number.isInteger(courseId) || courseId <= 0)) return { error: "Course not found." };
  const outcome = str("outcome");
  if (!isOutcome(outcome)) return { error: "Pick a call result." };
  const idem = str("idem");
  if (!isIdem(idem)) return { error: "This form is out of date. Reload the page and try again." };
  return { leadId, courseId, outcome, note: str("note").slice(0, 500), idem };
}

/** A WhatsApp chat link for a phone number; a bare 10-digit number (or one with a leading 0) is taken as Indian (+91). */
export function waLink(phone: string | null | undefined): string | null {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (/^0\d{10}$/.test(d)) d = d.slice(1);
  if (/^\d{10}$/.test(d)) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? `https://wa.me/${d}` : null;
}

/** "just now", "10m ago", "3h ago", "2d ago", or "never". */
export function agoText(at: Date | null | undefined, now: Date): string {
  if (!at || isNaN(+at)) return "never";
  const s = Math.max(0, (+now - +at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
