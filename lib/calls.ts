// Calls to hot students: what each call result means for the list and for automatic messages. Pure: no database here
// (app/w/[slug]/hot-leads reads and writes call_logs; lib/domain.ts trigger() reads callState before starting an automation).
//   interested      -> no automatic message for 7 days (autoPauseUntil)
//   no_answer       -> hidden from the list for 1 day; after 3 in a row, never offered again
//   not_interested  -> never offered again (for that course)
//   bought          -> never offered again (for that course)
// The latest call decides: a later "interested" reopens a student, and an answered call resets the no-answer count.

export type Outcome = "interested" | "no_answer" | "not_interested" | "bought";
export const OUTCOMES: Outcome[] = ["interested", "no_answer", "not_interested", "bought"];
export const OUTCOME_LABEL: Record<Outcome, string> = { interested: "Interested", no_answer: "No answer", not_interested: "Not interested", bought: "Bought" };
export const PAUSE_DAYS = 7;
export const NO_ANSWER_HIDE_DAYS = 1;
export const NO_ANSWER_MAX = 3;

const DAY = 864e5;
export type CallLog = { outcome: Outcome; at: Date };
export type CallState = { hideUntil: Date | null; never: boolean; autoPauseUntil: Date | null };

export const isOutcome = (v: unknown): v is Outcome => typeof v === "string" && (OUTCOMES as string[]).includes(v);

export function callState(logs: CallLog[], now: Date): CallState {
  void now; // the state is a fact about the calls; callers compare its dates with now
  const sorted = logs.filter((l) => isOutcome(l.outcome) && !isNaN(+l.at)).sort((a, b) => +a.at - +b.at);
  let never = false, noAnswers = 0, hideUntil: Date | null = null, autoPauseUntil: Date | null = null;
  for (const l of sorted) {
    if (l.outcome === "no_answer") {
      noAnswers++;
      hideUntil = new Date(+l.at + NO_ANSWER_HIDE_DAYS * DAY);
      if (noAnswers >= NO_ANSWER_MAX) never = true;
    } else {
      noAnswers = 0;
      hideUntil = null;
      if (l.outcome === "interested") { never = false; autoPauseUntil = new Date(+l.at + PAUSE_DAYS * DAY); }
      else never = true;
    }
  }
  return { hideUntil, never, autoPauseUntil };
}

/** True when automatic (sales) messages to this student should wait: interested in the last 7 days, or never offer again. */
export const autoBlocked = (s: CallState, now: Date) => s.never || (!!s.autoPauseUntil && +s.autoPauseUntil > +now);

const dayIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

export type CallStatusKey = "call_now" | "retry" | "interested" | "bought" | "closed";
/** The call column of Hot Leads: what to do next, and whether someone called today (in the workspace's timezone). */
export function callStatus(logs: CallLog[], now: Date, tz: string): { key: CallStatusKey; label: string; calledToday: boolean; until: Date | null } {
  const s = callState(logs, now), today = dayIn(now, tz);
  const calledToday = logs.some((l) => !isNaN(+l.at) && dayIn(l.at, tz) === today);
  const last = [...logs].sort((a, b) => +b.at - +a.at)[0];
  if (s.never) return last?.outcome === "bought" ? { key: "bought", label: "Bought", calledToday, until: null } : { key: "closed", label: last?.outcome === "no_answer" ? `No answer ×${NO_ANSWER_MAX}` : "Not interested", calledToday, until: null };
  if (s.hideUntil && +s.hideUntil > +now) return { key: "retry", label: "No answer, try later", calledToday, until: s.hideUntil };
  if (s.autoPauseUntil && +s.autoPauseUntil > +now) return { key: "interested", label: "Interested", calledToday, until: s.autoPauseUntil };
  return { key: "call_now", label: "Call now", calledToday, until: null };
}

/** The key each outcome form carries so a double click or a resent form stores one call only (call_logs UNIQUE (workspace_id, idem)). */
export const isIdem = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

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
