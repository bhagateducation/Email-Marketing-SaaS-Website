import { one, q, run, tx, type Row } from "./db";
import { readSendingPolicy, sendingDecision, type SendingDecision } from "./sending-policy";

export const EMAIL_JOB_TYPES = ["message.send", "campaign.send", "workflow.step", "workflow.manual_send"];
export const emailWorkReady = (workspaceColumn: string) => `NOT EXISTS (SELECT 1 FROM email_engine_state es WHERE es.workspace_id=${workspaceColumn} AND es.wake_at > UTC_TIMESTAMP())`;
export class SendingDeferred extends Error {
  decision: SendingDecision;
  constructor(decision: SendingDecision) {
    super(decision.reason === "quota" ? "Daily email quota reached. The engine will resume automatically." : "Outside the sending time window. The engine will resume automatically.");
    this.decision = decision;
  }
}
async function statusFor(ws: Row, now: Date) {
  const policy = readSendingPolicy(ws.mailprefs), zone = String(ws.timezone || "Asia/Kolkata");
  const base = sendingDecision(policy, zone, 0, now);
  let counter = await one("SELECT used FROM email_send_days WHERE workspace_id=? AND day=?", [ws.id, base.day]);
  if (!counter) {
    // Seed today's existing delivery records once when upgrading. Further attempts,
    // including retries of the same message, are counted by the atomic claim below.
    await run(`INSERT IGNORE INTO email_send_days(workspace_id,day,used)
      SELECT ?,?,COUNT(*) FROM messages WHERE workspace_id=? AND sent_at >= ? AND sent_at < ?`,
      [ws.id, base.day, ws.id, base.dayStart, base.dayEnd]);
    counter = await one("SELECT used FROM email_send_days WHERE workspace_id=? AND day=?", [ws.id, base.day]);
  }
  return sendingDecision(policy, zone, Number(counter?.used ?? 0), now);
}
async function saveGate(wsId: number, d: SendingDecision) {
  await run(`INSERT INTO email_engine_state(workspace_id,wake_at,check_at,reason) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE wake_at=VALUES(wake_at),check_at=VALUES(check_at),reason=VALUES(reason)`, [wsId, d.resumeAt, d.checkAt, d.reason]);
}
export async function sendingStatus(wsId: number, now = new Date()) {
  const ws = await one("SELECT id,timezone,mailprefs FROM workspaces WHERE id=?", [wsId]);
  if (!ws) throw new Error("Workspace missing");
  return statusFor(ws, now);
}
export async function refreshSendingEngine(wsId: number, now = new Date()) {
  return tx(async () => {
    const ws = await one("SELECT id,timezone,mailprefs FROM workspaces WHERE id=? FOR UPDATE", [wsId]);
    if (!ws) { await run("DELETE FROM email_engine_state WHERE workspace_id=?", [wsId]); return null; }
    const d = await statusFor(ws, now); await saveGate(wsId, d); return d;
  });
}
/** Only due boundaries are recalculated; sleeping workspaces do no email work. */
export async function refreshDueSendingEngines() {
  for (const row of await q("SELECT workspace_id FROM email_engine_state WHERE check_at <= UTC_TIMESTAMP() ORDER BY check_at LIMIT 100")) await refreshSendingEngine(Number(row.workspace_id));
}
export async function assertSendingOpen(wsId: number) {
  const d = await refreshSendingEngine(wsId);
  if (d && !d.allowed) throw new SendingDeferred(d);
}
/** Workspace lock + message claim + daily slot are one transaction across workers. */
export async function claimSendingSlot(messageId: number, now = new Date()): Promise<boolean> {
  const message = await one("SELECT workspace_id FROM messages WHERE id=? AND status='queued'", [messageId]);
  if (!message?.workspace_id) return false;
  const result = await tx(async () => {
    const ws = await one("SELECT id,timezone,mailprefs FROM workspaces WHERE id=? FOR UPDATE", [message.workspace_id]);
    if (!ws) return { claimed: false };
    const d = await statusFor(ws, now);
    if (!d.allowed) { await saveGate(ws.id, d); return { claimed: false, deferred: d }; }
    const claim = await run("UPDATE messages SET status='sending' WHERE id=? AND workspace_id=? AND status='queued'", [messageId, ws.id]);
    if (!claim.affectedRows) return { claimed: false };
    await run("UPDATE email_send_days SET used=used+1 WHERE workspace_id=? AND day=?", [ws.id, d.day]);
    await saveGate(ws.id, sendingDecision(d.policy, String(ws.timezone), d.used + 1, now));
    return { claimed: true };
  });
  if (result.deferred) throw new SendingDeferred(result.deferred);
  return result.claimed;
}
export const publicSendingStatus = (d: SendingDecision) => ({ allowed: d.allowed, reason: d.reason, resumeAt: d.resumeAt?.toISOString() ?? null, day: d.day, used: d.used, limit: d.policy.dailyLimit, remaining: d.policy.dailyLimit ? Math.max(0, d.policy.dailyLimit-d.used) : null, window: d.policy.window, start: d.policy.start, end: d.policy.end });
