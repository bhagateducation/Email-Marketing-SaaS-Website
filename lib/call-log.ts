// Sales calls: stores each call and what follows from it (rules: lib/calls.ts).
// call_state holds the one row per student that lists filter on; it is always rebuilt from call_logs.
import { one, q, run, tx, isDup } from "./db";
import { callState, OUTCOMES, salesMailPaused, type Call, type Outcome } from "./calls";
import { Fail } from "./auth";
import { activity } from "./domain";
import { rescore } from "./scores";
import { bump } from "./live";

/** SQL: this student (alias l) is due a call now. Three missed calls in a row end it until they do something new in the app. */
export const CALL_DUE_SQL = `(l.phone IS NOT NULL AND l.phone <> '' AND NOT EXISTS (SELECT 1 FROM call_state cs WHERE cs.workspace_id = l.workspace_id AND cs.lead_id = l.id AND cs.hide_until > UTC_TIMESTAMP()
  AND NOT (cs.misses >= 3 AND cs.last_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) AND EXISTS (SELECT 1 FROM lead_scores cn WHERE cn.workspace_id = l.workspace_id AND cn.lead_id = l.id AND cn.seen_at > cs.last_at))))`;

const callsOf = async (wsId: number, leadId: number) =>
  (await q("SELECT outcome, course, created_at at FROM call_logs WHERE workspace_id=? AND lead_id=? ORDER BY id DESC LIMIT 200", [wsId, leadId])).map((r): Call => ({ outcome: r.outcome as Outcome, course: r.course, at: new Date(r.at) }));

async function refresh(wsId: number, leadId: number) {
  const calls = await callsOf(wsId, leadId), s = callState(calls);
  if (s.last) await run("INSERT INTO call_state (workspace_id, lead_id, outcome, last_at, hide_until, misses) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE outcome=VALUES(outcome), last_at=VALUES(last_at), hide_until=VALUES(hide_until), misses=VALUES(misses)", [wsId, leadId, s.last.outcome, s.last.at, s.hideUntil, s.misses]);
  else await run("DELETE FROM call_state WHERE workspace_id=? AND lead_id=?", [wsId, leadId]);
  await rescore(wsId, [leadId]);
  bump(wsId);
  return calls;
}

/** Saves one call. `idem` is made when the form is drawn, so a double click or a resend saves it once. */
export async function logCall(wsId: number, c: { leadId: number; outcome: string; course: string; note: string; userId: number; userName: string; idem: string }) {
  if (!Object.hasOwn(OUTCOMES, c.outcome)) throw new Fail("Choose how the call went.");
  if (!/^[a-f0-9]{32}$/.test(c.idem)) throw new Fail("Reload the page and try again.");
  if (c.outcome === "bought" && !c.course) throw new Fail("Choose the course they bought.");
  return tx(async () => {
    if (!(await one("SELECT id FROM leads WHERE id=? AND workspace_id=? FOR UPDATE", [c.leadId, wsId]))) throw new Fail("Student not found.");
    try {
      await run("INSERT INTO call_logs (workspace_id, lead_id, course, outcome, note, user_id, idem) VALUES (?,?,?,?,?,?,?)", [wsId, c.leadId, c.course.slice(0, 160), c.outcome, c.note.slice(0, 400), c.userId, c.idem]);
    } catch (e) { if (isDup(e)) return false; throw e; }
    await activity(wsId, c.leadId, "call", [`${c.userName}: ${OUTCOMES[c.outcome as Outcome].label}`, c.course, c.note].filter(Boolean).join(" · "));
    await stopSalesMail(wsId, c.leadId, await refresh(wsId, c.leadId));
    return true;
  });
}

/** Takes back a call saved by mistake. Automatic emails it stopped are not started again. */
export async function undoCall(wsId: number, id: number) {
  return tx(async () => {
    const c = await one("SELECT lead_id, outcome FROM call_logs WHERE id=? AND workspace_id=?", [id, wsId]);
    if (!c) throw new Fail("That call is already removed.");
    await run("DELETE FROM call_logs WHERE id=?", [id]);
    await activity(wsId, c.lead_id, "call removed", OUTCOMES[c.outcome as Outcome]?.label ?? "");
    await refresh(wsId, c.lead_id);
  });
}

// Emails a student expects whatever was said on a call: their demo class, their test result, and everything after a purchase.
const SERVICE = ["demo.booked", "test.submitted", "enrollment.created", "course.expiring", "payment.refunded"];
/** Ends the automatic sales emails already under way that the calls say should not go. */
async function stopSalesMail(wsId: number, leadId: number, calls: Call[]) {
  const runs = await q("SELECT r.id, c.name course FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id LEFT JOIN courses c ON c.id=r.course_id WHERE r.workspace_id=? AND r.lead_id=? AND r.status='running' AND r.is_test=0 AND w.trigger_type NOT IN (?)", [wsId, leadId, SERVICE]);
  const ids = runs.filter((r) => salesMailPaused(calls, r.course)).map((r) => r.id);
  if (!ids.length) return;
  await run("UPDATE workflow_runs SET status='cancelled', note='Stopped after a call', finished_at=UTC_TIMESTAMP() WHERE id IN (?)", [ids]);
  await run("UPDATE messages SET status='skipped', error='Stopped after a call' WHERE run_id IN (?) AND status IN ('queued','paused')", [ids]);
}
/** Whether an automation must not start for this student because of what they said on a call. */
export async function heldByCall(wsId: number, leadId: number, triggerType: string, courseId?: number | null) {
  if (SERVICE.includes(triggerType)) return false;
  const calls = await callsOf(wsId, leadId);
  return calls.length > 0 && salesMailPaused(calls, courseId ? String((await one("SELECT name FROM courses WHERE id=?", [courseId]))?.name ?? "") : null);
}
