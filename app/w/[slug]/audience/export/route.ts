import { audit, wsCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { audienceSql, eventWords, parseAudience } from "@/lib/audience";

// The Audience list as CSV: needs leads.export, is limited to this workspace by audienceSql, and is always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.export")) return new Response("You do not have permission to export students.", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f = parseAudience({ ...Object.fromEntries(sp), did: sp.getAll("did"), didNot: sp.getAll("didNot") });
  const a = audienceSql(ctx.ws.id, f, new Date());
  const rows = await q(`SELECT x.times, x.last_at, x.evs, x.paid, l.name, l.email, l.phone, c.name course FROM (${a.sql}) x JOIN leads l ON l.id = x.lead_id
    LEFT JOIN courses c ON c.id = x.course_id AND c.workspace_id = ? ORDER BY x.last_at DESC LIMIT 50000`, [...a.params, ctx.ws.id]);
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: ctx.support ? "support.lead.export" : "lead.exported", reason: ctx.support?.reason, meta: { rows: rows.length, audience: f } });
  const csv = toCsv([["name", "email", "phone", "course", "what_they_did", "times", "last", "paid"],
    ...rows.map((r) => [r.name, r.email, r.phone, r.course ?? "", eventWords(r.evs), r.times, new Date(r.last_at).toISOString(), Number(r.paid) ? "yes" : "no"])]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audience-${ctx.ws.slug}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
