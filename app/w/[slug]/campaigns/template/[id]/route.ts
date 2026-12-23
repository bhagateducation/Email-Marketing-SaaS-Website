import { wsCtx } from "@/lib/auth";
import { one } from "@/lib/db";
import { emailDocument, previewHtml } from "@/lib/mail";

// One saved template as the email a student would get, for the small preview in the gallery (a sandboxed frame, no scripts).
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsCtx(slug);
  if (!ctx.can("campaigns.manage")) return new Response("Not allowed", { status: 403 });
  const t = await one("SELECT html FROM templates WHERE id=? AND workspace_id=?", [Number(id) || 0, ctx.ws.id]);
  if (!t) return new Response("Not found", { status: 404 });
  return new Response(emailDocument(previewHtml(String(t.html ?? ""), ctx.ws)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, max-age=600" } });
}
