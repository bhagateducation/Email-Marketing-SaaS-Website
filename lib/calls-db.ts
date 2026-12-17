// Calls to hot students, database side: stores call results and reads them back. The rules are in lib/calls.ts (pure).
import { q, run } from "./db";
import { autoBlocked, callState, isOutcome, type CallInput, type CallLog, type Outcome } from "./calls.ts";

export type CallRow = CallLog & { id: number; courseId: number | null; note: string; userName: string | null };

/** Every call to these students, oldest first, per student. */
export async function callLogsFor(wsId: number, leadIds: number[]): Promise<Map<number, CallRow[]>> {
  const out = new Map<number, CallRow[]>();
  const ids = [...new Set(leadIds.filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return out;
  const rows = await q("SELECT c.id, c.lead_id, c.course_id, c.outcome, c.note, c.created_at, u.name user_name FROM call_logs c LEFT JOIN users u ON u.id=c.user_id WHERE c.workspace_id=? AND c.lead_id IN (?) ORDER BY c.created_at, c.id LIMIT 20000", [wsId, ids]);
  for (const r of rows) {
    if (!isOutcome(r.outcome)) continue;
    const list = out.get(Number(r.lead_id)) ?? [];
    list.push({ id: Number(r.id), outcome: r.outcome as Outcome, at: new Date(r.created_at), courseId: r.course_id == null ? null : Number(r.course_id), note: String(r.note ?? ""), userName: r.user_name ?? null });
    out.set(Number(r.lead_id), list);
  }
  return out;
}

/** The calls that count for one course: those about that course and those about the student in general (no course). */
export const forCourse = <T extends { courseId: number | null }>(logs: T[], courseId: number | null) => logs.filter((l) => l.courseId == null || l.courseId === courseId);

/** Stores one call result. The same form sent twice (double click, resend) has the same idem key: stored once, returns false. */
export async function recordCall(wsId: number, userId: number, c: CallInput): Promise<boolean> {
  const r = await run("INSERT IGNORE INTO call_logs (workspace_id, lead_id, course_id, outcome, note, user_id, idem, created_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())",
    [wsId, c.leadId, c.courseId, c.outcome, c.note || null, userId, c.idem]);
  return r.affectedRows > 0;
}

/**
 * Whether automatic sales messages to this student about this course must wait: a call said "interested" in the last 7 days, or
 * "not interested", "bought" or 3 no-answers. Without a course only calls about the student in general count.
 */
export async function callBlocks(wsId: number, leadId: number, courseId: number | null | undefined, now = new Date()): Promise<boolean> {
  const rows = await q("SELECT outcome, created_at FROM call_logs WHERE workspace_id=? AND lead_id=? AND (course_id IS NULL OR course_id <=> ?) ORDER BY created_at LIMIT 2000", [wsId, leadId, courseId ?? null]);
  const logs = rows.filter((r) => isOutcome(r.outcome)).map((r) => ({ outcome: r.outcome as Outcome, at: new Date(r.created_at) }));
  return autoBlocked(callState(logs, now), now);
}
