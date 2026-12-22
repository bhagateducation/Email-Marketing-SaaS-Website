import { NextResponse } from "next/server";
import { chatWs, studentHistory } from "@/lib/chat-link";
import { badToken, inboundGate, readBody, tooLarge, tooMany, TooLarge } from "@/lib/inbound";
import { safeEqual } from "@/lib/pure";

// The institute's live chat panel asks for one student's courses, payments and refunds. Read-only; one student per call.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { await inboundGate("chat"); } catch { return tooMany(); }
  const found = await chatWs(token);
  if (!found) { await badToken(); return NextResponse.json({ status: "rejected", message: "Unknown link" }, { status: 404 }); }
  if (!safeEqual(found.link.secret, req.headers.get("x-chat-secret"))) { await badToken(); return NextResponse.json({ status: "rejected", message: "Missing or wrong X-Chat-Secret header" }, { status: 401 }); }
  let raw: string;
  try { raw = await readBody(req, 4_000); } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e; }
  let b: { mobile?: unknown; email?: unknown } = {};
  try { b = JSON.parse(raw || "{}"); } catch { return NextResponse.json({ status: "rejected", message: "Send JSON" }, { status: 400 }); }
  const data = await studentHistory(found.ws.id as number, String(b.mobile ?? "").slice(0, 40), String(b.email ?? "").slice(0, 190));
  return NextResponse.json({ status: "ok", ...data, timezone: found.ws.timezone, currency: "INR" }, { headers: { "cache-control": "no-store" } });
}

export function GET() {
  return NextResponse.json({ status: "ok", message: "Live chat link. The chat panel sends POST requests here." });
}
