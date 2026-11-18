// Ad platform sync: Meta (pulled with a System User token) and Google Ads (pushed by a Google Ads Script).
// Every row lands in ad_spend, one per day and campaign, so Analytics → Ads & ROI shows the real return.
import { one, pj, q, run, type Row } from "./db";
import { decrypt, encrypt } from "./mail";
import { randomToken } from "./pure";

export type AdsConfig = {
  meta?: { account: string; token: string; name?: string; currency?: string; lastSync?: string; lastError?: string; rows?: number };
  google?: { token: string; account?: string; currency?: string; lastSync?: string; rows?: number };
};
export const readAds = (raw: unknown): AdsConfig => pj<AdsConfig>(raw as string, {});
const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
const META_LEAD_ACTIONS = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "complete_registration", "offsite_conversion.fb_pixel_complete_registration"];

export async function saveAds(wsId: number, cfg: AdsConfig) {
  await run("UPDATE workspaces SET ads=? WHERE id=?", [JSON.stringify(cfg), wsId]);
}

/** The course an ad campaign promotes: the longest course name that appears inside the campaign name. */
export function courseFor(campaign: string, courses: string[]) {
  const c = campaign.toLowerCase();
  return courses.filter((n) => n.length >= 3 && c.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? "";
}

type AdRow = { date: string; campaignId: string; campaign: string; amount: number; clicks: number; impressions: number; leads: number };
/** Insert or refresh one row per day and campaign. Platforms revise recent numbers, so a later sync overwrites. */
async function upsert(wsId: number, source: "meta" | "google", rows: AdRow[]) {
  const courses = (await q("SELECT name FROM courses WHERE workspace_id=?", [wsId])).map((r) => r.name as string);
  const channel = source === "meta" ? "Meta (Facebook / Instagram)" : "Google Ads";
  for (const r of rows) {
    if (!/^\d{4}-\d\d-\d\d$/.test(r.date) || !(r.amount >= 0)) continue;
    await run(
      `INSERT INTO ad_spend (workspace_id, spent_on, channel, course, amount, leads, note, source, campaign, impressions, clicks, ext_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE amount=VALUES(amount), leads=VALUES(leads), impressions=VALUES(impressions), clicks=VALUES(clicks), campaign=VALUES(campaign), course=IF(course='', VALUES(course), course)`,
      [wsId, r.date, channel, courseFor(r.campaign, courses), Math.round(r.amount), r.leads, null, source, r.campaign.slice(0, 190), r.impressions, r.clicks, `${source}|${r.date}|${r.campaignId}`.slice(0, 190)],
    );
  }
  const { clearAnalyticsCache } = await import("./analytics");
  clearAnalyticsCache(wsId);
}

async function graph(path: string, token: string) {
  const res = await fetch(path.startsWith("http") ? path : `${GRAPH()}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `Meta returned ${res.status}`);
  return body;
}
export const metaAccountId = (v: string) => { const d = v.replace(/\D/g, ""); return d ? `act_${d}` : ""; };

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
    let url: string | undefined = `${GRAPH()}/${cfg.meta.account}/insights?level=campaign&time_increment=1&date_preset=last_30d&limit=500&fields=campaign_id,campaign_name,spend,impressions,clicks,actions,date_start`;
    for (let page = 0; url && page < 40; page++) {
      const body: Row = await graph(url, token);
      for (const r of body.data ?? []) {
        const leads = (r.actions ?? []).filter((x: Row) => META_LEAD_ACTIONS.includes(x.action_type)).reduce((a: number, x: Row) => Math.max(a, Number(x.value) || 0), 0);
        rows.push({ date: r.date_start, campaignId: String(r.campaign_id), campaign: String(r.campaign_name ?? ""), amount: Number(r.spend) || 0, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, leads });
      }
      url = body.paging?.next;
    }
    await upsert(wsId, "meta", rows);
    cfg.meta = { ...cfg.meta, lastSync: new Date().toISOString(), lastError: undefined, rows: rows.length };
  } catch (e) {
    cfg.meta = { ...cfg.meta, lastSync: new Date().toISOString(), lastError: String((e as Error).message).slice(0, 300) };
  }
  await saveAds(wsId, cfg);
  if (cfg.meta.lastError) throw new Error(cfg.meta.lastError);
  return rows.length;
}

/** Runs from the job loop: each connected Meta account is refreshed every 6 hours. */
export async function adsSync() {
  for (const ws of await q("SELECT id, ads FROM workspaces WHERE ads LIKE '%\"meta\"%' AND status <> 'suspended'")) {
    const m = readAds(ws.ads).meta;
    if (!m || (m.lastSync && Date.now() - Date.parse(m.lastSync) < 6 * 3600_000)) continue;
    try { await metaSync(ws.id); } catch { /* error is stored on the config and shown in the panel */ }
  }
}

/** Receives the Google Ads Script's daily post. */
export async function googleIngest(token: string, body: Row) {
  if (!/^[0-9a-f]{40}$/.test(token)) return null;
  const ws = await one("SELECT id, ads FROM workspaces WHERE ads LIKE ?", [`%${token}%`]);
  const cfg = readAds(ws?.ads);
  if (!ws || cfg.google?.token !== token) return null;
  const list = Array.isArray(body.rows) ? body.rows.slice(0, 20000) : [];
  const rows: AdRow[] = list.map((r: Row) => ({ date: String(r.date ?? ""), campaignId: String(r.campaignId ?? r.campaign ?? "").slice(0, 60), campaign: String(r.campaign ?? "").slice(0, 190),
    amount: Number(r.cost) || 0, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, leads: Math.round(Number(r.conversions) || 0) }));
  await upsert(ws.id, "google", rows);
  cfg.google = { ...cfg.google!, lastSync: new Date().toISOString(), rows: rows.length, account: String(body.account ?? "").slice(0, 40), currency: String(body.currency ?? "").slice(0, 8) };
  await saveAds(ws.id, cfg);
  return rows.length;
}

export const newGoogleToken = () => randomToken(20);
export { encrypt };

/** The script the institute pastes into Google Ads → Tools → Scripts. It posts the last 30 days of cost per campaign. */
export const googleScript = (url: string) => `// Sends Google Ads cost per campaign to your marketing panel. Schedule it Daily.
var PANEL_URL = '${url}';

function main() {
  var rows = [];
  var it = AdsApp.search(
    "SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions " +
    "FROM campaign WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0");
  while (it.hasNext()) {
    var r = it.next();
    rows.push({
      date: r.segments.date, campaignId: String(r.campaign.id), campaign: r.campaign.name,
      cost: Number(r.metrics.costMicros) / 1000000, clicks: Number(r.metrics.clicks),
      impressions: Number(r.metrics.impressions), conversions: Number(r.metrics.conversions || 0)
    });
  }
  var account = AdsApp.currentAccount();
  var res = UrlFetchApp.fetch(PANEL_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ account: account.getCustomerId(), currency: account.getCurrencyCode(), rows: rows })
  });
  Logger.log('Panel replied ' + res.getResponseCode() + ': ' + res.getContentText());
}
`;
