import { NextResponse } from "next/server";
import { currentUser, myWorkspaces } from "@/lib/auth";
import { APP_URL } from "@/lib/billing";

// Sends a signed-in person to the right place: Super Admin, their workspace, or sign-in.
export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.redirect(`${APP_URL()}/login`);
  const ws = await myWorkspaces(u.id);
  if (u.is_platform && !ws.length) return NextResponse.redirect(`${APP_URL()}/admin`);
  return NextResponse.redirect(`${APP_URL()}${ws.length ? `/w/${ws[0].slug}` : "/no-workspace"}`);
}
