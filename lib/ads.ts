// Ad platform sync: Meta (pulled with a System User token) and Google Ads (pushed by a Google Ads Script).
// Every row lands in ad_spend, one per day and campaign, so Analytics → Ads & ROI shows the real return.
import { createHash } from "node:crypto";
import { one, pj, q, run, setSetting, updateWsJson, type Row } from "./db";
import { decrypt, encrypt } from "./mail";
import { attributeSales, randomToken, zoneOffsetSql } from "./pure";
import { isPlaceholderEmail } from "./appx-map";

export type AdsConfig = {
  meta?: { account: string; token: string; name?: string; currency?: string; lastSync?: string; lastError?: string; rows?: number;
    pixel?: string; capi?: boolean; capiSent?: number; capiLast?: string; capiError?: string | null;
    sync?: string[]; aud?: Record<string, { id?: string; count?: number; at?: string; error?: string }>; audSync?: string;
    via?: "facebook" | "token"; expires?: string };
  /** Token from "Continue with Facebook", waiting for your business to pick an ad account. */
  metaPending?: { token: string; expires?: string };
  /** Google Ads: via "script" (a Google Ads Script posts to the panel, token) or via "api" (Continue with Google, refresh token). */
  google?: { token?: string; via?: "script" | "api"; refresh?: string; customer?: string; login?: string; name?: string; account?: string; currency?: string; lastSync?: string; rows?: number; lastError?: string };
  /** Login with Google done; waiting for the business to pick an ad account. */
  googlePending?: { refresh: string };
};
export const readAds = (raw: unknown): AdsConfig => pj<AdsConfig>(raw as string, {});
const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
const META_SALE_ACTIONS = ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "app_custom_event.fb_mobile_purchase", "onsite_web_purchase", "onsite_conversion.purchase"];
const META_LEAD_ACTIONS = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "complete_registration", "offsite_conversion.fb_pixel_complete_registration"];

/** Saves the named parts of the ads settings (removing those that are now unset). Parts not named keep what is in the database right now, so a sync and a settings change at the same moment do not undo each other. */
export async function saveAds(wsId: number, cfg: AdsConfig, keys: (keyof AdsConfig)[]) {
  await updateWsJson<Record<string, unknown>>(wsId, "ads", (cur) => { for (const k of keys) { if (cfg[k] === undefined) delete cur[k]; else cur[k] = cfg[k]; } });
}

/** The course an ad campaign promotes: the longest course name that appears inside the campaign name. */
export function courseFor(campaign: string, courses: string[]) {
  const c = campaign.toLowerCase();
  return courses.filter((n) => n.length >= 3 && c.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? "";
}

type AdRow = { date: string; campaignId: string; campaign: string; amount: number; clicks: number; impressions: number; leads: number; sales?: number; value?: number };
/** Insert or refresh one row per day and campaign. Platforms revise recent numbers, so a later sync overwrites. */
async function upsert(wsId: number, source: "meta" | "google", rows: AdRow[]) {
  const courses = (await q("SELECT name FROM courses WHERE workspace_id=?", [wsId])).map((r) => r.name as string);
  const channel = source === "meta" ? "Meta (Facebook / Instagram)" : "Google Ads";
  for (const r of rows) {
    if (!/^\d{4}-\d\d-\d\d$/.test(r.date) || !(r.amount >= 0)) continue;
    await run(
      `INSERT INTO ad_spend (workspace_id, spent_on, channel, course, amount, leads, note, source, campaign, impressions, clicks, ext_key, platform_sales, platform_value) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE amount=VALUES(amount), leads=VALUES(leads), impressions=VALUES(impressions), clicks=VALUES(clicks), campaign=VALUES(campaign), course=IF(course='', VALUES(course), course),
       platform_sales=VALUES(platform_sales), platform_value=VALUES(platform_value)`,
      [wsId, r.date, channel, courseFor(r.campaign, courses), Math.round(r.amount), r.leads, null, source, r.campaign.slice(0, 190), r.impressions, r.clicks, `${source}|${r.date}|${r.campaignId}`.slice(0, 190), r.sales ?? null, r.value ?? null],
    );
  }
  const { clearAnalyticsCache } = await import("./analytics");
  clearAnalyticsCache(wsId, true);
}

async function graph(path: string, token: string) {
  const res = await fetch(path.startsWith("http") ? path : `${GRAPH()}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `Meta returned ${res.status}`);
  return body;
}
export const metaAccountId = (v: string) => { const d = v.replace(/\D/g, ""); return d ? `act_${d}` : ""; };

/** Ad accounts and Pixels the logged-in Facebook user can use, for the pick list after "Continue with Facebook". */
/** What a token was granted, from Meta's debug_token: asset IDs per permission. Needs the owner's app (app id|secret). */
async function grants(token: string) {
  const { metaApp } = await import("./meta-oauth");
  const app = await metaApp();
  if (!app) return {} as Record<string, string[]>;
  const res = await fetch(`${GRAPH()}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(`${app.id}|${app.secret}`)}`, { signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as Row;
  if (body.error) throw new Error(`debug_token: ${body.error.message}`);
  const out: Record<string, string[]> = {};
  for (const g of (body.data?.granular_scopes ?? []) as Row[]) out[String(g.scope)] = ((g.target_ids ?? []) as unknown[]).map(String);
  for (const sc of (body.data?.scopes ?? []) as string[]) out[sc] ??= [];
  return out;
}

/** Ad accounts and Pixels the logged-in Facebook user can use, for the pick list after "Continue with Facebook".
 *  A user token can list /me/adaccounts; a system-user token from a Business login cannot, so its granted assets are read from debug_token. */
export async function metaChoices(token: string) {
  type Acc = { id: string; name: string; currency: string; active: boolean };
  const toAcc = (a: Row): Acc => ({ id: `act_${String(a.account_id ?? a.id).replace(/^act_/, "")}`, name: String(a.name ?? a.account_id), currency: String(a.currency ?? ""), active: Number(a.account_status) === 1 });
  let accounts: Acc[] = [];
  let g: Record<string, string[]> | null = null;
  const notes: string[] = []; // shown when nothing is found, so the owner can see what Meta granted
  try { accounts = ((await graph(`/me/adaccounts?fields=name,account_id,currency,account_status&limit=100`, token)).data ?? []).map(toAcc); } catch (e) { notes.push(`List accounts: ${(e as Error).message}`); }
  if (!accounts.length) {
    try { g = await grants(token); } catch (e) { notes.push((e as Error).message); g = {}; }
    notes.push(`Meta granted: ${Object.entries(g).map(([k, v]) => `${k}${v.length ? ` (${v.length})` : ""}`).join(", ") || "nothing"}`);
    const ids = [...new Set([...(g.ads_management ?? []), ...(g.ads_read ?? [])])].slice(0, 25);
    for (const id of ids) { try { accounts.push(toAcc(await graph(`/act_${id.replace(/^act_/, "")}?fields=name,account_id,currency,account_status`, token))); } catch (e) { notes.push(`act_${id}: ${(e as Error).message}`); } }
  }
  const pixels: { id: string; name: string; account: string }[] = [];
  const add = (p: Row, where: string) => { if (!pixels.some((x) => x.id === String(p.id))) pixels.push({ id: String(p.id), name: String(p.name ?? p.id), account: where }); };
  for (const a of accounts.slice(0, 15)) {
    try { for (const p of ((await graph(`/${a.id}/adspixels?fields=name,id&limit=50`, token)).data ?? []) as Row[]) add(p, a.name); } catch { /* account without Pixel access */ }
  }
  if (!pixels.length) {
    g ??= await grants(token);
    for (const biz of (g.business_management ?? []).slice(0, 5)) {
      try { for (const p of ((await graph(`/${biz}/owned_pixels?fields=name,id&limit=50`, token)).data ?? []) as Row[]) add(p, "your business"); } catch { /* no pixel access */ }
    }
  }
  return { accounts, pixels, notes };
}

/** Checks the token can read the ad account. Returns its name and currency. */
export async function metaTest(account: string, token: string) {
  const a = await graph(`/${account}?fields=name,currency,account_status`, token);
  return { name: String(a.name ?? account), currency: String(a.currency ?? "") };
}

/** Pulls the last 30 days of spend per campaign and day. */
export async function metaSync(wsId: number) {
  const ws = await one("SELECT ads FROM workspaces WHERE id=?", [wsId]);
  const cfg = readAds(ws?.ads);
  if (!cfg.meta) return 0;
  const token = decrypt(cfg.meta.token);
  const rows: AdRow[] = [];
  try {
    let url: string | undefined = `${GRAPH()}/${cfg.meta.account}/insights?level=campaign&time_increment=1&date_preset=last_30d&limit=500&fields=campaign_id,campaign_name,spend,impressions,clicks,actions,action_values,date_start`;
    for (let page = 0; url && page < 40; page++) {
      const body: Row = await graph(url, token);
      for (const r of body.data ?? []) {
        const leads = (r.actions ?? []).filter((x: Row) => META_LEAD_ACTIONS.includes(x.action_type)).reduce((a: number, x: Row) => Math.max(a, Number(x.value) || 0), 0);
        // Meta repeats one purchase under several action types, so take the largest, never the sum.
        const top = (list: Row[] | undefined) => (list ?? []).filter((x) => META_SALE_ACTIONS.includes(x.action_type)).reduce((a, x) => Math.max(a, Number(x.value) || 0), 0);
        rows.push({ date: r.date_start, campaignId: String(r.campaign_id), campaign: String(r.campaign_name ?? ""), amount: Number(r.spend) || 0, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, leads, sales: top(r.actions), value: Math.round(top(r.action_values)) });
      }
      url = body.paging?.next;
    }
    await upsert(wsId, "meta", rows);
    cfg.meta = { ...cfg.meta, lastSync: new Date().toISOString(), lastError: undefined, rows: rows.length };
  } catch (e) {
    cfg.meta = { ...cfg.meta, lastSync: new Date().toISOString(), lastError: String((e as Error).message).slice(0, 300) };
  }
  await saveAds(wsId, cfg, ["meta"]);
  if (cfg.meta.lastError) throw new Error(cfg.meta.lastError);
  return rows.length;
}

/** Runs from the job loop: each connected Meta account is refreshed every hour. */
export async function adsSync() {
  for (const ws of await q("SELECT id, ads FROM workspaces WHERE ads LIKE '%\"refresh\"%' AND status <> 'suspended'")) {
    const g = readAds(ws.ads).google;
    if (g?.via === "api" && (!g.lastSync || Date.now() - Date.parse(g.lastSync) >= 30 * 60_000)) { try { await googleApiSync(ws.id); } catch { /* the reason is stored on the connection and shown in the panel */ } }
  }
  for (const ws of await q("SELECT id, ads FROM workspaces WHERE ads LIKE '%\"meta\"%' AND status <> 'suspended'")) {
    const m = readAds(ws.ads).meta;
    if (!m) continue;
    if (!m.lastSync || Date.now() - Date.parse(m.lastSync) >= 3600_000) { try { await metaSync(ws.id); } catch { /* stored on the config and shown in the panel */ } }
    // Audiences once a day.
    if (m.sync?.length && (!m.audSync || Date.now() - Date.parse(m.audSync) >= 24 * 3600_000)) { try { await metaAudienceSync(ws.id); } catch { /* per-audience errors are stored */ } }
  }
}

/** Receives the Google Ads Script's daily post. */
export async function googleIngest(token: string, body: Row) {
  if (!/^[0-9a-f]{40}$/.test(token)) return null;
  const ws = await one("SELECT id, ads FROM workspaces WHERE gads_token=?", [token]);
  const cfg = readAds(ws?.ads);
  if (!ws || cfg.google?.token !== token) return null;
  const rows = await googleApply(ws.id, cfg, body);
  return rows;
}

/** Stores one Google Ads report, however it arrived (script post or API pull): daily spend rows for ROI, the full report for the Google Ads pages. */
async function googleApply(wsId: number, cfg: AdsConfig, body: Row) {
  const ws = { id: wsId };
  const list = Array.isArray(body.rows) ? body.rows.slice(0, 20000) : [];
  const rows: AdRow[] = list.map((r: Row) => ({ date: String(r.date ?? ""), campaignId: String(r.campaignId ?? r.campaign ?? "").slice(0, 60), campaign: String(r.campaign ?? "").slice(0, 190),
    amount: Number(r.cost) || 0, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, leads: Math.round(Number(r.conversions) || 0) }));
  await upsert(ws.id, "google", rows);
  cfg.google = { ...cfg.google!, lastSync: new Date().toISOString(), lastError: undefined, rows: rows.length, account: String(body.account ?? "").slice(0, 40), currency: String(body.currency ?? "").slice(0, 8) };
  // The full report from the new script; an older script sends only rows and keeps the previous report.
  if (body.report && typeof body.report === "object") {
    const { cleanReport } = await import("./google-report");
    await setSetting(`gads:${ws.id}`, cleanReport(body.report as Row, cfg.google.account ?? "", cfg.google.currency ?? ""));
  }
  await saveAds(ws.id, cfg, ["google"]);
  return rows.length;
}

/** Pulls the full report with the Google Ads API (account connected with "Continue with Google"). Called hourly and by Refresh now. */
export async function googleApiSync(wsId: number) {
  const { googleApp, fetchReport } = await import("./google-api");
  const w = await one("SELECT ads FROM workspaces WHERE id=?", [wsId]), cfg = readAds(w?.ads), g = cfg.google;
  if (!g || g.via !== "api" || !g.refresh || !g.customer) throw new Error("Google Ads is not connected.");
  const app = await googleApp();
  if (!app) throw new Error("Google Ads login is not set up on this platform yet.");
  try {
    const body = await fetchReport({ app, refresh: decrypt(g.refresh), customer: g.customer, login: g.login || app.loginCustomerId });
    const rows = await googleApply(wsId, cfg, body);
    return rows;
  } catch (e) {
    cfg.google = { ...g, lastError: (e as Error).message.slice(0, 300) };
    await saveAds(wsId, cfg, ["google"]);
    throw e;
  }
}

export const newGoogleToken = () => randomToken(20);

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "UGX", "XAF", "XOF", "PYG", "RWF"]);
/** Pause or start a Meta campaign, ad set or ad, or change a daily budget. The item must belong to the connected ad account. */
export async function metaManage(wsId: number, op: { id: string; status?: "ACTIVE" | "PAUSED"; dailyBudget?: number }) {
  const w = await one("SELECT ads FROM workspaces WHERE id=?", [wsId]), m = readAds(w?.ads).meta;
  if (!m) throw new Error("Connect Meta first.");
  const token = decrypt(m.token), id = op.id.replace(/\D/g, "");
  if (!id) throw new Error("Choose a campaign, ad set or ad.");
  const info = (await graph(`/${id}?fields=account_id`, token)) as Row;
  if (String(info.account_id) !== m.account.replace(/^act_/, "")) throw new Error("This item is not in the connected ad account.");
  const body: Row = {};
  if (op.status) body.status = op.status;
  if (op.dailyBudget != null) {
    if (!(op.dailyBudget > 0)) throw new Error("Enter a daily budget above zero.");
    body.daily_budget = String(Math.round(op.dailyBudget * (ZERO_DECIMAL.has(m.currency ?? "") ? 1 : 100)));
  }
  await graphPost(`/${id}`, token, body);
}
export { encrypt };

/** The script your business pastes into Google Ads → Tools → Scripts: the full report (campaigns, ad groups, ads, assets, networks, devices, conversions). */
export { googleScriptV2 as googleScript } from "./google-report";

// ---------------------------------------------------------------- Meta Conversions API and audiences
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
// A phone-only student's placeholder address is no email: never sent to Meta (Conversions API or audiences).
const hashEmail = (e: string) => (e && !isPlaceholderEmail(e) ? sha(e.trim().toLowerCase()) : "");
const hashPhone = (p: string) => { const d = (p || "").replace(/\D/g, "").replace(/^0+/, ""); return d.length >= 10 ? sha(d.length === 10 ? `91${d}` : d) : ""; };
async function graphPost(path: string, token: string, body: unknown) {
  const res = await fetch(`${GRAPH()}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const out = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok || out.error) throw new Error(out.error?.error_user_msg || out.error?.message || `Meta returned ${res.status}`);
  return out;
}

/** Which Appx events become which Meta standard events. Purchases teach Meta who buys; leads and checkouts help it find more people like them. */
const CAPI_EVENTS: Record<string, string> = { purchase: "Purchase", signup: "CompleteRegistration", "demo-lead": "Lead", contact: "Lead", "payment-cancelled": "InitiateCheckout" };

/** Queues one Conversions API event for an Appx webhook, when your business switched it on. Never blocks or fails the webhook. */
export async function queueMetaEvent(ws: Row, event: string, d: { email: string; phone: string; name: string; amount: number; course: string; txn: string }, raw: string) {
  const name = CAPI_EVENTS[event], m = readAds(ws.ads).meta;
  if (!name || !m?.capi || !m.pixel || (!d.email && !d.phone)) return;
  const eventId = `${event}-${d.txn || sha(raw).slice(0, 24)}`;
  const { enqueue } = await import("./jobs");
  await enqueue("meta.event", { wsId: ws.id, event: name, eventId, time: Math.floor(Date.now() / 1000), em: hashEmail(d.email), ph: hashPhone(d.phone), fn: d.name ? sha(d.name.split(" ")[0].toLowerCase()) : "", value: d.amount || 0, course: d.course }, { wsId: ws.id, dedupe: `capi:${ws.id}:${eventId}`.slice(0, 120) });
}

/** Job handler: sends one event. Meta also de-duplicates by event_id, so a retry never counts twice. */
export async function sendMetaEvent(p: Row) {
  const ws = await one("SELECT ads FROM workspaces WHERE id=?", [p.wsId]);
  const cfg = readAds(ws?.ads), m = cfg.meta;
  if (!m?.capi || !m.pixel) return;
  const user_data: Row = {};
  if (p.em) user_data.em = [p.em];
  if (p.ph) user_data.ph = [p.ph];
  if (p.fn) user_data.fn = [p.fn];
  const custom_data: Row = { content_name: p.course || undefined, content_type: "product" };
  if (p.event === "Purchase" || p.event === "InitiateCheckout") Object.assign(custom_data, { currency: "INR", value: Number(p.value) || 0 });
  try {
    await graphPost(`/${m.pixel}/events`, decrypt(m.token), { data: [{ event_name: p.event, event_time: p.time, event_id: p.eventId, action_source: "system_generated", user_data, custom_data }] });
    await run("UPDATE workspaces SET ads = JSON_SET(ads, '$.meta.capiSent', COALESCE(JSON_VALUE(ads, '$.meta.capiSent'), 0) + 1, '$.meta.capiLast', ?, '$.meta.capiError', NULL) WHERE id=?", [new Date().toISOString(), p.wsId]);
  } catch (e) {
    await run("UPDATE workspaces SET ads = JSON_SET(ads, '$.meta.capiError', ?) WHERE id=?", [String((e as Error).message).slice(0, 300), p.wsId]);
    throw e; // retried by the job queue
  }
}

/** Panel audiences that can be copied to Meta, with what each is for in ads. */
export const META_AUDIENCES: Record<string, string> = {
  hot_score_not_bought: "Retarget: most likely to buy soon",
  signup_not_bought: "Retarget: signed up in the app, not bought",
  cancelled_not_bought: "Retarget: started paying, stopped",
  demo_not_bought: "Retarget: took a demo, not bought",
  buyers: "Exclude from prospecting ads (already paid) and base for lookalikes",
};

/** Replaces each chosen Meta Custom Audience with the panel audience's current members (hashed email and phone). */
export async function metaAudienceSync(wsId: number) {
  const ws = await one("SELECT name, ads FROM workspaces WHERE id=?", [wsId]);
  const cfg = readAds(ws?.ads), m = cfg.meta;
  if (!m?.sync?.length) return {};
  const token = decrypt(m.token);
  const { leadWhere, SMART_SEGMENTS } = await import("./domain");
  const aud = { ...(m.aud ?? {}) };
  for (const key of m.sync.filter((k) => META_AUDIENCES[k] && SMART_SEGMENTS[k])) {
    const { where, params } = leadWhere(wsId, { smart: key });
    const people = await q(`SELECT l.email, l.phone FROM leads l WHERE ${where} AND l.unsubscribed_at IS NULL LIMIT 200000`, params);
    const data = people.map((r) => [hashEmail(String(r.email)), hashPhone(String(r.phone ?? ""))]).filter(([e, p]) => e || p);
    try {
      let id = aud[key]?.id;
      if (!id) {
        const made = await graphPost(`/${m.account}/customaudiences`, token, { name: `${ws?.name}: ${SMART_SEGMENTS[key].label}`.slice(0, 200), subtype: "CUSTOM", customer_file_source: "USER_PROVIDED_ONLY", description: `Synced daily from your marketing panel. ${META_AUDIENCES[key]}` });
        id = String(made.id);
      }
      const sessionId = Math.floor(Math.random() * 1e15), size = 10_000, batches = Math.max(1, Math.ceil(data.length / size));
      for (let i = 0; i < batches; i++) {
        await graphPost(`/${id}/usersreplace`, token, { session: { session_id: sessionId, batch_seq: i + 1, last_batch_flag: i === batches - 1, estimated_num_total: data.length }, payload: { schema: ["EMAIL_SHA256", "PHONE_SHA256"], data: data.slice(i * size, (i + 1) * size) } });
      }
      aud[key] = { id, count: data.length, at: new Date().toISOString() };
    } catch (e) {
      aud[key] = { ...aud[key], error: String((e as Error).message).slice(0, 300), at: new Date().toISOString() };
    }
  }
  await updateWsJson<AdsConfig>(wsId, "ads", (cur) => { if (cur.meta) { cur.meta.aud = aud; cur.meta.audSync = new Date().toISOString(); } });
  return aud;
}

/** Per campaign for the last `days`: spend, what the platform claims, and what the app really recorded. */
export async function campaignResults(wsId: number, tz: string, days = 30) {
  const runs = await q(`SELECT source, channel, campaign, course, DATE_FORMAT(spent_on, '%Y-%m-%d') day, amount, clicks, leads, platform_sales, platform_value
    FROM ad_spend WHERE workspace_id=? AND source IN ('meta','google') AND spent_on > DATE_SUB(CURDATE(), INTERVAL ? DAY)`, [wsId, days]);
  const sales = await q(`SELECT c.name course, DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', ${zoneOffsetSql(tz, "e.created_at", new Date(Date.now() - (days + 3) * 86400000), new Date())}), '%Y-%m-%d') day, COUNT(*) n, COALESCE(SUM(e.amount),0) amount
    FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.workspace_id=? AND e.amount > 0 AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY) GROUP BY course, day`, [wsId, days + 2]);
  const key = (r: Row) => `${r.source}|${r.campaign}`;
  const credit = attributeSales(runs.map((r) => ({ key: key(r), course: String(r.course ?? ""), day: String(r.day), spend: Number(r.amount) })), sales.map((r) => ({ course: String(r.course), day: String(r.day), n: Number(r.n), amount: Number(r.amount) })));
  // Exact: students who arrived through a link tagged utm_campaign=<campaign name>, and what they bought afterwards.
  const tagged = await q(`SELECT LOWER(JSON_UNQUOTE(JSON_EXTRACT(l.utm, '$.utm_campaign'))) c, COUNT(DISTINCT l.id) leads, COUNT(DISTINCT e.lead_id) buyers, COALESCE(SUM(e.amount),0) revenue
    FROM leads l LEFT JOIN enrollments e ON e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.created_at >= l.created_at AND e.amount > 0
    WHERE l.workspace_id=? AND l.utm LIKE '%utm_campaign%' AND l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY) GROUP BY c`, [wsId, days + 30]);
  const byTag = new Map(tagged.map((t) => [String(t.c ?? ""), t]));
  const out = new Map<string, { campaign: string; platform: string; course: string; spend: number; clicks: number; leads: number; claimed: number; claimedValue: number; appSales: number; appRevenue: number; tagLeads: number; tagBuyers: number; tagRevenue: number; last: string }>();
  for (const r of runs) {
    const k = key(r);
    const o = out.get(k) ?? { campaign: String(r.campaign), platform: r.source === "meta" ? "Meta" : "Google", course: String(r.course ?? ""), spend: 0, clicks: 0, leads: 0, claimed: 0, claimedValue: 0, appSales: 0, appRevenue: 0, tagLeads: 0, tagBuyers: 0, tagRevenue: 0, last: "" };
    o.spend += Number(r.amount); o.clicks += Number(r.clicks ?? 0); o.leads += Number(r.leads ?? 0); o.claimed += Number(r.platform_sales ?? 0); o.claimedValue += Number(r.platform_value ?? 0);
    if (String(r.day) > o.last) o.last = String(r.day);
    out.set(k, o);
  }
  for (const [k, o] of out) {
    o.appSales = credit[k]?.sales ?? 0; o.appRevenue = credit[k]?.revenue ?? 0;
    const t = byTag.get(o.campaign.toLowerCase());
    if (t) { o.tagLeads = Number(t.leads); o.tagBuyers = Number(t.buyers); o.tagRevenue = Number(t.revenue); }
  }
  return [...out.values()].sort((a, b) => b.spend - a.spend);
}
