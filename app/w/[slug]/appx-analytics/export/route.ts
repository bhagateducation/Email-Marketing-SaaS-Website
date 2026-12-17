import { audit, wsCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { APPX_EVENTS, normalize, parseBody, type AppxEvent } from "@/lib/appx-map";
import { appxRange } from "@/lib/appx-range";

// Every Appx webhook in the chosen range as a spreadsheet. Contains student contact details, so it needs leads.export and is audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.export")) return new Response("You do not have permission to export student data.", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const range = appxRange(sp, ctx.ws.timezone);
  const rows = await q("SELECT event, status, note, created_at, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND created_at >= ? AND created_at < ? ORDER BY id LIMIT 100000", [ctx.ws.id, range.from, range.to]);
  const out = rows.map((r) => ({ r, d: normalize(parseBody(r.payload || ""), r.event) })).filter(({ d }) => !sp.course || d.course === sp.course);
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: ctx.support ? "support.appx.export" : "appx.exported", reason: ctx.support?.reason, meta: { rows: out.length } });
  const csv = toCsv([
    ["received_at", "event", "result", "note", "name", "email", "phone", "state", "district", "course", "amount", "payment_mode", "coupon", "transaction_id", "test", "marks", "total_marks", "status", "purchase_link"],
    ...out.map(({ r, d }) => [new Date(r.created_at).toISOString(), APPX_EVENTS[r.event as AppxEvent]?.label ?? r.event, r.status, r.note, d.name, d.email, d.phone, d.state, d.district, d.course, d.amount || "", d.mode, d.coupon, d.txn, d.test, d.marks, d.total, d.status, d.link]),
  ]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="appx-events-${ctx.ws.slug}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
