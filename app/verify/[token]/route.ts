import { NextResponse } from "next/server";
import { one, run, pj } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { consumeToken } from "@/lib/tokens";
import { APP_URL } from "@/lib/billing";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const t = await consumeToken("verify", (await params).token);
  if (!t) return NextResponse.redirect(`${APP_URL()}/login`);
  // Verify links are only ever issued to client accounts (signup).
  const u = await one("SELECT id FROM users WHERE email=? AND is_platform=0", [t.email]);
  if (!u) return NextResponse.redirect(`${APP_URL()}/login`);
  await run("UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id=?", [u.id]);
  await createSession(u.id, false);
  const d = pj<{ slug?: string; plan?: string; interval?: string }>(t.data, {});
  const qs = d.plan ? `?plan=${encodeURIComponent(d.plan)}&interval=${d.interval === "annual" || d.interval === "lifetime" ? d.interval : "monthly"}` : "";
  return NextResponse.redirect(`${APP_URL()}${d.slug ? `/${d.slug}/billing${qs}` : "/app"}`);
}
