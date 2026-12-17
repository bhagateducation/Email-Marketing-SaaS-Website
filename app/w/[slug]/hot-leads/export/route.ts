import { audit, wsCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { HOT_MIN, heatWord } from "@/lib/intent";
import { weightsOf } from "@/lib/intent-db";
import { filterHot, hotParams } from "@/lib/hot-leads";
import { toCsv } from "@/lib/csv";
import { HOT_MAX, loadHot } from "../data";

// Hot Leads as CSV with the page's filters. Needs leads.export, is limited to this workspace and is always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.export")) return new Response("You do not have permission to export leads.", { status: 403 });
  const f = hotParams(Object.fromEntries(new URL(req.url).searchParams));
  const now = new Date(), tz: string = ctx.ws.timezone;
  const [all, courses] = await Promise.all([loadHot(ctx.ws.id, tz, weightsOf(ctx.ws), now, Math.min(f.min, HOT_MIN), f.course), q("SELECT id, name FROM courses WHERE workspace_id=?", [ctx.ws.id])]);
  const rows = filterHot(all, f, now, tz), name = new Map(courses.map((c) => [Number(c.id), String(c.name)]));
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: ctx.support ? "support.hot_leads.export" : "hot_leads.exported", reason: ctx.support?.reason, meta: { rows: rows.length, filter: f } });
  const iso = (d: Date | null) => (d ? d.toISOString() : "");
  const csv = toCsv([["name", "email", "phone", "score", "heat", "top_course", "videos", "demos", "tests", "cancelled_payments", "contact_forms", "last_active", "paid", "call_status"],
    ...rows.map((r) => { const top = f.course ?? r.topCourseId; return [r.name, r.email, r.phone ?? "", String(r.score), heatWord(r.score), top ? name.get(top) ?? "" : "", ...(["video", "demo", "test", "cancelled", "contact"] as const).map((k) => String(r.counts[k] ?? 0)), iso(r.lastAt), r.paidCourseIds.length ? "yes" : "no", r.callLabel]; })]);
  // The list is limited to the hottest HOT_MAX students; say so in the file when it was reached.
  const body = all.length >= HOT_MAX ? `${csv}\r\n"Showing the hottest ${HOT_MAX} students"\r\n` : csv;
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="hot-leads-${ctx.ws.slug}-${now.toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
