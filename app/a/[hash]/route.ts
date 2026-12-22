import { one } from "@/lib/db";
import { r2Get, r2Ready } from "@/lib/r2";

const HEAD = (mime: string) => ({ "Content-Type": mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" });

/** Serves an uploaded logo or icon. Content-addressed by hash, so it can be cached forever. It comes from the database or, when moved there, from cloud storage (R2). */
export async function GET(_req: Request, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  if (!/^[0-9a-f]{64}$/.test(hash)) return new Response("Not found", { status: 404 });
  const a = await one("SELECT mime, in_r2, bytes, IF(in_r2=1, '', data) data FROM assets WHERE hash=?", [hash]);
  if (!a) return new Response("Not found", { status: 404 });
  if (Number(a.in_r2) === 1) {
    if (!r2Ready()) return new Response("Image storage is not connected.", { status: 503, headers: { "Cache-Control": "no-store" } });
    try {
      const o = await r2Get(`assets/${hash}`);
      if (!o) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(o.body, { headers: { ...HEAD(a.mime), ...(o.size ? { "Content-Length": String(o.size) } : {}) } });
    } catch {
      // A short outage must not be cached by browsers as a missing image.
      return new Response("Image storage is busy. Try again.", { status: 502, headers: { "Cache-Control": "no-store" } });
    }
  }
  return new Response(new Uint8Array(a.data as Buffer), { headers: HEAD(a.mime) });
}
