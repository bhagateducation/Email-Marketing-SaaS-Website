import { q } from "./db";
import { memo, memoTime } from "./memo";

/** For a message `m`: the student clicked it and paid (not refunded) within 7 days after that click. Receiving an email without clicking it earns nothing. */
export const BOUGHT_AFTER_CLICK = "(m.clicked_at IS NOT NULL AND EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=m.workspace_id AND e.lead_id=m.lead_id AND e.status='active' AND e.amount > 0 AND e.created_at >= m.clicked_at AND e.created_at < DATE_ADD(m.clicked_at, INTERVAL 7 DAY)))";

export type ClickSales = { purchases: number; people: number; revenue: number; steps: { attempt: number; purchases: number; revenue: number }[] };

/**
 * Sales after an email click, each purchase counted once and credited to the last email clicked before it.
 * `attempt` is which email that was for the student: 1 = the first one delivered since their previous purchase (or ever), 2 = the second... 4 = fourth or later.
 * `from`/`to` limit the purchase time; `mail` limits the credited emails (SQL on `m`, starting with AND).
 */
export async function clickSales(wsId: number, o: { from?: Date; to?: Date; mail?: string; mailParams?: unknown[] } = {}): Promise<ClickSales> {
  const span = o.from && o.to ? [o.from, o.to] : [], mail = o.mail ?? "", mp = o.mailParams ?? [];
  // Starts from the clicks, which are few, not from every purchase. rn=1 is the last click before the purchase.
  const rows = await memo(`cs|${wsId}|${mail}|${[...span, ...mp].map(memoTime).join("|")}`, 60_000, () => q(
    `SELECT y.lead_id, LEAST(y.attempt, 4) attempt, COUNT(*) purchases, SUM(y.amount) revenue FROM (
       SELECT x.lead_id, x.amount, (SELECT COUNT(*) FROM messages s WHERE s.workspace_id=x.workspace_id AND s.lead_id=x.lead_id AND s.status='sent' AND (s.id=x.id OR (s.sent_at < x.sent_at
           AND s.sent_at > COALESCE((SELECT MAX(p.created_at) FROM enrollments p WHERE p.workspace_id=x.workspace_id AND p.lead_id=x.lead_id AND p.status='active' AND p.amount > 0 AND p.created_at < x.sent_at), '1970-01-01')))) attempt
       FROM (SELECT m.id, m.workspace_id, m.lead_id, m.sent_at, e.amount, ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY m.clicked_at DESC, m.id DESC) rn
         FROM messages m JOIN enrollments e ON e.workspace_id=m.workspace_id AND e.lead_id=m.lead_id AND e.status='active' AND e.amount > 0 AND e.created_at >= m.clicked_at AND e.created_at < DATE_ADD(m.clicked_at, INTERVAL 7 DAY)
         WHERE m.workspace_id=? AND m.status='sent' AND m.clicked_at IS NOT NULL ${span.length ? "AND m.clicked_at > DATE_SUB(?, INTERVAL 7 DAY) AND e.created_at >= ? AND e.created_at < ?" : ""} ${mail}) x
       WHERE x.rn=1) y
     GROUP BY y.lead_id, LEAST(y.attempt, 4)`, [wsId, ...(span.length ? [span[0], ...span] : []), ...mp]));
  const steps = [1, 2, 3, 4].map((attempt) => {
    const r = rows.filter((x) => Number(x.attempt) === attempt);
    return { attempt, purchases: r.reduce((a, x) => a + Number(x.purchases), 0), revenue: r.reduce((a, x) => a + Number(x.revenue), 0) };
  });
  return { people: new Set(rows.map((r) => r.lead_id)).size, purchases: steps.reduce((a, s) => a + s.purchases, 0), revenue: steps.reduce((a, s) => a + s.revenue, 0), steps };
}
