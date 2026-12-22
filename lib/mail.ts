import nodemailer from "nodemailer";
import sanitizeHtml from "sanitize-html";
import { one, run, tx, pj, isDup, type Row } from "./db";
import { APP_URL, takeSend } from "./billing";
import type { Foot } from "./kinds";
import { footerHtml } from "./email-footer";
import { appSecret, decrypt, secrets } from "./secret-box";
import { accessFor, activeHalt, escapeHtml, fmtDate, hmac, randomToken, readMailPrefs, cleanCss, safeEqual, checkMailbox, canSendWith } from "./pure";
import { Fail } from "./auth";
import { missingRecipient, UNKNOWN_DELIVERY } from "./bounce-parse";
import { assertSendingOpen, claimSendingSlot, emailWorkReady } from "./sending-engine";
import { defaultPerMinute, effectivePerMinute, MAX_PER_MINUTE, readSendingPolicy } from "./sending-policy";
import { createHash } from "node:crypto";
import { isPlaceholderEmail } from "./appx-map";

export { decrypt, encrypt, onCurrentKey } from "./secret-box";

// Rich content from editors is stored and rendered only after this. Email designs may use full HTML and CSS:
// <style> blocks (kept at the top) and any inline style, both cleaned by cleanCss. Scripts, forms and event handlers never pass.
export const cleanHtml = (html: string) => {
  const styles: string[] = [];
  const rest = html.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => { const c = cleanCss(css).trim(); if (c) styles.push(c); return ""; });
  const body = sanitizeHtml(rest, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "h1", "h2", "h3", "h4", "h5", "h6", "span", "center", "hr", "font", "u", "s", "small", "sup", "sub", "section", "header", "footer", "article", "main", "figure", "figcaption", "picture", "source"],
    allowedAttributes: {
      "*": ["style", "align", "valign", "class", "id", "dir", "width", "height", "bgcolor", "role", "title", "lang"],
      a: ["href", "target", "rel", "name"], img: ["src", "alt", "srcset", "border"], source: ["srcset", "media", "type"], font: ["color", "face", "size"],
      td: ["colspan", "rowspan", "nowrap"], th: ["colspan", "rowspan", "scope"], table: ["cellpadding", "cellspacing", "border"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https", "data"] },
    transformTags: { "*": (tagName, attribs) => ({ tagName, attribs: attribs.style ? { ...attribs, style: cleanCss(attribs.style) } : attribs }) },
  });
  return (styles.length ? `<style>${styles.join("\n")}</style>` : "") + body;
};

/** A full HTML document for sending: the design's <style> blocks go in <head>, where Gmail and Outlook read them.
 *  "light only" asks dark-mode mail apps (Apple Mail, iOS, Outlook) to keep the design as made, so text never turns dark-on-dark. */
export function emailDocument(fragment: string) {
  const styles: string[] = [];
  const body = fragment.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => { styles.push(css); return ""; });
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only}</style>${styles.length ? `<style>${styles.join("\n")}</style>` : ""}</head><body style="margin:0;padding:0">${body}</body></html>`;
}

/** Workspaces allowed to send through the platform mailbox (the owner's own business). Everyone else must connect their own email. */
export const platformMailAllowed = (slug: unknown, sender?: unknown) => [true, "true"].includes(pj<Row>(sender as string, {}).platform_ok) || (process.env.PLATFORM_MAIL_SLUGS || "").split(",").map((x) => x.trim()).filter(Boolean).includes(String(slug));
/** True when this workspace can send emails right now: its own mailbox, or the owner's workspace on the platform mailbox. */
// The platform mailbox counts only when it is really set up (or, on a developer's computer, when pretend-sending is switched on).
export const canSend = (ws: { slug?: unknown; sender?: unknown }) => { const s = pj<Row>(ws.sender, {}); return canSendWith(!!(s.smtp_host && s.smtp_user && s.smtp_pass), platformMailAllowed(ws.slug, ws.sender), process.env); };
export const smtpConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
/** Pretend-sending for local development only: MAIL_SIMULATE=1, never in production. Without it, no mail server means the email is not sent and says why. */
export const mailSimulated = () => process.env.MAIL_SIMULATE === "1" && process.env.NODE_ENV !== "production";
const platformFrom = () => process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@example.test";

/** wait(): holds until this mailbox's next free slot. It comes BEFORE the final quota/hours check and the message claim,
 *  so an email that waited past closing time (or past midnight) is checked against the rules as they are when it really goes. */
type Transport = { send: (m: { from: string; to: string; replyTo?: string; subject: string; html: string; headers?: Record<string, string> }) => Promise<string>; from: string; verify: () => Promise<unknown>; wait: () => Promise<void> };

/**
 * One pooled SMTP connection set per mailbox, kept open between emails: no new TLS handshake and login for every email
 * (that is slow, and repeated logins are what gets a mailbox flagged). Emails of one mailbox are spaced evenly at its
 * "emails per minute" speed, so a campaign never leaves as a burst. Different businesses never share a pace.
 */
type Pooled = { t: ReturnType<typeof nodemailer.createTransport>; last: number; next: number; gap: number };
const mg = globalThis as unknown as { __mailPools?: Map<string, Pooled>; __mailSweep?: ReturnType<typeof setInterval> };
const pools = () => (mg.__mailPools ??= new Map());
/** Closes every pooled connection (after a mailbox or speed change, so the next email uses the new settings). */
export function dropTransports() { for (const p of pools().values()) p.t.close(); pools().clear(); }
function sweepIdle() {
  if (mg.__mailSweep) return;
  mg.__mailSweep = setInterval(() => { const now = Date.now(); for (const [k, p] of pools()) if (now - p.last > 5 * 60_000) { p.t.close(); pools().delete(k); } }, 60_000);
  mg.__mailSweep.unref?.();
}
/** Waits for this mailbox's next free slot. Slots are reserved in order, so parallel workers never send two emails at once to one mailbox's pace. */
async function pace(p: Pooled) {
  const now = Date.now(), at = Math.max(now, p.next);
  p.next = at + p.gap; p.last = now;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}
function transportFor(sender: Row | null, perMinute = defaultPerMinute()): Transport | null {
  const own = sender?.smtp_host && sender?.smtp_user && sender?.smtp_pass;
  if (!own && !smtpConfigured()) return null;
  const port = Number(own ? sender!.smtp_port : process.env.SMTP_PORT) || 465;
  const host = String(own ? sender!.smtp_host : process.env.SMTP_HOST), user = String(own ? sender!.smtp_user : process.env.SMTP_USER);
  const pass = own ? decrypt(sender!.smtp_pass) : String(process.env.SMTP_PASS);
  const rate = Math.max(1, Math.min(MAX_PER_MINUTE, Math.round(perMinute)));
  const key = createHash("sha256").update([host, port, user, pass, rate].join("|")).digest("hex");
  let p = pools().get(key);
  if (!p) {
    const t = nodemailer.createTransport({
      host, port, secure: port === 465, auth: { user, pass },
      // A mail server that does not answer must not hold a send job for minutes (nodemailer's default waits 2 minutes).
      connectionTimeout: 20_000, greetingTimeout: 15_000, socketTimeout: 60_000,
      // Few connections, reused: 1 per 60 emails a minute, at most 3. A fresh connection after 100 emails, as mail hosts expect.
      pool: true, maxConnections: Math.min(3, Math.ceil(rate / 60)), maxMessages: 100,
      // Backstop for the even spacing below: never more than this many emails in any minute.
      rateDelta: 60_000, rateLimit: rate,
    });
    p = { t, last: Date.now(), next: 0, gap: Math.floor(60_000 / rate) };
    pools().set(key, p); sweepIdle();
  }
  const pooled = p;
  return {
    from: own ? sender!.from_email || sender!.smtp_user : platformFrom(),
    wait: () => pace(pooled),
    send: async (m) => (await pooled.t.sendMail(m)).messageId,
    verify: () => pooled.t.verify(),
  };
}

const sign = (s: string) => hmac(appSecret(), s).slice(0, 20);
export const clickUrl = (track: string, url: string) => `${APP_URL()}/t/c/${track}?u=${Buffer.from(url).toString("base64url")}&s=${sign(track + url)}`;
export const validClick = (track: string, url: string, s: string | null) => secrets().some((k) => safeEqual(hmac(k, track + url).slice(0, 20), s)); // links in emails sent before a rotation keep working

export type MailDesign = { header?: "logo" | "band" | "name" | "none"; accent?: string; bg?: string; signature?: string; footer?: string; foot?: Foot };
const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
const abs = (u: string) => (u.startsWith("/") ? `${APP_URL()}${u}` : u);


/**
 * The frame around every institute email: header (logo, colour band or name), body, signature, contact line, custom footer,
 * and for marketing email the unsubscribe link and open pixel. Settings → Email design controls it.
 */
function shell(body: string, ws: Row | null, track: string, marketing: boolean) {
  body = brandLogo(body, pj<Row>(ws?.brand, {}));
  body = body.replace(/src="\/(?!\/)/g, `src="${APP_URL()}/`); // pictures on this site (live timer, tile icons, uploads) need the full address
  body = body.split("{{exam_link}}").join(`${APP_URL()}/u/${track}/exam`); // the student's own page to pick their exam; the link is then click-tracked like any other
  const brand = pj<Row>(ws?.brand, {}), d = (brand.mail ?? {}) as MailDesign;
  const accent = hex(d.accent ?? brand.color, "#4f46e5"), bg = hex(d.bg, "#f5f6fb");
  const name = escapeHtml(ws?.name ?? process.env.NEXT_PUBLIC_PRODUCT_NAME ?? "AdmitFlow");
  const tracked = marketing ? body.replace(/href="(https?:\/\/[^"]+)"/g, (_, u: string) => `href="${clickUrl(track, u.replace(/&amp;/g, "&"))}"`) : body;
  // The business icon always comes first, top left, then the name, so the student sees who it is from before anything else.
  const icon = brand.icon || brand.logo, initial = escapeHtml(String(ws?.name ?? name).trim().slice(0, 1).toUpperCase() || "A");
  const mark = icon ? `<img src="${abs(icon)}" alt="${name}" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:10px;border:0">` : `<div style="width:40px;height:40px;line-height:40px;border-radius:10px;background-color:${accent};color:#ffffff;font-weight:700;font-size:18px;text-align:center">${initial}</div>`;
  const header = d.header === "band" ? `<div style="background-color:${accent};color:#ffffff;padding:16px 28px;font-weight:700;font-size:18px;border-radius:14px 14px 0 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px">${mark}</td><td style="color:#ffffff;font-weight:700;font-size:18px">${name}</td></tr></table></div>`
    : `<div style="padding:22px 28px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle">${mark}</td>${d.header === "none" ? "" : `<td valign="middle" style="padding-left:12px;font-weight:700;font-size:17px;color:${accent}">${name}</td>`}</tr></table>${d.header === "logo" && brand.logo ? `<div style="margin-top:16px"><img src="${abs(brand.logo)}" alt="${name}" height="44" style="height:44px;max-width:220px"></div>` : ""}</div>`;
  const { inside, outside } = footerHtml(ws, brand, d, accent, name, marketing, track, APP_URL());
  // A designer email (lib/pastel.ts) is a whole card with its own logo, helplines and unsubscribe link: no second frame around it.
  if (body.includes("ep-design")) return `<div style="background-color:#F6F7FB">${tracked.replace(/href="#unsubscribe"/g, `href="${APP_URL()}/u/${track}"`)}${outside}${marketing ? `<img src="${APP_URL()}/t/o/${track}" width="1" height="1" alt="">` : ""}</div>`;
  const sign = d.signature && !body.includes("{{no_signature}}") ? `<div style="margin-top:22px">${d.signature}</div>` : "";
  return `<div style="background-color:${bg};padding:24px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e6e9f2;border-radius:14px;color:#111827;font-size:15px;line-height:1.6">
    ${header}<div style="padding:20px 28px 28px">${tracked.replace("{{no_signature}}", "")}${sign}
    ${inside}</div></div>${outside}</div>`;
}
/** Designer emails that use "Business logo" carry /brand-logo.png: the logo from Settings goes there, or the picture is left out. */
export function brandLogo(body: string, brand: Row) {
  if (!body.includes("/brand-logo.png")) return body;
  const logo = String(brand.logo || brand.icon || "");
  return logo ? body.split('src="/brand-logo.png"').join(`src="${logo.replace(/"/g, "")}"`) : body.replace(/<div[^>]*>\s*<img[^>]*src="\/brand-logo\.png"[^>]*>\s*<\/div>/g, "").replace(/<img[^>]*src="\/brand-logo\.png"[^>]*>/g, "");
}
/** What a student will see, for previews in the panel (no tracking). */
export const previewHtml = (body: string, ws: Row) => shell(body, ws, "preview", false);

export async function queueMessage(m: { wsId: number; leadId?: number | null; campaignId?: number | null; runId?: number | null; to: string; subject: string; html: string; dedupe?: string; stepId?: string }) {
  return tx(() => insertMessage(m));
}

async function insertMessage(m: { wsId: number; leadId?: number | null; campaignId?: number | null; runId?: number | null; to: string; subject: string; html: string; dedupe?: string; stepId?: string }) {
  try {
    const r = await run("INSERT INTO messages (workspace_id, lead_id, campaign_id, run_id, step_id, to_email, subject, html, track, dedupe) VALUES (?,?,?,?,?,?,?,?,?,?)", [
      m.wsId, m.leadId ?? null, m.campaignId ?? null, m.runId ?? null, m.stepId ?? null, m.to, m.subject.slice(0, 250), m.html, randomToken(16), m.dedupe ?? null,
    ]);
    const { enqueue } = await import("./jobs");
    await enqueue("message.send", { id: r.insertId }, { wsId: m.wsId, dedupe: `msg:${r.insertId}` });
    return r.insertId;
  } catch (e) {
    if (isDup(e)) return null; // already queued once: never send twice
    throw e;
  }
}

const skip = (id: number, why: string) => run("UPDATE messages SET status='skipped', error=? WHERE id=?", [why, id]);

/** Job handler. Everything that decides whether an email may go out is re-read here, at send time. */
/** Manual sending still obeys the daily quota and time window. */
export async function deliver(id: number, byHand = false) {
  const m = await one("SELECT * FROM messages WHERE id=?", [id]);
  if (!m || m.status !== "queued") return;
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [m.workspace_id]);
  if (!ws) return skip(id, "Workspace missing");
  await assertSendingOpen(Number(ws.id));
  if (accessFor(ws as never) === "blocked") return skip(id, "Sending is paused for this workspace");
  if (m.lead_id) {
    const lead = await one("SELECT email, consent, unsubscribed_at, bounced_at FROM leads WHERE id=? AND workspace_id=?", [m.lead_id, ws.id]);
    if (!lead) return skip(id, "Lead removed");
    if (String(lead.email).toLowerCase() !== String(m.to_email).toLowerCase()) return skip(id, "Contact address changed");
    if (!lead.consent) return skip(id, "No marketing consent");
    if (lead.unsubscribed_at) return skip(id, "Unsubscribed");
    if (lead.bounced_at) return skip(id, "Address bounced");
  }
  if (isPlaceholderEmail(m.to_email)) return skip(id, "No email address: this student has only a phone number");
  if (await one("SELECT 1 FROM suppressions WHERE workspace_id=? AND email=?", [ws.id, m.to_email])) return skip(id, "Suppressed address");
  if (m.run_id && (await one("SELECT 1 FROM workflow_runs WHERE id=? AND status='cancelled'", [m.run_id]))) return skip(id, "Automation run cancelled");
  if (m.run_id && (await one("SELECT 1 FROM workflow_runs r JOIN courses c ON c.id=r.course_id AND c.workspace_id=r.workspace_id WHERE r.id=? AND r.is_test=0 AND c.active=0", [m.run_id]))) return skip(id, "Course is switched off");
  // Never send unfinished work: a campaign put back to draft, or a real run of an automation that is still a draft.
  if (m.campaign_id && (await one("SELECT 1 FROM campaigns WHERE id=? AND status='draft'", [m.campaign_id]))) return skip(id, "Campaign is a draft");
  if (m.run_id && (await one("SELECT 1 FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id WHERE r.id=? AND r.is_test=0 AND w.status='draft'", [m.run_id]))) return skip(id, "Automation is a draft");
  // Every email is rebuilt from its campaign or automation step with today's data (course name, link, price) just before it goes.
  if (!(await (await import("./batch")).freshen([id])).length) return;
  const now = await one("SELECT subject, html, to_email, status FROM messages WHERE id=?", [id]);
  if (!now || now.status !== "queued") return;
  if (isPlaceholderEmail(now.to_email)) return skip(id, "No email address: this student has only a phone number");
  if (now.to_email !== m.to_email && (await one("SELECT 1 FROM suppressions WHERE workspace_id=? AND email=?", [ws.id, now.to_email]))) return skip(id, "Suppressed address");
  Object.assign(m, now);
  if (!String(m.subject ?? "").trim() || !/<img|[^\s<>]/.test(String(m.html ?? "").replace(/<[^>]*>/g, (t) => (/^<img/i.test(t) ? "<img" : "")))) return skip(id, "Empty email: no subject or text");
  if (!canSend(ws)) return skip(id, "Connect your own email in Integrations → Email sending to send emails");
  // The account-wide switch (Live sending page). Emails to students wait or are cancelled; tests and internal emails without a student still go.
  const halt = m.lead_id && !byHand ? activeHalt(readMailPrefs(ws.mailprefs).halt) : null;
  if (halt) return halt.mode === "pause"
    ? run("UPDATE messages SET status='paused', error=? WHERE id=? AND status='queued'", [(await import("./halt")).HALT_NOTE, id])
    : run("UPDATE messages SET status='skipped', error='Stopped by you' WHERE id=? AND status='queued'", [id]);
  // A business's own mail server must stay on the public internet (its name could be re-pointed after it was saved).
  const own = pj<Row>(ws.sender, {});
  if (own.smtp_host) {
    const bad = await (await import("./net-guard")).assertPublicMailHost(String(own.smtp_host)).then(() => null, (e: Error) => e.message);
    if (bad) return skip(id, bad);
  }
  const sender = own;
  const t = transportFor(sender, effectivePerMinute(readSendingPolicy(ws.mailprefs)));
  if (!t) {
    if (mailSimulated()) return run("UPDATE messages SET status='simulated',provider_id='simulated' WHERE id=? AND status='queued'", [id]);
    return skip(id, "Email sender is not configured");
  }
  const html = emailDocument(shell(m.html ?? "", ws, m.track, true));
  // Sending is paused after the provider refused our account, and spread out so bursts do not get the mailbox blocked.
  const lane = sender_lane(ws);
  const hold = await one("SELECT reset_at FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`mailblock:${lane}`]);
  if (hold && !byHand) return later(id, ws.id, new Date(+new Date(hold.reset_at) + Math.random() * 600_000));
  // The mail connection is checked (server reachable, login accepted) before emails go; a failure holds them, nothing is lost.
  const bad = await mailConnection(ws, byHand); // by hand: a fresh login check, which also lifts an old hold when it works
  if (bad) {
    await run("UPDATE messages SET error=? WHERE id=?", [`Waiting: mail connection check failed (${bad})`.slice(0, 480), id]);
    return later(id, ws.id, new Date(Date.now() + 600_000 + Math.random() * 300_000));
  }
  await t.wait(); // the mailbox's even pace; the sending rules below are checked after it, at the moment the email really goes
  if (!(await claimSendingSlot(id))) return;
  await takeSend(ws.id); // Reporting only; no subscription or monthly sending cap.

  let pid: string;
  try {
    pid = await t.send({
          from: `"${String(sender.from_name || ws.name).replace(/"/g, "")}" <${t.from}>`, to: m.to_email, replyTo: sender.reply_to || undefined, subject: m.subject, html,
          headers: { "List-Unsubscribe": `<${APP_URL()}/api/unsub/${m.track}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        });
  } catch (e) {
    const err = e as { responseCode?: number; message?: string };
    if (!err.responseCode && !accountProblem(String(err.message ?? ""), err.responseCode)) {
      await run("UPDATE messages SET status='failed',error=? WHERE id=?", [`${UNKNOWN_DELIVERY}. Check the Sent mailbox before choosing Check delivery.`,id]);
      return;
    }
    await run("UPDATE usage_counters SET sends = GREATEST(sends - 1, 0) WHERE workspace_id=? AND period=?", [ws.id, new Date().toISOString().slice(0, 7)]);
    const text = String(err.message ?? "");
    if (accountProblem(text, err.responseCode)) {
      await run("DELETE FROM rate_limits WHERE k=?", [`mailok:${lane}`]); // check the connection again before the next email
      // Our mail account was refused (blocked, over quota, wrong password): not the student's fault. Pause this sender and retry later.
      await run("INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)) ON DUPLICATE KEY UPDATE n = n + 1, reset_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)", [`mailblock:${lane}`]);
      await run("UPDATE messages SET status='queued', error=? WHERE id=?", [`Paused: ${text}`.slice(0, 480), id]);
      return later(id, ws.id, new Date(Date.now() + 1_800_000 + Math.random() * 600_000));
    }
    if (missingRecipient(text)) {
      // The receiving server refused the address: record a bounce and stop mailing it.
      await run("UPDATE messages SET status='bounced', error=? WHERE id=?", [String(err.message).slice(0, 480), id]);
      await run("INSERT IGNORE INTO suppressions (workspace_id, email, reason) VALUES (?,?, 'bounce')", [ws.id, m.to_email]);
      if (m.lead_id) await run("UPDATE leads SET bounced_at=UTC_TIMESTAMP() WHERE id=? AND workspace_id=? AND email=?", [m.lead_id, ws.id, m.to_email]);
      return;
    }
    await run("UPDATE messages SET status='queued', error=? WHERE id=?", [String(err.message).slice(0, 480), id]);
    throw e; // job queue retries with backoff, then marks the job failed
  }
  try {
    // Once the provider has the email, its text is not kept: every student's email is rebuilt from its campaign or automation step before sending,
    // so nothing needs the copy afterwards. The row (address, subject, status, opens, clicks, time) stays as the delivery record.
    await run("UPDATE messages SET status='sent', error=NULL, html=NULL, provider_id=?, sent_at=UTC_TIMESTAMP() WHERE id=?", [pid, id]);
  } catch (e) {
    await run("UPDATE messages SET status='failed', provider_id=?, error=? WHERE id=?", [pid, UNKNOWN_DELIVERY + ". SMTP accepted the message; check the Sent mailbox.", id]).catch(() => {});
    console.error("[mail] accepted message status write failed", id, e);
    return;
  }
  if (m.lead_id) await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?, 'email.sent', ?)", [ws.id, m.lead_id, m.subject]).catch((e) => console.error("[mail] delivery activity", id, e));

}
/**
 * Self-heal, run once a minute. Interrupted sends are held for review. Queued emails whose
 * workspace has no send job left at all get one too. An interrupted SMTP attempt needs operator review before another copy can be sent.
 */
export async function rescueSends() {
  const stale = "m.status='sending' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)";
  await run("UPDATE messages m SET m.status='failed',m.error=? WHERE " + stale, [UNKNOWN_DELIVERY + ". Worker stopped during sending; check the Sent mailbox."]);
  await run(`INSERT IGNORE INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT m.workspace_id, 'message.send', JSON_OBJECT('id', m.id), UTC_TIMESTAMP(), CONCAT('msg:', m.id, ':o', FLOOR(UNIX_TIMESTAMP() / 900))
    FROM messages m WHERE m.status='queued' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)
      AND ${emailWorkReady("m.workspace_id")}
      AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.workspace_id=m.workspace_id AND j.type='message.send' AND j.status IN ('pending','running')
        AND JSON_VALUE(j.payload, '$.id') = m.id) LIMIT 500`);
}
/** Workspaces with their own mailbox have their own lane; the rest share the platform mailbox. */
const sender_lane = (ws: Row) => (pj<Row>(ws.sender, {}).smtp_host ? `ws${ws.id}` : "platform");

/**
 * Logs in to this business's mailbox (or the platform one). Returns null when it works, otherwise why not.
 * A good result is trusted for 2 minutes per mailbox (logging in for every single email gets mailboxes blocked); `force` checks now.
 * A failure holds every email of that mailbox for 10 minutes. With no mail server set up (local or test runs) there is nothing to check.
 */
export async function mailConnection(ws: Row, force = false): Promise<string | null> {
  const conn = transportFor(pj<Row>(ws.sender, {}), effectivePerMinute(readSendingPolicy(ws.mailprefs)));
  if (!conn) return null;
  const lane = sender_lane(ws);
  if (!force && (await one("SELECT 1 FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`mailok:${lane}`]))) return null;
  const own = pj<Row>(ws.sender, {}).smtp_host;
  const bad = (own ? await (await import("./net-guard")).assertPublicMailHost(String(own)).then(() => null, (e: Error) => e.message) : null) ?? (await checkMailbox(conn.verify));
  if (bad) {
    await run("DELETE FROM rate_limits WHERE k=?", [`mailok:${lane}`]);
    await run("INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)) ON DUPLICATE KEY UPDATE n = n + 1, reset_at = GREATEST(reset_at, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))", [`mailblock:${lane}`]);
    return bad;
  }
  await run("INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)) ON DUPLICATE KEY UPDATE n = 1, reset_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)", [`mailok:${lane}`]);
  if (force) await run("DELETE FROM rate_limits WHERE k=?", [`mailblock:${lane}`]); // checked by hand and working: held emails may go at their next try
  return null;
}
/** True when the error is about our sending account, not about the recipient's address. */
export function accountProblem(msg: string, code?: number) {
  if (/user unknown|no such user|does not exist|mailbox (unavailable|not found|full)|recipient (address )?rejected|5\.1\.\d|5\.2\.2/i.test(msg)) return false;
  return /5\.7\.\d|sending is disabled|outbound|authenticat|not allowed to send|too many|rate limit|quota|blocked|spam|relay/i.test(msg) || code === 535 || code === 421 || code === 454;
}
/** Puts a message back in the queue for later without counting it as a failure. */
async function later(id: number, wsId: number, at: Date) {
  await run("UPDATE messages SET status='queued' WHERE id=? AND status IN ('queued','sending')", [id]);
  const { enqueue } = await import("./jobs");
  await enqueue("message.send", { id }, { wsId, runAt: at, dedupe: `msg:${id}:${+at}` });
}
export const failMessage = (id: number, error: string) => run("UPDATE messages SET status='failed', error=? WHERE id=? AND status IN ('queued','sending')", [error.slice(0, 480), id]);

/** Account emails (verification, recovery, invitations). Not marketing: no consent check, no quota, no tracking. */
export async function sendSystem(to: string, subject: string, body: string) {
  const track = randomToken(16);
  const r = await run("INSERT INTO messages (to_email, subject, html, track) VALUES (?,?,?,?)", [to, subject, body, track]);
  const t = transportFor(null);
  try {
    if (!t && !(process.env.MAIL_SIMULATE === "1" && process.env.NODE_ENV !== "production")) throw new Fail("Platform email is unavailable. Configure the system mailbox before sending account emails.");
    if (t) await t.wait();
    const pid = t ? await t.send({ from: `"${process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow"}" <${t.from}>`, to, subject, html: emailDocument(shell(body, null, track, false)) }) : "simulated";
    await run("UPDATE messages SET status=?, provider_id=?, sent_at=UTC_TIMESTAMP() WHERE id=?", [t ? "sent" : "simulated", pid, r.insertId]);
  } catch (e) {
    await run("UPDATE messages SET status='failed', error=? WHERE id=?", [String((e as Error).message).slice(0, 480), r.insertId]);
    throw new Fail("The system email could not be sent. Check the platform mailbox settings and try again.");
  }
}
export const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${href}" style="background:#4f46e5;color:#fff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(label)}</a></p>`;

/** Security alert after any password change or reset. A client's alert never mentions the owner panel. */
export async function passwordAlert(to: string, owner: boolean) {
  await sendSystem(to, "Your password was changed",
    `<p>Your password was changed on ${fmtDate(new Date(), "Asia/Kolkata", true)} (IST). If this wasn't you, reset it now.</p>${button(`${APP_URL()}${owner ? "/cmsone?forgot=1" : "/forgot"}`, "Reset password")}`,
  ).catch(() => {}); // the change itself succeeded; a mail hiccup must not undo it
}
