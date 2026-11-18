import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/auth";
import { googleIngest } from "@/lib/ads";

// Google Ads Script posts here once a day. The token in the path is the workspace's secret; nothing else identifies it.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { await rateLimit(`ads:${token}:${await clientIp()}`, 30, 3600); } catch { return NextResponse.json({ error: "too many requests" }, { status: 429 }); }
  if (Number(req.headers.get("content-length") ?? 0) > 5_000_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "send JSON" }, { status: 400 });
  const n = await googleIngest(token, body);
  if (n == null) return NextResponse.json({ error: "unknown link" }, { status: 404 });
  return NextResponse.json({ ok: true, rows: n });
}
