import { NextResponse } from "next/server";
import { handleWebhook } from "@/lib/billing";
import { inboundGate, readBody, tooLarge, tooMany, TooLarge } from "@/lib/inbound";

// Razorpay webhook endpoint. The raw body (at most 256 KB) is verified against the signature before anything is parsed.
export async function POST(req: Request) {
  try { await inboundGate("billing"); } catch { return tooMany(); }
  let raw: string;
  try { raw = await readBody(req, 256_000); } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e; }
  const r = await handleWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
  return NextResponse.json({ status: r.note }, { status: r.code });
}
