import { NextResponse } from "next/server";
import { handleAppx } from "@/lib/appx";
import { clientIp, rateLimit } from "@/lib/auth";

// Any tool (form builder, payment gateway, CRM, Zapier...) can POST here. One URL per event, per workspace (see Integrations → Webhooks).
export async function POST(req: Request, { params }: { params: Promise<{ token: string; event: string }> }) {
  const { token, event } = await params;
  try {
    await rateLimit(`hook:${token}:${await clientIp()}`, 600, 60);
  } catch {
    return NextResponse.json({ status: "rate_limited" }, { status: 429 });
  }
  if (Number(req.headers.get("content-length") ?? 0) > 64000) return NextResponse.json({ status: "rejected", message: "payload too large" }, { status: 413 });
  const raw = await req.text();
  const r = await handleAppx(token, event, raw, req.headers.get("content-type") ?? "", req.headers.get("x-webhook-secret"), "webhook");
  return NextResponse.json({ status: r.status, message: r.note }, { status: r.code });
}

// Lets you open the URL in a browser to confirm it is reachable.
export function GET() {
  return NextResponse.json({ status: "ok", message: "Webhook endpoint. Send POST requests here." });
}
