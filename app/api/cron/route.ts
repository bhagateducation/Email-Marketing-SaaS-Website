import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { tick } from "@/lib/jobs";

// Called every minute by the hosting cron. Keeps the queue moving even if the app process was asleep.
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? req.headers.get("x-cron-key") ?? "";
  const want = process.env.CRON_SECRET ?? "";
  if (!want || key.length !== want.length || !timingSafeEqual(Buffer.from(key), Buffer.from(want))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json(await tick(50));
}
