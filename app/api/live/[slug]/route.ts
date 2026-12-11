import { wsCtx } from "@/lib/auth";
import { liveVersion } from "@/lib/live";

/**
 * The live-update version of one business, for its signed-in members only. Open pages ask every few seconds and refresh
 * only when the number moved. One primary-key read; nothing about the data itself is sent.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug); // not a member: sign-in page or not found, never a version
  return Response.json({ v: await liveVersion(Number(ctx.ws.id)) }, { headers: { "cache-control": "no-store, private" } });
}
