import { one, pj, q, run, getSetting, setSetting, type Row } from "./db";
import { bump } from "./live";
import { decrypt } from "./mail";
import { ImapFlow, type SearchObject } from "imapflow";
import { assertPublicMailHost } from "./net-guard";
import { imapProblem, parseBounce, type Bounce } from "./bounce-parse";
import { setIntegrationKey } from "./appx";

/** A business's bounce reader: on/off, the IMAP host (empty = guessed from the SMTP host), and the result of the last read. */
export type BounceCfg = { on: boolean; host?: string; last?: { at: string; found: number; moved: number; error?: string } };
export const bounceCfg = (ws: Row): BounceCfg => ({ on: false, ...pj<{ bounce?: BounceCfg }>(ws.integration, {}).bounce });
export const imapHostFor = (cfg: BounceCfg, smtpHost: string) => cfg.host || smtpHost.replace(/^(smtp|mail|send)\./i, "imap.");

const EVERY = 10 * 60_000; // each mailbox is read at most every 10 minutes
const KEYS: SearchObject[] = [{ from: "mailer-daemon" }, { from: "postmaster" }, { subject: "undeliver" }, { subject: "delivery status notification" }, { subject: "failure notice" }, { subject: "returned mail" }, { subject: "delivery has failed" }, { subject: "not delivered" }];

/** The email a bounce notice is about: by its Message-ID, else (own mailbox only) the latest one sent to that address. */
async function match(b: Bounce, wsId: number | null) {
  const ws = wsId ? " AND workspace_id=?" : "", wp = wsId ? [wsId] : [];
  if (b.ids.length) {
    const r = await one(`SELECT id, workspace_id, lead_id, to_email, status FROM messages WHERE provider_id IN (?)${ws} ORDER BY id DESC LIMIT 1`, [b.ids, ...wp]);
    if (r) return r;
  }
  if (!wsId || !b.recipients.length) return null; // the shared platform mailbox only trusts an exact Message-ID
  return one(`SELECT id, workspace_id, lead_id, to_email, status FROM messages WHERE workspace_id=? AND to_email IN (?) AND status IN ('sent','failed','bounced') AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 4 DAY) ORDER BY sent_at DESC LIMIT 1`, [wsId, b.recipients]);
}

/** Records what the receiving server said: a missing address is a bounce (never mailed again); anything else is a failure that can be resent. */
async function record(m: Row, b: Bounce) {
  if (m.status !== "sent") return;
  const error = `Returned by the receiving mail server: ${b.reason}`.slice(0, 480);
  await run("UPDATE messages SET status=?, error=? WHERE id=? AND status='sent'", [b.hard ? "bounced" : "failed", error, m.id]);
  bump(m.workspace_id as number);
  if (!b.hard) return;
  await run("INSERT IGNORE INTO suppressions (workspace_id, email, reason) VALUES (?,?, 'bounce')", [m.workspace_id, m.to_email]);
  if (m.lead_id) await run("UPDATE leads SET bounced_at=UTC_TIMESTAMP() WHERE id=? AND workspace_id=? AND email=?", [m.lead_id, m.workspace_id, m.to_email]);
}

/**
 * Reads one mailbox: finds bounce notices from the last 3 days, marks the emails they return as not delivered in the panel,
 * and moves each notice it matched to Trash so the inbox stays clean. Notices it cannot match to an email we sent stay untouched.
 */
export async function readBounces(box: { host: string; user: string; pass: string }, wsId: number | null) {
  await assertPublicMailHost(box.host);
  const im = new ImapFlow({ host: box.host, port: 993, secure: true, auth: { user: box.user, pass: box.pass }, logger: false, greetingTimeout: 15_000, socketTimeout: 60_000, disableAutoIdle: true });
  im.on("error", () => { /* a dropped connection fails the open call below; it must not crash the process */ });
  let found = 0, moved = 0;
  await im.connect();
  try {
    const lock = await im.getMailboxLock("INBOX");
    try {
      const uids = ((await im.search({ since: new Date(Date.now() - 3 * 864e5), or: KEYS }, { uid: true })) || []).slice(-40);
      const trash = uids.length ? (await im.list()).find((f) => f.specialUse === "\\Trash")?.path ?? null : null;
      for (const uid of uids) {
        const msg = await im.fetchOne(String(uid), { source: { maxLength: 200_000 } }, { uid: true });
        const b = msg && msg.source ? parseBounce(msg.source.toString("utf8")) : null;
        if (!b || b.delayed) continue;
        const m = await match(b, wsId);
        if (!m) continue;
        found++;
        await record(m, b);
        // To Trash (recoverable there); with no Trash folder it is only marked read, never deleted.
        if (trash && (await im.messageMove(String(uid), trash, { uid: true }))) moved++;
        else await im.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      }
    } finally {
      lock.release();
    }
    return { found, moved };
  } finally {
    await im.logout().catch(() => im.close());
  }
}

/** Reads the mailbox of one business now and remembers the result for the settings page. */
export async function readBusinessBounces(ws: Row) {
  const cfg = bounceCfg(ws), s = pj<Row>(ws.sender, {}), host = imapHostFor(cfg, String(s.smtp_host ?? ""));
  const last: NonNullable<BounceCfg["last"]> = { at: new Date().toISOString(), found: 0, moved: 0 };
  try {
    if (!s.smtp_host || !s.smtp_user || !s.smtp_pass) throw new Error("Connect your own mailbox first.");
    Object.assign(last, await readBounces({ host, user: String(s.smtp_user), pass: decrypt(String(s.smtp_pass)) }, Number(ws.id)));
  } catch (e) {
    last.error = imapProblem(e, host);
  }
  await setIntegrationKey(Number(ws.id), "bounce", { ...cfg, last });
  return last;
}

/** Once a minute: reads the mailbox that is due (one per run), plus the platform mailbox when BOUNCE_IMAP_HOST is set. */
export async function bounceSweep() {
  const due = (await q("SELECT id, sender, integration FROM workspaces WHERE integration LIKE '%\"bounce\"%' AND status <> 'suspended'"))
    .filter((w) => { const c = bounceCfg(w); return c.on && (!c.last || Date.now() - Date.parse(c.last.at) > EVERY); })
    .slice(0, 1); // one mailbox a minute, so a slow mail server never holds up sending
  for (const w of due) await readBusinessBounces(w);
  const host = process.env.BOUNCE_IMAP_HOST;
  if (host && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const last = await getSetting<{ at?: string }>("bounce_platform", {});
    if (!last.at || Date.now() - Date.parse(last.at) > EVERY) {
      const r = await readBounces({ host, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, null).catch((e) => ({ error: imapProblem(e, host) }));
      await setSetting("bounce_platform", { at: new Date().toISOString(), ...r });
    }
  }
}
