"use server";
import { wsCtx } from "@/lib/auth";
import { one, pj, q } from "@/lib/db";
import { batchFilter, STUCK, BATCH_WINDOW } from "@/lib/batch";
import { memo } from "@/lib/memo";
import { activeHalt, readMailPrefs, type Halt } from "@/lib/pure";
import { ARCHIVED, RECENT_FAILURE, RETRYABLE } from "@/lib/delivery-recovery";
import { publicSendingStatus, sendingStatus } from "@/lib/sending-engine";

export type Batch = { key: string; name: string; wid: number | null; kind: "campaign" | "auto" | "other"; total: number; sent: number; failed: number; retryable: number; skipped: number; stopped: number; pending: number; inflight: number; stuck: number; paused: number; perMin: number; etaMin: number | null; startedAt: string; lastAt: string; active: boolean };
export type Tab = "next" | "hold" | "sent" | "failed" | "skipped";
export type View = { key: string; tab: Tab; q: string; page: number };
export type Person = { id: number; email: string; name: string; status: string; error: string | null; at: string; stuck: boolean; retryable: boolean };
export type Feed = { view: View; total: number; per: number; rows: Person[] };
/** engine = minutes since the worker last ran; policy = daily quota and time-window state. */
/** One line of the live activity feed or the not-delivered list: the email, who it went to, and from which campaign or automation. */
export type Item = Person & { from: string };
/** halt = the account-wide switch while it is on; minutes = delivered and failed per minute for the last 60 minutes (oldest first). */
export type Progress = { batches: Batch[]; paused: string | null; reasons: { error: string; n: number }[]; policy: ReturnType<typeof publicSendingStatus>; engine: number | null; feed: Feed | null;
  halt: Halt | null; minutes: { ok: number[]; bad: number[]; at: string }; activity: Item[]; undelivered: { total: number; retry: number; archived: number; canCorrect: boolean; rows: Item[] } };

const PER = 20;
const TABS: Record<Tab, [string, string]> = {
  next: ["m.status IN ('queued','sending')", "(m.status='sending') DESC, m.id ASC"],
  hold: ["m.status='paused'", "m.id ASC"],
  sent: ["m.status='sent'", "m.sent_at DESC"],
  failed: ["m.status IN ('failed','bounced')", "m.id DESC"],
  skipped: ["m.status='skipped'", "m.id DESC"],
};
const WINDOW = BATCH_WINDOW;
const person = (r: Record<string, unknown>): Person => ({ id: Number(r.id), email: String(r.to_email), name: String(r.name ?? ""), status: String(r.status), error: r.error ? String(r.error) : null, at: new Date((r.sent_at ?? r.created_at) as string).toISOString(), stuck: Number(r.stuck) > 0, retryable: Number(r.retryable) > 0 });

/** Live numbers for emails being sent now and finished in the last hour. `view` = the batch, list tab, search and page that are on screen. Read-only; polled by the progress panel. */
export async function sendProgress(slug: string, view?: View): Promise<Progress | null> {
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return null;
  const id = ctx.ws.id;
  // Reuse the batch summary across simultaneous viewers for one second. Control actions and policy checks stay fresh.
  const [rows, status] = await Promise.all([memo(`live-batches|${id}`, 1000, () => q(
    `SELECT COALESCE(m.campaign_id,0) cid, (m.run_id IS NOT NULL) auto, IF(m.campaign_id IS NULL, r.workflow_id, NULL) wid, MAX(c.name) cname, MAX(w.name) wname, MIN(r.is_test) test, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(${RETRYABLE} AND m.reviewed_at IS NULL) retryable,
            SUM(m.status='skipped') skipped, SUM(m.status='skipped' AND m.error='Stopped by you') stopped, SUM(m.status IN ('queued','sending')) pending, SUM(m.status='sending') inflight, SUM(${STUCK}) stuck, SUM(m.status='paused') paused,
            SUM(m.status='sent' AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)) recent, MIN(m.created_at) started,
            MAX(GREATEST(m.created_at, COALESCE(m.sent_at, m.created_at))) last
     FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
     WHERE m.workspace_id=? AND ${WINDOW}
     GROUP BY COALESCE(m.campaign_id,0), (m.run_id IS NOT NULL), IF(m.campaign_id IS NULL, r.workflow_id, NULL)
     HAVING pending > 0 OR paused > 0 OR last > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) ORDER BY pending DESC, paused DESC, last DESC LIMIT 12`, [id])), sendingStatus(id)]);
  const policy = publicSendingStatus(status);
  const batches: Batch[] = rows.map((r) => {
    const pending = Number(r.pending), paused = Number(r.paused), perMin = Number(r.recent) / 5;
    const kind = r.cid ? "campaign" : r.auto ? "auto" : "other";
    // Each automation is its own batch, named after it (test runs marked), so you can see which one is sending.
    const name = r.cname ?? (r.wid ? `${Number(r.test) ? "Test run: " : ""}${r.wname ?? "Removed automation"}` : kind === "auto" ? "Automatic emails" : "Single emails");
    return { key: r.wid ? `w${r.wid}` : `${r.cid}-${r.auto ? 1 : 0}`, name: String(name), wid: r.wid ? Number(r.wid) : null, kind, total: Number(r.total), sent: Number(r.sent), failed: Number(r.failed), retryable: Number(r.retryable), skipped: Number(r.skipped), stopped: Number(r.stopped), pending, inflight: Number(r.inflight), stuck: Number(r.stuck), paused, perMin, etaMin: pending && perMin > 0 && policy.allowed ? Math.ceil(pending / perMin) : null, startedAt: new Date(r.started).toISOString(), lastAt: new Date(r.last).toISOString(), active: pending > 0 || paused > 0 };
  });
  const lane = pj<{ smtp_host?: string }>(ctx.ws.sender, {}).smtp_host ? `ws${id}` : "platform";
  const now = new Date();
  const [hold, beat, reasonRows] = await Promise.all([
    one("SELECT reset_at FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`mailblock:${lane}`]),
    one("SELECT reset_at FROM rate_limits WHERE k='periodic'"), // the send worker stamps this once a minute (+55 s)
    q(`SELECT m.error, COUNT(*) n FROM messages m WHERE m.workspace_id=? AND ${RECENT_FAILURE} AND m.error IS NOT NULL GROUP BY m.error ORDER BY n DESC LIMIT 3`, [id]),
  ]);
  const engine = beat ? Math.max(0, Math.floor((+now - (+new Date(beat.reset_at) - 55_000)) / 60_000)) : null;

  // The list on screen: one batch, one tab, optional search, one page.
  let feed: Feed | null = null;
  if (view && /^(all|\d+-[01]|w\d+)$/.test(view.key) && view.tab in TABS) {
    const v: View = { key: view.key, tab: view.tab, q: String(view.q ?? "").trim().slice(0, 80), page: Math.max(1, Math.min(500, Math.floor(Number(view.page)) || 1)) };
    const f = batchFilter(v.key), [cond, order] = TABS[v.tab];
    const find = v.q ? " AND (m.to_email LIKE ? OR l.name LIKE ?)" : "", like = v.q ? [`%${v.q}%`, `%${v.q}%`] : [];
    const W = `m.workspace_id=? AND ${WINDOW}${f.sql} AND ${cond}${find}`, P = [id, ...f.params, ...like];
    const [count, list] = await Promise.all([
      one(`SELECT COUNT(*) t FROM messages m LEFT JOIN leads l ON l.id=m.lead_id WHERE ${W}`, P),
      q(`SELECT m.id, m.to_email, m.status, m.error, m.sent_at, m.created_at, (${STUCK}) stuck, (${RETRYABLE}) retryable, l.name FROM messages m LEFT JOIN leads l ON l.id=m.lead_id WHERE ${W} ORDER BY ${order} LIMIT ? OFFSET ?`, [...P, PER, (v.page - 1) * PER]),
    ]);
    feed = { view: v, total: Number(count?.t ?? 0), per: PER, rows: list.map(person) };
  }
  // Slower-moving parts, shared by every open tab of this business for a second.
  const [mins, activity, und, undRows] = await memo(`live|${id}`, 1000, () => Promise.all([
    q(`SELECT TIMESTAMPDIFF(MINUTE, IF(m.status='sent', m.sent_at, m.updated_at), UTC_TIMESTAMP()) k, SUM(m.status='sent') ok, SUM(m.status IN ('failed','bounced')) bad FROM messages m
       WHERE m.workspace_id=? AND ((m.status='sent' AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 MINUTE)) OR (m.status IN ('failed','bounced') AND m.updated_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 MINUTE))) GROUP BY k`, [id]),
    q(`SELECT m.id, m.to_email, m.status, m.error, IF(m.status='sent', m.sent_at, m.updated_at) at, (${STUCK}) stuck, l.name, c.name camp, w.name flow FROM messages m LEFT JOIN leads l ON l.id=m.lead_id
       LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE m.workspace_id=? AND ((m.status='sent' AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR)) OR (m.status IN ('failed','bounced','sending') AND m.updated_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR)))
       ORDER BY at DESC LIMIT 15`, [id]),
    one(`SELECT COUNT(*) n, SUM(${RETRYABLE}) retry FROM messages m WHERE m.workspace_id=? AND ${RECENT_FAILURE}`, [id]),
    q(`SELECT m.id, m.to_email, m.status, m.error, m.updated_at at, 0 stuck, (${RETRYABLE}) retryable, l.name, c.name camp, w.name flow FROM messages m LEFT JOIN leads l ON l.id=m.lead_id
       LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE m.workspace_id=? AND ${RECENT_FAILURE} ORDER BY m.updated_at DESC LIMIT 25`, [id]),
  ]));
  const archived = await memo(`livearch|${id}`, 60_000, () => one(`SELECT COUNT(*) n FROM messages m WHERE m.workspace_id=? AND ${ARCHIVED}`, [id]));
  const ok = Array<number>(60).fill(0), bad = Array<number>(60).fill(0);
  for (const r of mins) { const k = Number(r.k); if (k >= 0 && k < 60) { ok[59 - k] += Number(r.ok); bad[59 - k] += Number(r.bad); } }
  const item = (r: Record<string, unknown>): Item => ({ ...person({ ...r, sent_at: r.at }), from: String(r.camp ?? r.flow ?? "Single email") });
  return { halt: activeHalt(readMailPrefs(ctx.ws.mailprefs).halt), minutes: { ok, bad, at: now.toISOString() }, activity: activity.map(item), undelivered: { total: Number(und?.n ?? 0), retry: Number(und?.retry ?? 0), archived: Number(archived?.n ?? 0), canCorrect: ctx.can("leads.edit") && ctx.can("campaigns.send"), rows: undRows.map(item) },
    batches, paused: hold ? new Date(hold.reset_at).toISOString() : null, reasons: reasonRows.map((r) => ({ error: String(r.error), n: Number(r.n) })), policy, engine, feed };
}

/** One email as the student got it, for "View" in the Email log. Read on demand from the stored message: nothing new is saved.
 *  No open pixel and no click tracking, so looking at it never counts as an open. */
export async function viewMessage(slug: string, id: number): Promise<{ subject: string; to: string; html: string | null } | null> {
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return null;
  const m = await one("SELECT subject, to_email, html FROM messages WHERE id=? AND workspace_id=?", [Number(id), ctx.ws.id]);
  if (!m) return null;
  const { emailDocument, previewHtml } = await import("@/lib/mail");
  return { subject: String(m.subject ?? ""), to: String(m.to_email ?? ""), html: m.html ? emailDocument(previewHtml(String(m.html), ctx.ws)) : null };
}
