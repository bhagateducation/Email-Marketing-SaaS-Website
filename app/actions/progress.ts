"use server";
import { wsCtx } from "@/lib/auth";
import { one, pj, q } from "@/lib/db";
import { batchFilter } from "@/lib/batch";

export type Batch = { key: string; name: string; kind: "campaign" | "auto" | "other"; total: number; sent: number; failed: number; retryable: number; skipped: number; stopped: number; pending: number; paused: number; perMin: number; etaMin: number | null; startedAt: string; lastAt: string; active: boolean };
export type Person = { id: number; email: string; name: string; status: string; error: string | null; at: string };
export type Feed = { key: string; next: Person[]; sent: Person[]; failed: Person[] };
export type Progress = { batches: Batch[]; paused: string | null; reasons: { error: string; n: number }[]; perHour: number; feed: Feed | null };

const person = (r: Record<string, unknown>): Person => ({ id: Number(r.id), email: String(r.to_email), name: String(r.name ?? ""), status: String(r.status), error: r.error ? String(r.error) : null, at: new Date((r.sent_at ?? r.created_at) as string).toISOString() });

/** Live numbers for emails being sent now and finished in the last hour. `open` = the batch whose recipients are on screen. Read-only; polled by the progress panel. */
export async function sendProgress(slug: string, open?: string): Promise<Progress | null> {
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return null;
  const id = ctx.ws.id;
  const rows = await q(
    `SELECT COALESCE(m.campaign_id,0) cid, (m.run_id IS NOT NULL) auto, MAX(c.name) cname, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.status='failed') retryable,
            SUM(m.status='skipped') skipped, SUM(m.status='skipped' AND m.error='Stopped by you') stopped, SUM(m.status IN ('queued','sending')) pending, SUM(m.status='paused') paused,
            SUM(m.status='sent' AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)) recent, MIN(m.created_at) started,
            MAX(GREATEST(m.created_at, COALESCE(m.sent_at, m.created_at))) last
     FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id
     WHERE m.workspace_id=? AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)
     GROUP BY COALESCE(m.campaign_id,0), (m.run_id IS NOT NULL)
     HAVING pending > 0 OR paused > 0 OR last > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) ORDER BY pending DESC, paused DESC, last DESC LIMIT 8`, [id]);
  const perHour = Math.max(1, Number(process.env.MAIL_PER_HOUR) || 150);
  const batches: Batch[] = rows.map((r) => {
    const pending = Number(r.pending), paused = Number(r.paused), perMin = Number(r.recent) / 5, rate = perMin || perHour / 60;
    const kind = r.cid ? "campaign" : r.auto ? "auto" : "other";
    return { key: `${r.cid}-${r.auto ? 1 : 0}`, name: String(r.cname ?? (kind === "auto" ? "Automatic emails" : "Single emails")), kind, total: Number(r.total), sent: Number(r.sent), failed: Number(r.failed), retryable: Number(r.retryable), skipped: Number(r.skipped), stopped: Number(r.stopped), pending, paused, perMin, etaMin: pending ? Math.ceil(pending / rate) : null, startedAt: new Date(r.started).toISOString(), lastAt: new Date(r.last).toISOString(), active: pending > 0 || paused > 0 };
  });
  const lane = pj<{ smtp_host?: string }>(ctx.ws.sender, {}).smtp_host ? `ws${id}` : "platform";
  const hold = await one("SELECT reset_at FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`mailblock:${lane}`]);
  const reasons = (await q("SELECT error, COUNT(*) n FROM messages WHERE workspace_id=? AND status IN ('failed','bounced') AND error IS NOT NULL AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) GROUP BY error ORDER BY n DESC LIMIT 3", [id])).map((r) => ({ error: String(r.error), n: Number(r.n) }));

  // Who is going out: the next ones in line, the latest delivered, the latest failed.
  let feed: Feed | null = null;
  if (open && /^(all|\d+-[01])$/.test(open)) {
    const f = batchFilter(open), W = `m.workspace_id=? AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)${f.sql}`, P = [id, ...f.params];
    const cols = "m.id, m.to_email, m.status, m.error, m.sent_at, m.created_at, l.name";
    const list = (cond: string, order: string) => q(`SELECT ${cols} FROM messages m LEFT JOIN leads l ON l.id=m.lead_id WHERE ${W} AND ${cond} ORDER BY ${order} LIMIT 12`, P).then((r) => r.map(person));
    const [next, sent, failed] = await Promise.all([list("m.status IN ('queued','sending','paused')", "(m.status='sending') DESC, m.id ASC"), list("m.status='sent'", "m.sent_at DESC"), list("m.status IN ('failed','bounced')", "m.id DESC")]);
    feed = { key: open, next, sent, failed };
  }
  return { batches, paused: hold ? new Date(hold.reset_at).toISOString() : null, reasons, perHour, feed };
}
