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
