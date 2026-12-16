import { audit, wsCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { SCORE_SQL } from "@/lib/domain";
import { OUTCOMES, type Outcome } from "@/lib/calls";
import { activityOf, didText, HOT_FROM, hotWhere } from "@/lib/hot-leads";
import { readScope } from "@/lib/scope";
import { spanOf } from "@/lib/range";
import { toCsv } from "@/lib/csv";

// Same list as the page, as CSV. Needs leads.export and is always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.export")) return new Response("You do not have permission to export leads.", { status: 403 });
  const f = Object.fromEntries(new URL(req.url).searchParams), id = ctx.ws.id;
  const { where, params: p, order } = hotWhere(id, f, (await readScope()) || "", spanOf({ range: "today" }, ctx.ws.timezone)!.from);
  const rows = await q(`SELECT l.id, l.name, l.email, l.phone, ${SCORE_SQL} score, h.top_course, h.seen_at, cs.outcome, cs.last_at FROM ${HOT_FROM} LEFT JOIN call_state cs ON cs.workspace_id=l.workspace_id AND cs.lead_id=l.id WHERE ${where} ORDER BY ${order} LIMIT 10000`, p);
  const did = new Map<number, string>();
  for (let i = 0; i < rows.length; i += 1000) for (const [k, a] of await activityOf(id, rows.slice(i, i + 1000).map((r) => Number(r.id)))) did.set(k, didText(a));
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: id, action: ctx.support ? "support.lead.export" : "lead.exported", reason: ctx.support?.reason, meta: { rows: rows.length, list: "hot-leads", filter: f } });
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : "");
  const csv = toCsv([["name", "email", "phone", "score", "top_course", "what_they_did", "last_active", "last_call", "last_call_at"],
    ...rows.map((r) => [r.name, r.email, r.phone, r.score, r.top_course, did.get(Number(r.id)), iso(r.seen_at), OUTCOMES[r.outcome as Outcome]?.label, iso(r.last_at)])]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="hot-leads-${ctx.ws.slug}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
