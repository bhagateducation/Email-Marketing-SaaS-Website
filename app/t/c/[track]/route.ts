import { NextResponse } from "next/server";
import { bump } from "@/lib/live";
import { one, run } from "@/lib/db";
import { validClick } from "@/lib/mail";
import { APP_URL } from "@/lib/billing";

export async function GET(req: Request, { params }: { params: Promise<{ track: string }> }) {
  const { track } = await params;
  const sp = new URL(req.url).searchParams;
  const url = Buffer.from(sp.get("u") ?? "", "base64url").toString();
  // Only redirect to links we signed ourselves, so this cannot be used as an open redirect.
  if (!/^https?:\/\//.test(url) || !validClick(track, url, sp.get("s"))) return NextResponse.redirect(APP_URL());
  try {
    const r = await run("UPDATE messages SET clicked_at = COALESCE(clicked_at, UTC_TIMESTAMP()), opened_at = COALESCE(opened_at, UTC_TIMESTAMP()) WHERE track=? AND clicked_at IS NULL", [track]);
    if (r.affectedRows) bump((await one("SELECT workspace_id FROM messages WHERE track=?", [track]))?.workspace_id); // first click: open pages update
  } catch (e) { console.error("[tracking] click", e); }
  return NextResponse.redirect(url);
}
