import { audit, wsCtx } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { readScope } from "@/lib/scope";
import { SALES_EXPORT_LIMIT, matchLabel, saleSource, salesFilters, salesRows } from "@/lib/sales-report";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("reports.view") || !ctx.can("leads.view") || !ctx.can("leads.export")) return new Response("You do not have permission to export sales.", { status: 403 });
  const filters = salesFilters(Object.fromEntries(new URL(req.url).searchParams), ctx.ws.timezone);
  const scope = await readScope();
  const rows = await salesRows(ctx.ws.id, scope, filters, true, true);
  if (rows.length > SALES_EXPORT_LIMIT) return new Response("More than 10,000 orders. Select a shorter period to export all matching rows.", { status: 422 });
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id,
    action: ctx.support ? "support.sales.export" : "sales.exported", reason: ctx.support?.reason,
    meta: { orders: rows.length, ...filters.keep, from: filters.span?.from, to: filters.span?.to, scope } });
  const csv = toCsv([
    ["purchased_utc", "student", "email", "product", "amount_inr", "source", "source_name", "clicked_utc", "workflow_course", "course_match"],
    ...rows.map((r) => [r.purchased.toISOString(), r.student, r.email, r.product, r.amount, r.channel, saleSource(r), r.clicked.toISOString(), r.context_name, matchLabel[r.relation]]),
  ]);
  return new Response(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="email-sales-${ctx.ws.slug}.csv"`,
  } });
}
