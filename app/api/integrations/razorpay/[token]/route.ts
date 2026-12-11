import { NextResponse } from "next/server";
import { handleRazorpay } from "@/lib/appx";
import { badToken, inboundGate, readBody, tooLarge, tooMany, TooLarge } from "@/lib/inbound";

// Razorpay calls this for payment.captured, payment.failed, order.paid and refund.processed. One URL per business (see Integrations → Razorpay).
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { await inboundGate("rzp"); } catch { return tooMany(); }
  let raw: string;
  try { raw = await readBody(req, 64_000); } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e; }
  const r = await handleRazorpay(token, raw, req.headers.get("x-razorpay-signature"));
  if (r.code === 401 || r.code === 404) await badToken();
  return NextResponse.json({ status: r.status, message: r.note }, { status: r.code });
}

// Lets you open the URL in a browser to confirm it is reachable.
export function GET() {
  return NextResponse.json({ status: "ok", message: "Razorpay webhook endpoint. Razorpay sends POST requests here." });
}
