import { audit, wsCtx } from "@/lib/auth";
import { actionNames, audienceQuery, audienceRule } from "@/lib/audience";
import { toCsv } from "@/lib/csv";
import { q } from "@/lib/db";
import { readScope } from "@/lib/scope";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.view") || !ctx.can("leads.export")) return new Response("Export permission required.", { status: 403 });
  const rule = audienceRule(Object.fromEntries(new URL(req.url).searchParams), await readScope(), ctx.ws.timezone);
  if (!rule) return new Response("Invalid audience filters.", { status: 400 });
  const query = audienceQuery(ctx.ws.id, rule);
  const rows = await q(query.list + " LIMIT 50000", query.params);
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: ctx.support ? "support.lead.export" : "lead.exported",
    reason: ctx.support?.reason, meta: { list: "audience", rows: rows.length, rule } });
  const csv = toCsv([["name", "email", "phone", "course", "activity", "times", "last_seen_utc", "paid", "offer_claimed", "answered_call"],
    ...rows.map((r) => [r.name, r.email, r.phone, r.course, actionNames(r.actions), r.hits, new Date(r.last_seen).toISOString(), r.paid ? "yes" : "no", r.claimed ? "yes" : "no", r.answered ? "yes" : "no"])]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audience-${ctx.ws.slug}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
