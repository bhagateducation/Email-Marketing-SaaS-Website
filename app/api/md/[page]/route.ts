import { markdownFor } from "@/lib/agent";

// Markdown version of a public page ("home" is "/"). proxy.ts rewrites `Accept: text/markdown` requests here.
export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const md = await markdownFor(page === "home" ? "/" : `/${page}`);
  if (md == null) return new Response("Not found", { status: 404 });
  return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8", vary: "Accept", "cache-control": "public, max-age=300" } });
}
