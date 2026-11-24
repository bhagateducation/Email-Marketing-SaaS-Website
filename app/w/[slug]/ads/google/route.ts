import { redirect } from "next/navigation";
import { wsCtx } from "@/lib/auth";
import { readAds } from "@/lib/ads";
import { googleApp, loginUrl } from "@/lib/google-api";
import { signState } from "@/lib/meta-oauth";

// "Continue with Google": sends your business to Google's own login and permission screen for Google Ads.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsCtx(slug);
  const back = (m: string) => redirect(`/${slug}/integrations/google?google_error=${encodeURIComponent(m)}`);
  if (!ctx.can("settings.manage") || ctx.access !== "full") back("You do not have permission to connect ads.");
  if (readAds(ctx.ws.ads).google) back("Google Ads is already connected. Only one connection works at a time: disconnect it first to use another way.");
  const app = await googleApp();
  if (!app) back("Google login is not set up on this platform yet. Ask the platform owner, or use the script option below.");
  redirect(loginUrl(app!, signState(app!.clientSecret, ctx.ws.id, ctx.user.id)));
}
