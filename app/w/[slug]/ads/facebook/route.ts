import { redirect } from "next/navigation";
import { wsCtx } from "@/lib/auth";
import { loginUrl, metaApp, signState } from "@/lib/meta-oauth";

// "Continue with Facebook": sends the institute to Facebook's own login and permission screen.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsCtx(slug);
  if (!ctx.can("settings.manage") || ctx.access !== "full") redirect(`/${slug}/integrations/meta?meta_error=${encodeURIComponent("You do not have permission to connect ads.")}`);
  const app = await metaApp();
  if (!app) redirect(`/${slug}/integrations/meta?meta_error=${encodeURIComponent("Facebook login is not set up yet. Ask the platform owner, or use the token option below.")}`);
  redirect(loginUrl(app, signState(app.secret, ctx.ws.id, ctx.user.id)));
}
