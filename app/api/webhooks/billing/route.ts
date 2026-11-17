import { NextResponse } from "next/server";
import { handleWebhook } from "@/lib/billing";

// Razorpay webhook endpoint. The raw body is verified against the signature before anything is parsed.
export async function POST(req: Request) {
  const raw = await req.text();
  const r = await handleWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
  return NextResponse.json({ status: r.note }, { status: r.code });
}
