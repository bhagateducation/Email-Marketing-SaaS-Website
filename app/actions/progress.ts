"use server";
import { wsCtx } from "@/lib/auth";
import { one, pj, q } from "@/lib/db";

export type Batch = { key: string; name: string; kind: "campaign" | "auto" | "other"; total: number; sent: number; failed: number; skipped: number; pending: number; perMin: number; etaMin: number | null; startedAt: string; active: boolean };
export type Progress = { batches: Batch[]; paused: string | null; reasons: { error: string; n: number }[]; perHour: number };

/** Live numbers for emails being sent now and finished in the last hour. Read-only; polled by the progress panel. */
export async function sendProgress(slug: string): Promise<Progress | null> {
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return null;
  const id = ctx.ws.id;
  const rows = await q(
    `SELECT COALESCE(m.campaign_id,0) cid, (m.run_id IS NOT NULL) auto, MAX(c.name) cname, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.status='skipped') skipped,
            SUM(m.status IN ('queued','sending')) pending, SUM(m.status='sent' AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)) recent, MIN(m.created_at) started,
            MAX(GREATEST(m.created_at, COALESCE(m.sent_at, m.created_at))) last
     FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id
     WHERE m.workspace_id=? AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)
     GROUP BY COALESCE(m.campaign_id,0), (m.run_id IS NOT NULL)
     HAVING pending > 0 OR last > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) ORDER BY pending DESC, last DESC LIMIT 8`, [id]);
  const perHour = Math.max(1, Number(process.env.MAIL_PER_HOUR) || 150);
  const batches: Batch[] = rows.map((r) => {
    const pending = Number(r.pending), perMin = Number(r.recent) / 5, rate = perMin || perHour / 60;
    const kind = r.cid ? "campaign" : r.auto ? "auto" : "other";
    return { key: `${r.cid}-${r.auto}`, name: String(r.cname ?? (kind === "auto" ? "Automatic emails" : "Single emails")), kind, total: Number(r.total), sent: Number(r.sent), failed: Number(r.failed), skipped: Number(r.skipped), pending, perMin, etaMin: pending ? Math.ceil(pending / rate) : null, startedAt: new Date(r.started).toISOString(), active: pending > 0 };
  });
  const lane = pj<{ smtp_host?: string }>(ctx.ws.sender, {}).smtp_host ? `ws${id}` : "platform";
  const hold = await one("SELECT reset_at FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`mailblock:${lane}`]);
  const reasons = (await q("SELECT error, COUNT(*) n FROM messages WHERE workspace_id=? AND status IN ('failed','bounced') AND error IS NOT NULL AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) GROUP BY error ORDER BY n DESC LIMIT 3", [id])).map((r) => ({ error: String(r.error), n: Number(r.n) }));
  return { batches, paused: hold ? new Date(hold.reset_at).toISOString() : null, reasons, perHour };
}
