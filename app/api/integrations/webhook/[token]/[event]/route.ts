import { NextResponse } from "next/server";
import { handleAppx } from "@/lib/appx";
import { badToken, inboundGate, readBody, tooLarge, tooMany, TooLarge } from "@/lib/inbound";

// Any tool (form builder, payment gateway, CRM, Zapier...) can POST here. One URL per event, per workspace (see Integrations → Webhooks).
export async function POST(req: Request, { params }: { params: Promise<{ token: string; event: string }> }) {
  const { token, event } = await params;
  try { await inboundGate("hook"); } catch { return tooMany(); }
  let raw: string;
  try { raw = await readBody(req, 64_000); } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e; }
  const r = await handleAppx(token, event, raw, req.headers.get("content-type") ?? "", req.headers.get("x-webhook-secret"), "webhook");
  if (r.code === 401 || r.code === 404) await badToken();
  return NextResponse.json({ status: r.status, message: r.note }, { status: r.code });
}

// Lets you open the URL in a browser to confirm it is reachable.
export function GET() {
  return NextResponse.json({ status: "ok", message: "Webhook endpoint. Send POST requests here." });
}
