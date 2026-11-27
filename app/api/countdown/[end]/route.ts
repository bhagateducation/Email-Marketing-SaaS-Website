import { countdownGif } from "@/lib/countdown-gif";

/** Live timer image for emails: /api/countdown/<deadline in Unix seconds>. Public on purpose (mail apps fetch it without a login); it shows only a clock. */
export async function GET(_req: Request, { params }: { params: Promise<{ end: string }> }) {
  const sec = parseInt((await params).end, 10);
  // A bad or missing deadline shows a fixed 2 hours rather than a broken image.
  const end = Number.isFinite(sec) && sec > 0 && sec < 1e10 ? sec * 1000 : Date.now() + 2 * 3600_000;
  return new Response(new Uint8Array(countdownGif(end)), {
    headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", Expires: "0" },
  });
}
