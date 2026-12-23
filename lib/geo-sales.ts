import { q } from "./db";
import { stateId, stateName } from "./india.ts";

/** One thing that just happened in a state. No name, email or phone: only what, where, how much and when. */
export type GeoEvent = { key: string; id: string; name: string; sale: boolean; amount: number; at: string };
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

/**
 * The newest sales and signups that carry a state, newest first, whatever period the page shows: this is the live feed on the map.
 * Reads only the newest rows from the two (workspace_id, created_at) indexes, so it costs the same however big the lists are.
 */
export async function latestByState(wsId: number, limit = 8): Promise<GeoEvent[]> {
  const st = "SUBSTRING_INDEX(SUBSTRING(l.tags, LOCATE('state:', l.tags) + 6), ',', 1)", has = "l.tags LIKE '%state:%'";
  const [paid, joined] = await Promise.all([
    q(`SELECT e.id, e.amount, e.created_at at, ${st} s FROM (SELECT id, lead_id, amount, created_at FROM enrollments WHERE workspace_id=? AND amount > 0 ORDER BY created_at DESC LIMIT 60) e
       JOIN leads l ON l.id=e.lead_id AND l.workspace_id=? WHERE ${has} ORDER BY e.created_at DESC LIMIT ?`, [wsId, wsId, limit]),
    q(`SELECT l.id, l.created_at at, ${st} s FROM (SELECT id, tags, created_at FROM leads WHERE workspace_id=? ORDER BY created_at DESC LIMIT 60) l WHERE ${has} ORDER BY l.created_at DESC LIMIT ?`, [wsId, limit]),
  ]);
  const event = (sale: boolean) => (r: Record<string, unknown>): GeoEvent[] => {
    const id = stateId(String(r.s));
    return id ? [{ key: (sale ? "s" : "j") + r.id, id, name: stateName(id), sale, amount: Number(r.amount ?? 0), at: new Date(r.at as string).toISOString() }] : [];
  };
  return [...paid.flatMap(event(true)), ...joined.flatMap(event(false))].sort((a, b) => b.at.localeCompare(a.at) || Number(b.sale) - Number(a.sale)).slice(0, limit);
}
