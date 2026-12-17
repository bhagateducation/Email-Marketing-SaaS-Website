import { audit, wsCtx } from "@/lib/auth";
import { q, pj } from "@/lib/db";
import { leadWhere, type LeadFilter } from "@/lib/domain";
import { readScope } from "@/lib/scope";
import { toCsv } from "@/lib/csv";
import { isPlaceholderEmail } from "@/lib/appx-map";
import { listDefault, spanOf } from "@/lib/range";

// Permissioned export: requires leads.export, is workspace-scoped by leadWhere, and is always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.export")) return new Response("You do not have permission to export leads.", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const seg = sp.segment ? await q("SELECT filter FROM segments WHERE id=? AND workspace_id=?", [Number(sp.segment), ctx.ws.id]) : [];
  const span = spanOf(sp, ctx.ws.timezone, listDefault(sp));
  const f: LeadFilter = { ...(seg[0] ? pj<LeadFilter>(seg[0].filter, {}) : sp), created_from: span?.from.toISOString(), created_to: span?.to.toISOString() };
  if (!seg[0]) f.kind = (await readScope()) || undefined; // exports what the list shows
  const { where, params: p } = leadWhere(ctx.ws.id, f);
  const rows = await q(`SELECT l.email, l.name, l.phone, l.status, l.source, l.tags, c.name course, l.consent, l.unsubscribed_at, l.created_at FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE ${where} ORDER BY l.id LIMIT 50000`, p);
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: ctx.support ? "support.lead.export" : "lead.exported", reason: ctx.support?.reason, meta: { rows: rows.length, filter: f } });
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : "");
  const csv = toCsv([["email", "name", "phone", "status", "source", "tags", "course", "consent", "unsubscribed_at", "created_at"], ...rows.map((r) => [isPlaceholderEmail(r.email) ? "" : r.email, r.name, r.phone, r.status, r.source, r.tags, r.course, r.consent && !isPlaceholderEmail(r.email) ? "yes" : "no", iso(r.unsubscribed_at), iso(r.created_at)])]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-${ctx.ws.slug}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
