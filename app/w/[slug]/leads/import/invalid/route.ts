import { wsCtx } from "@/lib/auth";
import { one, pj } from "@/lib/db";
import { toCsv } from "@/lib/csv";

// Private download: only members of this workspace who can edit leads, and only this workspace's import.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("leads.edit")) return new Response("Forbidden", { status: 403 });
  const imp = await one("SELECT invalid_rows FROM imports WHERE id=? AND workspace_id=?", [Number(new URL(req.url).searchParams.get("id")) || 0, ctx.ws.id]);
  if (!imp) return new Response("Not found", { status: 404 });
  const csv = toCsv([["row", "email", "reason"], ...pj<string[][]>(imp.invalid_rows, [])]);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="skipped-rows.csv"', "cache-control": "no-store" } });
}
