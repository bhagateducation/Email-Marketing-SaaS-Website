// "Continue with Facebook" for Meta Ads: the owner registers one Meta app; every institute then connects with a login instead of a token.
import { getSetting } from "./db";
import { decrypt } from "./mail";
import { APP_URL } from "./billing";
export { readState, signState } from "./pure";

export type MetaApp = { id: string; secret: string };
export const META_SCOPES = "ads_read,ads_management,business_management";
const VER = () => process.env.META_GRAPH_VERSION || "v23.0";

/** The owner's Meta app from Super Admin → Site settings, or META_APP_ID / META_APP_SECRET. */
export async function metaApp(): Promise<MetaApp | null> {
  const s = await getSetting<{ id?: string; secret?: string }>("meta_app", {});
  let secret = process.env.META_APP_SECRET || "";
  if (s.secret) try { secret = decrypt(s.secret); } catch { /* key changed: fall back to env */ }
  const id = s.id || process.env.META_APP_ID || "";
  return id && secret ? { id, secret } : null;
}

export const metaRedirect = () => `${APP_URL()}/api/integrations/meta/callback`;

export const loginUrl = (app: MetaApp, state: string) =>
  `https://www.facebook.com/${VER()}/dialog/oauth?${new URLSearchParams({ client_id: app.id, redirect_uri: metaRedirect(), state, scope: META_SCOPES, response_type: "code" })}`;

async function tokenCall(params: Record<string, string>) {
  const res = await fetch(`https://graph.facebook.com/${VER()}/oauth/access_token?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(20_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(body?.error?.message || `Facebook said ${res.status}`);
  return body as { access_token: string; expires_in?: number };
}

/** Login code → long-lived user token (about 60 days). */
export async function exchangeCode(app: MetaApp, code: string) {
  const short = await tokenCall({ client_id: app.id, client_secret: app.secret, redirect_uri: metaRedirect(), code });
  const long = await tokenCall({ grant_type: "fb_exchange_token", client_id: app.id, client_secret: app.secret, fb_exchange_token: short.access_token });
  return { token: long.access_token, expires: new Date(Date.now() + (long.expires_in ?? 60 * 86400) * 1000).toISOString() };
}
