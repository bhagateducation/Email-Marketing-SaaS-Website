// Calls to hot students, database side: stores call results and reads them back. The rules are in lib/calls.ts (pure).
import { q, run } from "./db";
import { autoDecision, isOutcome, RECORD_CALL_SQL, type AutoDecision, type CallInput, type CallLog, type Outcome } from "./calls.ts";

export { forCourse } from "./calls.ts";
export type CallRow = CallLog & { id: number; courseId: number | null; note: string; userName: string | null };

/** Every call to these students (the newest 20,000 at most), oldest first, per student. */
export async function callLogsFor(wsId: number, leadIds: number[]): Promise<Map<number, CallRow[]>> {
  const out = new Map<number, CallRow[]>();
  const ids = [...new Set(leadIds.filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return out;
  // Newest first so a limit drops the oldest calls, then turned around.
  const rows = await q("SELECT c.id, c.lead_id, c.course_id, c.outcome, c.note, c.created_at, u.name user_name FROM call_logs c LEFT JOIN users u ON u.id=c.user_id WHERE c.workspace_id=? AND c.lead_id IN (?) ORDER BY c.created_at DESC, c.id DESC LIMIT 20000", [wsId, ids]);
  for (const r of rows.reverse()) {
    if (!isOutcome(r.outcome)) continue;
    const list = out.get(Number(r.lead_id)) ?? [];
    list.push({ id: Number(r.id), outcome: r.outcome as Outcome, at: new Date(r.created_at), courseId: r.course_id == null ? null : Number(r.course_id), note: String(r.note ?? ""), userName: r.user_name ?? null });
    out.set(Number(r.lead_id), list);
  }
  return out;
}

/** Stores one call result. The same form sent twice (double click, resend) has the same idem key: stored once, returns false. */
export async function recordCall(wsId: number, userId: number, c: CallInput): Promise<boolean> {
  const r = await run(RECORD_CALL_SQL, [wsId, c.leadId, c.courseId, c.outcome, c.note || null, userId, c.idem]);
  return r.affectedRows > 0;
}

/** What calls say about an automatic sales message to this student about this course (lib/calls.ts autoDecision). */
export async function callDecision(wsId: number, leadId: number, courseId: number | null | undefined, now = new Date()): Promise<AutoDecision> {
  const rows = await q("SELECT outcome, course_id, created_at FROM call_logs WHERE workspace_id=? AND lead_id=? ORDER BY created_at DESC, id DESC LIMIT 500", [wsId, leadId]);
  const logs = rows.reverse().filter((r) => isOutcome(r.outcome)).map((r) => ({ outcome: r.outcome as Outcome, at: new Date(r.created_at), courseId: r.course_id == null ? null : Number(r.course_id) }));
  return autoDecision(logs, courseId ?? null, now);
}
