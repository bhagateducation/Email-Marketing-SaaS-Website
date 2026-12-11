import { one, run } from "@/lib/db";
import { bump } from "@/lib/live";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
export async function GET(_req: Request, { params }: { params: Promise<{ track: string }> }) {
  const { track } = await params;
  try {
    // Only the first open changes anything; then the business's open pages hear about it.
    const r = await run("UPDATE messages SET opened_at = UTC_TIMESTAMP() WHERE track=? AND opened_at IS NULL", [track]);
    if (r.affectedRows) bump((await one("SELECT workspace_id FROM messages WHERE track=?", [track]))?.workspace_id);
  } catch { /* a tracking pixel never fails the image */ }
  return new Response(GIF, { headers: { "content-type": "image/gif", "cache-control": "no-store" } });
}
