import { NextResponse } from "next/server";
import { handleRazorpay } from "@/lib/appx";
import { clientIp, rateLimit } from "@/lib/auth";

// Razorpay calls this for payment.captured, payment.failed, order.paid and refund.processed. One URL per business (see Integrations → Razorpay).
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { await rateLimit(`rzp:${token}:${await clientIp()}`, 600, 60); } catch { return NextResponse.json({ status: "rate_limited" }, { status: 429 }); }
  if (Number(req.headers.get("content-length") ?? 0) > 64000) return NextResponse.json({ status: "rejected", message: "payload too large" }, { status: 413 });
  const raw = await req.text();
  const r = await handleRazorpay(token, raw, req.headers.get("x-razorpay-signature"));
  return NextResponse.json({ status: r.status, message: r.note }, { status: r.code });
}

// Lets you open the URL in a browser to confirm it is reachable.
export function GET() {
  return NextResponse.json({ status: "ok", message: "Razorpay webhook endpoint. Razorpay sends POST requests here." });
}
