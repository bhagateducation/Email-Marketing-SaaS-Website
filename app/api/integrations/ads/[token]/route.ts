import { NextResponse } from "next/server";
import { googleIngest } from "@/lib/ads";
import { badToken, inboundGate, readBody, tooLarge, tooMany, TooLarge } from "@/lib/inbound";
import { rateLimit } from "@/lib/auth";

// Google Ads Script posts here once a day. The token in the path is the workspace's secret; nothing else identifies it.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { await inboundGate("ads"); await rateLimit(`ads:${token}`, 30, 3600); } catch { return tooMany(); }
  let body: unknown;
  try { body = JSON.parse(await readBody(req, 5_000_000)); } catch (e) { if (e instanceof TooLarge) return tooLarge(); body = null; }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "send JSON" }, { status: 400 });
  const n = await googleIngest(token, body as Record<string, unknown>);
  if (n == null) { await badToken(); return NextResponse.json({ error: "unknown link" }, { status: 404 }); }
  return NextResponse.json({ ok: true, rows: n });
}
