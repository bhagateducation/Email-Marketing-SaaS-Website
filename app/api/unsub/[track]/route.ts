import { NextResponse } from "next/server";
import { one } from "@/lib/db";
import { unsubscribe } from "@/lib/domain";

// RFC 8058 one-click unsubscribe target (the List-Unsubscribe-Post header). The track id is an unguessable per-message secret.
export async function POST(_req: Request, { params }: { params: Promise<{ track: string }> }) {
  const m = await one("SELECT workspace_id, lead_id, to_email FROM messages WHERE track=? AND workspace_id IS NOT NULL", [(await params).track]);
  if (m) await unsubscribe(m.workspace_id, m.to_email, m.lead_id);
  return NextResponse.json({ ok: true });
}
