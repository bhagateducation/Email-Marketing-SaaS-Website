import { NextResponse } from "next/server";
import { currentOwner, currentUser, myWorkspaces } from "@/lib/auth";
import { APP_URL } from "@/lib/billing";

// Sends a signed-in client to their workspace, or to sign-in. Owner/staff sessions are never sent into a workspace.
export async function GET() {
  const u = await currentUser();
  if (!u) {
    const o = await currentOwner(); // only an owner cookie reaches this, so nothing about the owner panel shows to clients
    return NextResponse.redirect(`${APP_URL()}${o ? (o.mfa_ok ? "/admin" : "/admin/mfa") : "/login"}`);
  }
  const ws = await myWorkspaces(u.id);
  return NextResponse.redirect(`${APP_URL()}${ws.length ? `/${ws[0].slug}` : "/no-workspace"}`);
}
