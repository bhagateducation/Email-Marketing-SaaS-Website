import { redirect } from "next/navigation";
import { audit, wsCtx } from "@/lib/auth";
import { one } from "@/lib/db";
import { encrypt, readAds, saveAds } from "@/lib/ads";
import { exchangeCode, googleApp } from "@/lib/google-api";
import { readState } from "@/lib/meta-oauth";

// Google sends the business back here after login. The long-lived login is kept (encrypted) until they pick an ad account.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const app = await googleApp();
  const st = app ? readState(app.clientSecret, sp.get("state") ?? "") : null;
  if (!app || !st) redirect("/app");
  const ws = await one("SELECT slug FROM workspaces WHERE id=?", [st.wsId]);
  if (!ws) redirect("/app");
  const back = (msg?: string) => redirect(`/${ws.slug}/integrations/google${msg ? `?google_error=${encodeURIComponent(msg)}` : "?google=pick"}`);
  const ctx = await wsCtx(ws.slug), user = ctx.user;
  if (user.id !== st.userId) redirect("/app");
  if (!ctx.can("settings.manage") || ctx.access !== "full") back("You do not have permission to connect ads.");
  if (sp.get("error")) back(sp.get("error") === "access_denied" ? "Google login was cancelled." : "Google did not allow the connection. Try again.");
  let refresh = "";
  try { refresh = await exchangeCode(app, sp.get("code") ?? ""); } catch (e) { console.error("[google oauth]", e); back("Google login failed. Try connecting again."); }
  const cfg = readAds(ctx.ws.ads);
  cfg.googlePending = { refresh: encrypt(refresh) };
  await saveAds(ctx.ws.id, cfg, ["googlePending"]);
  await audit({ actor: user.id, ws: ctx.ws.id, action: "ads.google_login" });
  back();
}
