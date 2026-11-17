import { run } from "@/lib/db";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
export async function GET(_req: Request, { params }: { params: Promise<{ track: string }> }) {
  await run("UPDATE messages SET opened_at = COALESCE(opened_at, UTC_TIMESTAMP()) WHERE track=?", [(await params).track]).catch(() => {});
  return new Response(GIF, { headers: { "content-type": "image/gif", "cache-control": "no-store" } });
}
