/** What a bounce notice ("Undelivered Mail Returned to Sender", "Delivery Status Notification (Failure)") says about the email it returns. */
export type Bounce = { recipients: string[]; ids: string[]; status: string; reason: string; hard: boolean; delayed: boolean };
export const UNKNOWN_DELIVERY = "Delivery outcome unknown";
export const deliveryUnknown = (message: unknown) => typeof message === "string" && /^(Delivery outcome unknown|Not sure it was sent)/.test(message);

const unfold = (s: string) => s.replace(/\r?\n[ \t]+/g, " ");

/** A 550 policy/spam refusal does not prove that the recipient is missing. */
export function missingRecipient(reason: string) {
  if (/\b5\.7\.\d|spam|policy|blocked|blacklist|mailbox full|quota/i.test(reason)) return false;
  return /\b5\.1\.[01236]\b|user unknown|no such user|does not exist|unknown user|mailbox (unavailable|not found)|address (not found|invalid)|invalid recipient/i.test(reason);
}

/**
 * Reads a bounce notice. Returns null for anything that is not one, so ordinary mail in the inbox is never touched.
 * ids = every Message-ID in it (the returned email's own id is among them); hard = the address does not exist (stop mailing it);
 * delayed = only a "still trying" notice (nothing to record yet).
 */
export function parseBounce(raw: string): Bounce | null {
  const text = unfold(raw.slice(0, 400_000));
  const head = text.slice(0, Math.max(0, text.search(/\r?\n\r?\n/)) || 4000);
  const from = /^from:.*$/im.exec(head)?.[0] ?? "", subject = /^subject:.*$/im.exec(head)?.[0] ?? "";
  const dsn = /message\/delivery-status/i.test(text) || /^x-failed-recipients:/im.test(text);
  const looks = /mailer-daemon|postmaster|mail delivery/i.test(from) && /undeliver|delivery (status|failure|has failed)|returned|failure notice|could not be delivered|not delivered|delivery incomplete/i.test(subject);
  if (!dsn && !looks) return null;

  const recipients = new Set<string>();
  for (const m of text.matchAll(/^(?:final|original)-recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)>?/gim)) recipients.add(m[1].toLowerCase());
  for (const m of text.matchAll(/^x-failed-recipients:\s*(.+)$/gim)) for (const a of m[1].split(/[,\s]+/)) if (a.includes("@")) recipients.add(a.replace(/[<>]/g, "").toLowerCase());
  const ids = [...new Set([...text.matchAll(/^message-id:\s*(<[^>\s]+>)/gim)].map((m) => m[1]))];
  const status = /^status:\s*([245]\.\d{1,3}\.\d{1,3})/im.exec(text)?.[1] ?? "";
  const action = /^action:\s*(\w+)/im.exec(text)?.[1]?.toLowerCase() ?? "";
  const diag = /^diagnostic-code:\s*(?:smtp;\s*)?(.+)$/im.exec(text)?.[1] ?? /\b(5\d\d[ -][^\r\n]{4,})/.exec(text)?.[1] ?? "";
  const reason = (diag || (status ? `Status ${status}` : "Returned by the receiving mail server")).replace(/\s+/g, " ").trim().slice(0, 300);
  // A final DSN can retain a transient SMTP status after the relay stops retrying.
  const delayed = action !== "failed" && (action === "delayed" || status.startsWith("4.") || (!status && /delay|will retry|still trying/i.test(subject)));
  // A transient status does not prove the recipient is permanently invalid.
  const hard = !delayed && !status.startsWith("4.") && missingRecipient(`${status} ${diag}`);
  return { recipients: [...recipients], ids, status, reason, hard, delayed };
}

/** What went wrong, in words a business owner can act on (imapflow itself only says "Command failed" for a refused password). */
export function imapProblem(e: unknown, host: string) {
  const x = (e ?? {}) as { message?: string; code?: string; authenticationFailed?: boolean; responseText?: string };
  if (x.authenticationFailed) return "The mailbox refused the email and password. Check them under Your own mailbox (SMTP) above; the reader uses the same ones.";
  if (x.code === "ENOTFOUND" || x.code === "EAI_AGAIN") return `The mail server ${host} was not found. Enter your incoming mail server (IMAP), for example imap.hostinger.com.`;
  if (x.code === "ECONNREFUSED" || x.code === "ETIMEDOUT" || /timeout/i.test(x.message ?? "")) return `${host} did not answer on port 993. Check the server name, and that IMAP is allowed for this mailbox.`;
  return (x.responseText || x.message || String(e)).slice(0, 200);
}

/** Asked before failed emails are deleted. Kept here, not in a client component: the Email logs page reads it on the server. */
export const DELETE_ASK = "The email and its error are removed for good and leave the Failed numbers. This cannot be undone.";
