import { one } from "@/lib/db";

/** Serves an uploaded logo or icon. Content-addressed by hash, so it can be cached forever. */
export async function GET(_req: Request, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  if (!/^[0-9a-f]{64}$/.test(hash)) return new Response("Not found", { status: 404 });
  const a = await one("SELECT mime, data FROM assets WHERE hash=?", [hash]);
  if (!a) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(a.data as Buffer), {
    headers: { "Content-Type": a.mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
}
