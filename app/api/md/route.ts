import { markdownFor } from "@/lib/agent";

// Markdown version of a public page. proxy.ts rewrites `Accept: text/markdown` requests here.
export async function GET(req: Request) {
  const md = await markdownFor(new URL(req.url).searchParams.get("p") ?? "");
  if (md == null) return new Response("Not found", { status: 404 });
  return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8", vary: "Accept", "cache-control": "public, max-age=300" } });
}
