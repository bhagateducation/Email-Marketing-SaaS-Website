import { NextResponse } from "next/server";
import { handleAppx } from "@/lib/appx";
import { clientIp, rateLimit } from "@/lib/auth";

// Appx calls this once per event. One URL per event, per workspace (see the Integrations page).
export async function POST(req: Request, { params }: { params: Promise<{ token: string; event: string }> }) {
  const { token, event } = await params;
  try {
    await rateLimit(`appx:${token}:${await clientIp()}`, 600, 60);
  } catch {
    return NextResponse.json({ status: "rate_limited" }, { status: 429 });
  }
  if (Number(req.headers.get("content-length") ?? 0) > 64000) return NextResponse.json({ status: "rejected", message: "payload too large" }, { status: 413 });
  const raw = await req.text();
  const r = await handleAppx(token, event, raw, req.headers.get("content-type") ?? "", req.headers.get("x-webhook-secret"));
  return NextResponse.json({ status: r.status, message: r.note }, { status: r.code });
}

// Lets an institute open the URL in a browser to confirm it is reachable.
export function GET() {
  return NextResponse.json({ status: "ok", message: "Appx webhook endpoint. Appx sends POST requests here." });
}
