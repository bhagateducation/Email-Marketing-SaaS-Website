import { redirect } from "next/navigation";
import { audit, wsCtx } from "@/lib/auth";
import { one } from "@/lib/db";
import { encrypt, readAds, saveAds } from "@/lib/ads";
import { exchangeCode, metaApp, readState } from "@/lib/meta-oauth";

// Facebook sends your business back here after login. The token is kept until they pick an ad account on the Ads page.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const app = await metaApp();
  const st = app ? readState(app.secret, sp.get("state") ?? "") : null;
  if (!app || !st) redirect("/app");
  const ws = await one("SELECT slug FROM workspaces WHERE id=?", [st.wsId]);
  if (!ws) redirect("/app");
  const back = (msg?: string) => redirect(`/${ws.slug}/integrations/meta${msg ? `?meta_error=${encodeURIComponent(msg)}` : "?meta=pick"}`);
  // The person who started the login (a member, or staff in a support view) must be the one finishing it.
  const ctx = await wsCtx(ws.slug), user = ctx.user;
  if (user.id !== st.userId) redirect("/app");
  if (!ctx.can("settings.manage") || ctx.access !== "full") back("You do not have permission to connect ads.");
  if (sp.get("error")) back(sp.get("error_reason") === "user_denied" ? "Facebook login was cancelled." : "Facebook did not allow the connection. Try again.");
  let got;
  try { got = await exchangeCode(app, sp.get("code") ?? ""); } catch (e) { console.error("[meta oauth]", e); back("Facebook login failed. Try connecting again."); }
  const cfg = readAds(ctx.ws.ads);
  cfg.metaPending = { token: encrypt(got!.token), expires: got!.expires };
  await saveAds(ctx.ws.id, cfg, ["metaPending"]);
  await audit({ actor: user.id, ws: ctx.ws.id, action: "ads.meta_login" });
  back();
}
