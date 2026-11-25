// Google Ads API, free: your business signs in with Google once ("Continue with Google"), the panel reads the account with the Google Ads API
// (campaigns, ad groups, ads, keywords, search terms, assets, locations, networks, devices, conversions) and can pause, start or change a budget.
// The platform owner registers ONE Google Cloud OAuth client and ONE Google Ads developer token (both free), see docs/google-ads-api.md.
// Replies use the same names as the Google Ads Script report, so every Google Ads page works the same with either way of connecting.
import { getSetting, type Row } from "./db";
import { decrypt } from "./mail";
import { APP_URL } from "./billing";

export type GoogleApp = { clientId: string; clientSecret: string; developerToken: string; loginCustomerId?: string; version: string };
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/adwords";
export const googleRedirect = () => `${APP_URL()}/api/integrations/google/callback`;

/** The platform owner's Google app from Super Admin → Site settings, or GOOGLE_ADS_* environment variables. */
export async function googleApp(): Promise<GoogleApp | null> {
  const s = await getSetting<{ clientId?: string; clientSecret?: string; developerToken?: string; loginCustomerId?: string; version?: string }>("google_ads_app", {});
  const dec = (v?: string, env = "") => { if (v) try { return decrypt(v); } catch { /* key changed: fall back to env */ } return env; };
  const clientId = s.clientId || process.env.GOOGLE_ADS_CLIENT_ID || "", clientSecret = dec(s.clientSecret, process.env.GOOGLE_ADS_CLIENT_SECRET), developerToken = dec(s.developerToken, process.env.GOOGLE_ADS_DEVELOPER_TOKEN);
  return clientId && clientSecret && developerToken ? { clientId, clientSecret, developerToken, loginCustomerId: (s.loginCustomerId || process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || "").replace(/\D/g, "") || undefined, version: s.version || process.env.GOOGLE_ADS_API_VERSION || "v22" } : null;
}

export const loginUrl = (app: GoogleApp, state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: app.clientId, redirect_uri: googleRedirect(), response_type: "code", scope: GOOGLE_SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state })}`;

async function tokenCall(app: GoogleApp, params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...params }), signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok || !body.access_token) throw new Error(body.error_description || body.error || `Google said ${res.status}`);
  return body as { access_token: string; refresh_token?: string; expires_in?: number };
}
/** Login code → the long-lived refresh token the panel keeps (encrypted). */
export async function exchangeCode(app: GoogleApp, code: string) {
  const t = await tokenCall(app, { code, redirect_uri: googleRedirect(), grant_type: "authorization_code" });
  if (!t.refresh_token) throw new Error("Google did not return a long-lived login. Remove the app from your Google account's connected apps and try again.");
  return t.refresh_token;
}
const cache = new Map<string, { at: number; token: string }>();
export async function accessToken(app: GoogleApp, refresh: string) {
  const hit = cache.get(refresh);
  if (hit && Date.now() - hit.at < 45 * 60_000) return hit.token;
  const t = await tokenCall(app, { refresh_token: refresh, grant_type: "refresh_token" });
  cache.set(refresh, { at: Date.now(), token: t.access_token });
  return t.access_token;
}

export type Creds = { app: GoogleApp; refresh: string; customer: string; login?: string };
const BASE = (app: GoogleApp) => `https://googleads.googleapis.com/${app.version}`;
const headers = async (c: Creds, login = c.login) => ({ Authorization: `Bearer ${await accessToken(c.app, c.refresh)}`, "developer-token": c.app.developerToken, "Content-Type": "application/json", ...(login ? { "login-customer-id": login } : {}) });
async function call(c: Creds, url: string, init: RequestInit & { login?: string }) {
  const res = await fetch(url, { ...init, headers: await headers(c, init.login ?? c.login), signal: AbortSignal.timeout(60_000) });
  const body = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok) {
    const e = body.error ?? body[0]?.error ?? {}, detail = e.details?.[0]?.errors?.[0]?.message;
    throw new Error(String(detail || e.message || `Google Ads returned ${res.status}`).slice(0, 300));
  }
  return body;
}
/** One GAQL query, all pages. Results use the API's camelCase names, like the script's search(). */
export async function gaql(c: Creds, query: string, customer = c.customer, login = c.login): Promise<Row[]> {
  const out: Row[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 20; i++) {
    const b = await call(c, `${BASE(c.app)}/customers/${customer}/googleAds:search`, { method: "POST", login, body: JSON.stringify({ query, pageSize: 10000, ...(pageToken ? { pageToken } : {}) }) });
    out.push(...((b.results as Row[]) ?? []));
    pageToken = b.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export type Account = { id: string; name: string; currency: string; manager: boolean; login?: string };
/** Everything the Google login can reach: direct accounts, and the client accounts under any manager (MCC) account. */
export async function listAccounts(app: GoogleApp, refresh: string): Promise<Account[]> {
  const probe: Creds = { app, refresh, customer: "" };
  const list = await call(probe, `${BASE(app)}/customers:listAccessibleCustomers`, { method: "GET" });
  const ids = ((list.resourceNames as string[]) ?? []).map((r) => r.replace("customers/", "")).slice(0, 25);
  const found = new Map<string, Account>();
  for (const id of ids) {
    try {
      const info = "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager, customer.status FROM customer LIMIT 1";
      const own = await gaql({ ...probe, customer: id }, info, id, "").catch(() => gaql({ ...probe, customer: id }, info, id, id)); // direct access needs no manager id; a manager account is read through itself
      const c = own[0]?.customer as Row | undefined;
      if (!c) continue;
      if (c.manager) {
        const kids = await gaql({ ...probe, customer: id }, "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.level = 1", id, id);
        for (const k of kids) { const x = k.customerClient as Row; if (!x.manager && x.status === "ENABLED") found.set(String(x.id), { id: String(x.id), name: x.descriptiveName || String(x.id), currency: x.currencyCode || "", manager: false, login: id }); }
      } else if (c.status === "ENABLED") found.set(String(c.id), { id: String(c.id), name: c.descriptiveName || String(c.id), currency: c.currencyCode || "", manager: false, login: found.get(String(c.id))?.login });
    } catch { /* an account this login cannot read is simply not offered */ }
  }
  return [...found.values()];
}

const num = (v: unknown) => Number(v ?? 0) || 0;
type Day = { d: string; k: string; cost: number; clk: number; imp: number; conv: number; val: number; inter: number; call: number; vw: number };
const metric = (r: Row, d: string, k: string): Day => { const x = (r.metrics ?? {}) as Row; return { d, k: String(k), cost: num(x.costMicros) / 1e6, clk: num(x.clicks), imp: num(x.impressions), conv: num(x.conversions), val: num(x.conversionsValue), inter: num(x.interactions), call: num(x.phoneCalls), vw: num(x.videoTrueviewViews ?? x.videoViews) }; };
const M = "metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value, metrics.interactions";

/**
 * The full report: the same queries the Google Ads Script runs, asked directly. One failing section is skipped and noted in `errors`, never the whole report.
 * Returns the body googleApplyReport() stores: { account, currency, rows (last 30 days per campaign), report }.
 */
export async function fetchReport(c: Creds, days = 65) {
  const errors: string[] = [];
  const q = async (sql: string) => { try { return await gaql(c, sql); } catch (e) { errors.push(`${(e as Error).message}`.slice(0, 250)); return null; } };
  const info = (await q("SELECT customer.id, customer.currency_code, customer.time_zone FROM customer LIMIT 1"))?.[0]?.customer as Row | undefined;
  const tz = String(info?.timeZone || "UTC"), currency = String(info?.currencyCode || "");
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz }), day = (back: number) => fmt.format(new Date(Date.now() - back * 86400000));
  const range = `segments.date BETWEEN '${day(days)}' AND '${day(0)}'`;

  const names: Record<string, string> = {}, campaigns: Row[] = [];
  for (const r of (await q("SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.advertising_channel_type, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'")) ?? []) {
    const k = r.campaign as Row; names[String(k.id)] = String(k.name);
    campaigns.push({ id: String(k.id), name: k.name, status: k.status, serving: k.servingStatus, type: k.advertisingChannelType, budget: num((r.campaignBudget as Row | undefined)?.amountMicros) / 1e6 });
  }
  const daily = async (from: string, key: (r: Row) => string, extra = "") => ((await q(`SELECT segments.date, ${extra}${M} FROM ${from} WHERE ${range}${from === "customer" ? "" : " AND metrics.impressions > 0"}`)) ?? []).map((r) => metric(r, String((r.segments as Row).date), key(r)));
  let dc = await daily("campaign", (r) => String((r.campaign as Row).id), "campaign.id, metrics.phone_calls, ");
  if (!dc.length) dc = await daily("campaign", (r) => String((r.campaign as Row).id), "campaign.id, "); // some accounts reject phone_calls
  const adGroups = ((await q("SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group WHERE ad_group.status != 'REMOVED'")) ?? []).map((r) => ({ id: String((r.adGroup as Row).id), name: (r.adGroup as Row).name, status: (r.adGroup as Row).status, c: String((r.campaign as Row).id) }));
  const dg = await daily("ad_group", (r) => String((r.adGroup as Row).id), "ad_group.id, ");
  const txt = (l: Row[] | undefined) => (l ?? []).map((h) => h.text).slice(0, 3).join(" | ");
  const ads = ((await q("SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group.id, campaign.id, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.image_ad.image_url FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'")) ?? []).map((r) => {
    const g = r.adGroupAd as Row, a = (g.ad ?? {}) as Row, rsa = (a.responsiveSearchAd ?? {}) as Row;
    return { id: String(a.id), name: a.name || "", type: a.type, status: g.status, approval: (g.policySummary as Row | undefined)?.approvalStatus || "", g: String((r.adGroup as Row).id), c: String((r.campaign as Row).id), headline: txt(rsa.headlines as Row[]), desc: txt(rsa.descriptions as Row[]), url: (a.finalUrls as string[] | undefined)?.[0] || "", image: (a.imageAd as Row | undefined)?.imageUrl || "" };
  });
  const da = await daily("ad_group_ad", (r) => String((((r.adGroupAd as Row).ad) as Row).id), "ad_group_ad.ad.id, ");
  const net = await daily("customer", (r) => String((r.segments as Row).adNetworkType), "segments.ad_network_type, ");
  const dev = await daily("customer", (r) => String((r.segments as Row).device), "segments.device, ");
  const act = ((await q(`SELECT segments.date, segments.conversion_action_name, metrics.conversions, metrics.conversions_value FROM customer WHERE ${range}`)) ?? []).filter((r) => num((r.metrics as Row).conversions) > 0).map((r) => metric(r, String((r.segments as Row).date), String((r.segments as Row).conversionActionName)));
  const cnet = await daily("campaign", (r) => `${(r.campaign as Row).id}|${(r.segments as Row).adNetworkType}`, "campaign.id, segments.ad_network_type, ");
  const cdev = await daily("campaign", (r) => `${(r.campaign as Row).id}|${(r.segments as Row).device}`, "campaign.id, segments.device, ");

  const kw = ((await q("SELECT campaign.id, ad_group.id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.status, ad_group_criterion.quality_info.quality_score, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 500")) ?? []).map((r) => {
    const cr = (r.adGroupCriterion ?? {}) as Row, k = (cr.keyword ?? {}) as Row, x = r.metrics as Row;
    return { c: String((r.campaign as Row).id), g: String((r.adGroup as Row).id), text: k.text || "", match: k.matchType || "", status: cr.status || "", qs: num((cr.qualityInfo as Row | undefined)?.qualityScore), imp: num(x.impressions), clk: num(x.clicks), cost: num(x.costMicros) / 1e6, conv: num(x.conversions) };
  });
  const termIdx = new Map<string, Row>();
  for (const r of (await q("SELECT campaign.id, search_term_view.search_term, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0 ORDER BY metrics.clicks DESC LIMIT 800")) ?? []) {
    const id = String((r.campaign as Row).id), text = String((r.searchTermView as Row).searchTerm), key = `${id}|${text}`, x = r.metrics as Row;
    const o = termIdx.get(key) ?? { c: id, text, imp: 0, clk: 0, cost: 0, conv: 0 };
    o.imp += num(x.impressions); o.clk += num(x.clicks); o.cost += num(x.costMicros) / 1e6; o.conv += num(x.conversions); termIdx.set(key, o);
  }
  const assets = new Map<string, Row>();
  for (const r of (await q("SELECT asset.id, asset.type, asset.text_asset.text, asset.image_asset.full_size.url, asset.youtube_video_asset.youtube_video_id, ad_group_ad_asset_view.field_type, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM ad_group_ad_asset_view WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0")) ?? []) {
    const s = (r.asset ?? {}) as Row, id = String(s.id), x = r.metrics as Row;
    const o = assets.get(id) ?? { id, type: s.type, field: (r.adGroupAdAssetView as Row | undefined)?.fieldType || "", text: (s.textAsset as Row | undefined)?.text || "", image: ((s.imageAsset as Row | undefined)?.fullSize as Row | undefined)?.url || "", yt: (s.youtubeVideoAsset as Row | undefined)?.youtubeVideoId || "", imp: 0, clk: 0, cost: 0, conv: 0 };
    o.imp += num(x.impressions); o.clk += num(x.clicks); o.cost += num(x.costMicros) / 1e6; o.conv += num(x.conversions); assets.set(id, o);
  }
  const geoIds = new Map<string, Row>();
  for (const r of (await q("SELECT segments.geo_target_region, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM geographic_view WHERE segments.date DURING LAST_30_DAYS")) ?? []) {
    const k = String((r.segments as Row).geoTargetRegion ?? ""); if (!k) continue;
    const x = r.metrics as Row, o = geoIds.get(k) ?? { k, imp: 0, clk: 0, cost: 0, conv: 0 };
    o.imp += num(x.impressions); o.clk += num(x.clicks); o.cost += num(x.costMicros) / 1e6; o.conv += num(x.conversions); geoIds.set(k, o);
  }
  const keys = [...geoIds.keys()].slice(0, 200);
  if (keys.length) for (const r of (await q(`SELECT geo_target_constant.resource_name, geo_target_constant.name FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('${keys.join("','")}')`)) ?? []) { const g = r.geoTargetConstant as Row, o = geoIds.get(String(g.resourceName)); if (o) o.k = g.name; }

  const since30 = day(30);
  const rows = dc.filter((x) => x.d >= since30).map((x) => ({ date: x.d, campaignId: x.k, campaign: names[x.k] || x.k, cost: x.cost, clicks: x.clk, impressions: x.imp, conversions: x.conv }));
  return { account: c.customer, currency, rows, report: { campaigns, adGroups, ads, assets: [...assets.values()], geo: [...geoIds.values()], dc, dg, da, net, dev, act, cnet, cdev, kw, terms: [...termIdx.values()], errors } };
}

// ---------------------------------------------------------------- manage: pause, start, budget
const resource = (c: Creds, kind: string, id: string) => `customers/${c.customer}/${kind}/${id.replace(/\D/g, "")}`;
const mutate = (c: Creds, path: string, op: unknown) => call(c, `${BASE(c.app)}/customers/${c.customer}/${path}:mutate`, { method: "POST", body: JSON.stringify({ operations: [op] }) });
/** Pause (PAUSED) or start (ENABLED) a campaign, ad group or ad. */
export async function setGoogleStatus(c: Creds, kind: "campaign" | "adGroup" | "ad", id: string, status: "ENABLED" | "PAUSED", adGroupId = "") {
  if (kind === "campaign") return mutate(c, "campaigns", { update: { resourceName: resource(c, "campaigns", id), status }, updateMask: "status" });
  if (kind === "adGroup") return mutate(c, "adGroups", { update: { resourceName: resource(c, "adGroups", id), status }, updateMask: "status" });
  return mutate(c, "adGroupAds", { update: { resourceName: `customers/${c.customer}/adGroupAds/${adGroupId.replace(/\D/g, "")}~${id.replace(/\D/g, "")}`, status }, updateMask: "status" });
}
/** Change a campaign's daily budget (in the account's currency). */
export async function setGoogleBudget(c: Creds, campaignId: string, amount: number) {
  const r = await gaql(c, `SELECT campaign.campaign_budget FROM campaign WHERE campaign.id = ${campaignId.replace(/\D/g, "")}`);
  const name = (r[0]?.campaign as Row | undefined)?.campaignBudget as string | undefined;
  if (!name) throw new Error("This campaign has no budget of its own to change.");
  return mutate(c, "campaignBudgets", { update: { resourceName: name, amountMicros: String(Math.round(amount * 1e6)) }, updateMask: "amount_micros" });
}
