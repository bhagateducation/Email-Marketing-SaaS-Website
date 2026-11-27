import { one, pj, q, run, getSetting, setSetting, type Row } from "./db";
import { decrypt } from "./mail";
import { Imap, imapDate } from "./imap";
import { parseBounce, type Bounce } from "./bounce-parse";
import { setIntegrationKey } from "./appx";

/** A business's bounce reader: on/off, the IMAP host (empty = guessed from the SMTP host), and the result of the last read. */
export type BounceCfg = { on: boolean; host?: string; last?: { at: string; found: number; moved: number; error?: string } };
export const bounceCfg = (ws: Row): BounceCfg => ({ on: false, ...pj<{ bounce?: BounceCfg }>(ws.integration, {}).bounce });
export const imapHostFor = (cfg: BounceCfg, smtpHost: string) => cfg.host || smtpHost.replace(/^(smtp|mail|send)\./i, "imap.");

const EVERY = 10 * 60_000; // each mailbox is read at most every 10 minutes
const KEYS = ['FROM "mailer-daemon"', 'FROM "postmaster"', 'SUBJECT "undeliver"', 'SUBJECT "delivery status notification"', 'SUBJECT "failure notice"', 'SUBJECT "returned mail"', 'SUBJECT "delivery has failed"', 'SUBJECT "not delivered"'];
const or = (k: string[]): string => (k.length === 1 ? k[0] : `OR ${k[0]} ${or(k.slice(1))}`);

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
  if (!b.hard) return;
  await run("INSERT IGNORE INTO suppressions (workspace_id, email, reason) VALUES (?,?, 'bounce')", [m.workspace_id, m.to_email]);
  if (m.lead_id) await run("UPDATE leads SET bounced_at=UTC_TIMESTAMP() WHERE id=? AND workspace_id=?", [m.lead_id, m.workspace_id]);
}

/**
 * Reads one mailbox: finds bounce notices from the last 3 days, marks the emails they return as not delivered in the panel,
 * and moves each notice it matched to Trash so the inbox stays clean. Notices it cannot match to an email we sent stay untouched.
 */
export async function readBounces(box: { host: string; user: string; pass: string }, wsId: number | null) {
  const im = new Imap();
  let found = 0, moved = 0;
  try {
    await im.connect(box.host);
    await im.login(box.user, box.pass);
    await im.select("INBOX");
    const uids = (await im.search(`SINCE ${imapDate(new Date(Date.now() - 3 * 864e5))} ${or(KEYS)}`)).slice(-40);
    const trash = uids.length ? await im.trash() : null;
    for (const uid of uids) {
      const b = parseBounce(await im.fetch(uid));
      if (!b || b.delayed) continue;
      const m = await match(b, wsId);
      if (!m) continue;
      found++;
      await record(m, b);
      if (await im.toTrash(uid, trash)) moved++;
    }
    return { found, moved };
  } finally {
    await im.close();
  }
}

/** Reads the mailbox of one business now and remembers the result for the settings page. */
export async function readBusinessBounces(ws: Row) {
  const cfg = bounceCfg(ws), s = pj<Row>(ws.sender, {});
  const last: NonNullable<BounceCfg["last"]> = { at: new Date().toISOString(), found: 0, moved: 0 };
  try {
    if (!s.smtp_host || !s.smtp_user || !s.smtp_pass) throw new Error("Connect your own mailbox first.");
    Object.assign(last, await readBounces({ host: imapHostFor(cfg, String(s.smtp_host)), user: String(s.smtp_user), pass: decrypt(String(s.smtp_pass)) }, Number(ws.id)));
  } catch (e) {
    last.error = String((e as Error)?.message ?? e).slice(0, 200);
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
      const r = await readBounces({ host, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, null).catch((e) => ({ error: String((e as Error)?.message ?? e).slice(0, 200) }));
      await setSetting("bounce_platform", { at: new Date().toISOString(), ...r });
    }
  }
}
