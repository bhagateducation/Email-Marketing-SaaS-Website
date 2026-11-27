import { q, run } from "./db";

/** A "batch" in the live sending view is one campaign, all automatic emails, or all single emails. Key = `${campaignId}-${0|1 automatic}`, or "all". */
export function batchFilter(key: string): { sql: string; params: number[]; cid: number } {
  const m = /^(\d+)-([01])$/.exec(key);
  if (!m) return { sql: "", params: [], cid: 0 };
  const cid = Number(m[1]), auto = m[2] === "1";
  const run = auto ? "m.run_id IS NOT NULL" : "m.run_id IS NULL";
  return cid ? { sql: ` AND m.campaign_id=? AND ${run}`, params: [cid], cid } : { sql: ` AND m.campaign_id IS NULL AND ${run}`, params: [], cid: 0 };
}

/** Left "sending" for over 10 minutes: the worker that claimed it is gone. */
export const STUCK = "m.status='sending' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)";

/** Puts emails back in the send queue and schedules one send job each. Returns how many were put back. */
export async function requeue(where: string, params: unknown[]) {
  const ids = (await q(`SELECT m.id FROM messages m WHERE ${where} LIMIT 20000`, params)).map((r) => Number(r.id));
  const stamp = Date.now();
  for (let i = 0; i < ids.length; i += 1000) {
    const part = ids.slice(i, i + 1000);
    await run("UPDATE messages SET status='queued', error=NULL WHERE id IN (?)", [part]);
    await run("INSERT IGNORE INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT workspace_id, 'message.send', JSON_OBJECT('id', id), UTC_TIMESTAMP(), CONCAT('msg:', id, ':r', ?) FROM messages WHERE id IN (?)", [stamp, part]);
  }
  return ids.length;
}
