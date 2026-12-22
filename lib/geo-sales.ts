import { q } from "./db";
import { stateId, stateName } from "./india.ts";

export type GeoRow = { id: string; name: string; sales: number; revenue: number; signups: number };

/**
 * Where students are from and where sales come from, by state, for one period. The state of a student is the `state:` tag the
 * Appx webhook leaves on them, so this is two indexed aggregates and never reads an event body.
 */
export async function salesByState(wsId: number, from: Date, to: Date): Promise<GeoRow[]> {
  const st = "SUBSTRING_INDEX(SUBSTRING(l.tags, LOCATE('state:', l.tags) + 6), ',', 1)";
  const [paid, joined] = await Promise.all([
    q(`SELECT ${st} s, COUNT(*) n, COALESCE(SUM(e.amount),0) rev FROM enrollments e JOIN leads l ON l.id=e.lead_id AND l.workspace_id=e.workspace_id
       WHERE e.workspace_id=? AND e.created_at >= ? AND e.created_at < ? AND e.amount > 0 AND l.tags LIKE '%state:%' GROUP BY s`, [wsId, from, to]),
    q(`SELECT ${st} s, COUNT(*) n FROM leads l WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? AND l.tags LIKE '%state:%' GROUP BY s`, [wsId, from, to]),
  ]);
  const out = new Map<string, GeoRow>();
  const row = (id: string) => out.get(id) ?? (out.set(id, { id, name: stateName(id), sales: 0, revenue: 0, signups: 0 }), out.get(id)!);
  for (const r of paid) { const id = stateId(String(r.s)); if (id) { const o = row(id); o.sales += Number(r.n); o.revenue += Number(r.rev); } }
  for (const r of joined) { const id = stateId(String(r.s)); if (id) row(id).signups += Number(r.n); }
  return [...out.values()].sort((a, b) => b.revenue - a.revenue || b.sales - a.sales || b.signups - a.signups);
}
