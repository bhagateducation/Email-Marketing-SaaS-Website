import { one, run, tx } from "./db";
import { Fail } from "./auth";
import { isEmail, randomToken, sha256 } from "./pure";

export const RECENT_FAILURE = "m.status IN ('failed','bounced') AND m.reviewed_at IS NULL AND m.updated_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)";
export const RECIPIENT_READY = `NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id=m.workspace_id AND s.email=m.to_email)
  AND (m.lead_id IS NULL OR EXISTS (SELECT 1 FROM leads l WHERE l.id=m.lead_id AND l.workspace_id=m.workspace_id AND l.email=m.to_email AND l.consent=1 AND l.unsubscribed_at IS NULL AND l.bounced_at IS NULL))`;
export const UNKNOWN_OUTCOME = "(m.error LIKE 'Delivery outcome unknown%' OR m.error LIKE 'Not sure it was sent%')";
export const RETRYABLE = `m.status='failed' AND COALESCE(m.error,'') NOT LIKE 'Delivery outcome unknown%' AND COALESCE(m.error,'') NOT LIKE 'Not sure it was sent%' AND ${RECIPIENT_READY}`;

/** Failed emails put aside by hand (reviewed_at is set): out of the Not delivered list and never part of a bulk resend. */
export const ARCHIVED = "m.status IN ('failed','bounced') AND m.reviewed_at IS NOT NULL";

/** Archive, restore or delete failed emails of one business. Emails that were sent or still wait are never touched. Returns how many changed. */
export async function fileFailures(wsId: number, op: "archive" | "restore" | "delete", ids: number[] | "recent") {
  if (ids !== "recent" && !ids.length) return 0;
  const which = ids === "recent" ? RECENT_FAILURE : "m.status IN ('failed','bounced') AND m.id IN (?)";
  const set = op === "archive" ? "m.reviewed_at=UTC_TIMESTAMP(), m.updated_at=m.updated_at"
    : op === "restore" ? "m.reviewed_at=NULL, m.updated_at=m.updated_at"
    // The row stays as an empty shell outside the business: its dedupe key is what stops a resumed campaign from emailing this student again.
    : "m.workspace_id=NULL, m.lead_id=NULL, m.campaign_id=NULL, m.run_id=NULL, m.to_email='', m.subject='', m.html=NULL, m.error=NULL, m.provider_id=NULL, m.status='deleted'";
  const only = op === "archive" ? " AND m.reviewed_at IS NULL" : op === "restore" ? " AND m.reviewed_at IS NOT NULL" : "";
  return (await run(`UPDATE messages m SET ${set} WHERE m.workspace_id=? AND ${which}${only}`, [wsId, ...(ids === "recent" ? [] : [ids])])).affectedRows;
}

/** Keeps the original delivery and old address suppression as history. */
export async function correctRecipient(wsId: number, messageId: number, email: string, actorId: number) {
  email = email.trim().toLowerCase();
  if (!isEmail(email) || email.length > 190) throw new Fail("Enter a valid corrected email address.");
  return tx(async (c) => {
    // Serialize corrections against each other, including a correction on another message for this lead.
    await one("SELECT id FROM workspaces WHERE id=? FOR UPDATE", [wsId], c);
    const m = await one("SELECT * FROM messages WHERE id=? AND workspace_id=? FOR UPDATE", [messageId, wsId], c);
    if (!m || !["failed", "bounced"].includes(m.status)) throw new Fail("This email no longer needs correction.");
    if (email === String(m.to_email).toLowerCase()) throw new Fail("Enter a different, verified address. This address was refused by the receiving server.");
    const lead = await one("SELECT * FROM leads WHERE id=? AND workspace_id=? FOR UPDATE", [m.lead_id, wsId], c);
    if (!lead) throw new Fail("This contact was removed. Add the correct contact first.");
    if (lead.email !== m.to_email) throw new Fail("This contact's address has already changed. Refresh the page before continuing.");
    if (!lead.consent || lead.unsubscribed_at) throw new Fail("This contact needs marketing consent before an email can be sent.");
    if (await one("SELECT 1 FROM suppressions WHERE workspace_id=? AND email=?", [wsId, email], c)) throw new Fail("The corrected address is suppressed. Use another verified address.");
    if (await one("SELECT id FROM leads WHERE workspace_id=? AND email=? AND id<>?", [wsId, email, lead.id], c)) throw new Fail("Another contact already uses that address. Review the contacts before continuing.");
    const originalStep = /^wf:\d+:(\d+)$/.exec(String(m.dedupe ?? ""));
    const dedupe = originalStep
      ? `wf:${m.run_id}:${originalStep[1]}:correct:${sha256(m.id + email).slice(0, 32)}`
      : `correct:${m.id}:${sha256(email).slice(0, 32)}`;
    if (await one("SELECT id FROM messages WHERE dedupe=?", [dedupe], c)) throw new Fail("A corrected email was already queued for this address.");
    await run("UPDATE leads SET email=?, bounced_at=NULL WHERE id=? AND workspace_id=?", [email, lead.id, wsId], c);
    const queued = await run("INSERT INTO messages (workspace_id,lead_id,campaign_id,run_id,step_id,to_email,subject,html,track,dedupe) VALUES (?,?,?,?,?,?,?,?,?,?)", [wsId, lead.id, m.campaign_id, m.run_id, m.step_id ?? null, email, m.subject, m.html, randomToken(16), dedupe], c);
    await run("INSERT INTO jobs (workspace_id,type,payload,run_at,dedupe) VALUES (?,'message.send',?,UTC_TIMESTAMP(),?)", [wsId, JSON.stringify({ id: queued.insertId }), `msg:${queued.insertId}`], c);
    await run("UPDATE messages SET reviewed_at=UTC_TIMESTAMP(),updated_at=updated_at WHERE workspace_id=? AND lead_id=? AND to_email=? AND status IN ('failed','bounced')", [wsId, lead.id, m.to_email], c);
    await run("INSERT INTO lead_activities (workspace_id,lead_id,type,detail) VALUES (?,?,'email.corrected',?)", [wsId, lead.id, `Address corrected from ${m.to_email} to ${email} by user ${actorId}; one email queued`], c);
    return queued.insertId;
  });
}
