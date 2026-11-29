// Live Meta report: asks the Graph API on demand (cached 10 minutes per workspace and question), so nothing extra is stored.
import { decrypt } from "./mail";
import { campaignResults, readAds } from "./ads";
import { q } from "./db";
import { courseKind, purchaseOrigin, toLocalInput, zoneOffsetSql, type PurchaseOrigin } from "./pure";
import { metaNumbers, periodRange, todayIn, type AdPeriod, type MetaNumbers } from "./pure";

const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
const FIELDS = "spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,action_values,video_thruplay_watched_actions";
type Row = Record<string, unknown>;
const cache = new Map<string, { at: number; data: unknown }>();

async function get(path: string, token: string): Promise<Row> {
  const res = await fetch(`${GRAPH()}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25_000) });
  const body = (await res.json().catch(() => ({}))) as Row & { error?: { message?: string } };
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `Meta returned ${res.status}`);
  return body;
}
async function cached<T>(key: string, fresh: boolean, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < 5 * 60_000) return hit.data as T;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return data;
}

/** Forget what was read for this workspace, so a pause or budget change shows at once. */
export function clearMetaCache(wsId: number) { for (const k of [...cache.keys()]) if (k.startsWith(`${wsId}|`) || k.startsWith(`c|${wsId}|`)) cache.delete(k); }

export type Period = AdPeriod;
export type Slice = MetaNumbers & { label: string };
export type CampaignLine = MetaNumbers & { id: string; name: string; status: string; own: string; daily: boolean; objective: string; budget: number; before: MetaNumbers };
export type AdSetLine = MetaNumbers & { id: string; name: string; campaign: string; campaignId: string; status: string; own: string; daily: boolean; goal: string; budget: number };
export type AdLine = MetaNumbers & { id: string; name: string; adset: string; adsetId: string; campaign: string; campaignId: string; status: string; own: string; thumb: string;
  image: string; video: boolean; preview: string; title: string; text: string };
export type LiveReport = {
  account: string; currency: string; fetchedAt: string; since: string; until: string; prevSince: string; prevUntil: string;
  now: MetaNumbers; before: MetaNumbers; daily: (MetaNumbers & { date: string })[];
  ads: AdLine[]; adsets: AdSetLine[]; campaigns: CampaignLine[];
  /** Campaigns switched on that spent nothing today or in the last 3 days, and why the account may be blocked. */
  stalled: { id: string; name: string }[]; accountIssue: string; age: Slice[]; region: Slice[]; placement: Slice[]; platform: Slice[]; device: Slice[]; hours: Slice[];
};

// Meta's ad account states other than 1 (active), in plain words.
const ACCOUNT_STATUS: Record<number, string> = {
  2: "The ad account is disabled by Meta.", 3: "The ad account has an unpaid balance: Meta stops the ads until it is paid.",
  7: "The ad account is under Meta's risk review.", 8: "A payment is pending settlement.", 9: "The ad account is in a payment grace period.", 101: "The ad account is closed.",
};
const range = (since: string, until: string) => `&time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`;
const insights = async (account: string, token: string, when: string, extra = "", fields = FIELDS) =>
  ((await get(`/${account}/insights?fields=${fields}${when}&limit=500${extra}`, token)).data ?? []) as Row[];
const list = (account: string, token: string, edge: string, fields: string) =>
  get(`/${account}/${edge}?fields=${fields}&limit=500`, token).then((b) => (b.data ?? []) as Row[]).catch(() => [] as Row[]);
const one = (rows: Row[]) => metaNumbers(rows[0] ?? {});
const slices = (rows: Row[], label: (r: Row) => string) =>
  rows.map((r) => ({ ...metaNumbers(r), label: label(r) })).filter((s) => s.spend > 0 || s.clicks > 0).sort((a, b) => b.spend - a.spend);
const title = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const pretty = (o: string) => o.replace(/^OUTCOME_/, "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (x) => x.toUpperCase());
const budget = (r: Row | undefined) => (Number(r?.daily_budget) || Number(r?.lifetime_budget) || 0) / 100;

/** Everything the Meta Ads pages show for one period, with the equal period before it. Throws Meta's own message when the token or account fails. */
export async function liveReport(wsId: number, adsRaw: unknown, period: Period, fresh = false, tz = "Asia/Kolkata"): Promise<LiveReport | null> {
  const m = readAds(adsRaw).meta;
  if (!m) return null;
  const token = decrypt(m.token), acc = m.account;
  const pr = periodRange(period, todayIn(tz)), R = range(pr.since, pr.until), P = range(pr.prevSince, pr.prevUntil);
  return cached(`${wsId}|${acc}|${pr.since}|${pr.until}`, fresh, async () => {
    const [now, prev, daily, adRows, adMeta, setRows, setMeta, campRows, campPrev, campMeta, recent, todayRows, accInfo, age, region, placement, device, hours] = await Promise.all([
      insights(acc, token, R), insights(acc, token, P), insights(acc, token, R, "&time_increment=1", `${FIELDS},date_start`),
      insights(acc, token, R, "&level=ad", `${FIELDS},ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name`),
      list(acc, token, "ads", "name,effective_status,status,adset_id,campaign_id,preview_shareable_link,creative{thumbnail_url,image_url,object_type,video_id,title,body}"),
      insights(acc, token, R, "&level=adset", `${FIELDS},adset_id,adset_name,campaign_id,campaign_name`),
      list(acc, token, "adsets", "name,effective_status,status,campaign_id,daily_budget,lifetime_budget,optimization_goal"),
      insights(acc, token, R, "&level=campaign", `${FIELDS},campaign_id,campaign_name`),
      insights(acc, token, P, "&level=campaign", `${FIELDS},campaign_id`).catch(() => [] as Row[]),
      list(acc, token, "campaigns", "name,effective_status,status,objective,daily_budget,lifetime_budget"),
      insights(acc, token, "&date_preset=last_3d", "&level=campaign", "spend,campaign_id").catch(() => null),
      insights(acc, token, "&date_preset=today", "&level=campaign", "spend,campaign_id").catch(() => null),
      get(`/${acc}?fields=account_status,disable_reason`, token).catch(() => ({} as Row)),
      insights(acc, token, R, "&breakdowns=age,gender"),
      insights(acc, token, R, "&breakdowns=region"),
      insights(acc, token, R, "&breakdowns=publisher_platform,platform_position"),
      insights(acc, token, R, "&breakdowns=device_platform"),
      insights(acc, token, R, "&breakdowns=hourly_stats_aggregated_by_advertiser_time_zone"),
    ]);
    const cm = new Map(campMeta.map((c) => [String(c.id), c]));
    const cname = (id: unknown) => String(cm.get(String(id))?.name ?? "");

    // Campaigns: every one Meta lists (active, paused, ended...) plus any that delivered, with the period before for comparison.
    const prevBy = new Map(campPrev.map((r) => [String(r.campaign_id), metaNumbers(r)]));
    const delivered = new Map(campRows.map((r) => [String(r.campaign_id), r]));
    const campIds = new Set([...campMeta.map((c) => String(c.id)), ...delivered.keys()]);
    const campaigns: CampaignLine[] = [...campIds].map((id) => {
      const c = cm.get(id), r = delivered.get(id);
      return { ...metaNumbers(r ?? {}), id, name: String(r?.campaign_name ?? c?.name ?? ""), status: String(c?.effective_status ?? ""), own: String(c?.status ?? ""), daily: Number(c?.daily_budget) > 0, objective: pretty(String(c?.objective ?? "")), budget: budget(c), before: prevBy.get(id) ?? metaNumbers({}) };
    }).sort((x, y) => y.spend - x.spend || (x.status === "ACTIVE" ? -1 : 1));

    const sm = new Map(setMeta.map((a) => [String(a.id), a]));
    const setDel = new Map(setRows.map((r) => [String(r.adset_id), r]));
    const adsets: AdSetLine[] = [...new Set([...setMeta.map((a) => String(a.id)), ...setDel.keys()])].map((id) => {
      const a = sm.get(id), r = setDel.get(id), campaignId = String(r?.campaign_id ?? a?.campaign_id ?? "");
      return { ...metaNumbers(r ?? {}), id, name: String(r?.adset_name ?? a?.name ?? ""), campaignId, campaign: String(r?.campaign_name ?? cname(campaignId)), status: String(a?.effective_status ?? ""), own: String(a?.status ?? ""), daily: Number(a?.daily_budget) > 0, goal: pretty(String(a?.optimization_goal ?? "")), budget: budget(a) };
    }).sort((x, y) => y.spend - x.spend);

    const am = new Map(adMeta.map((a) => [String(a.id), a]));
    const adDel = new Map(adRows.map((r) => [String(r.ad_id), r]));
    const ads: AdLine[] = [...new Set([...adMeta.map((a) => String(a.id)), ...adDel.keys()])].map((id) => {
      const a = am.get(id), r = adDel.get(id), cr = (a?.creative ?? {}) as Row;
      const adsetId = String(r?.adset_id ?? a?.adset_id ?? ""), campaignId = String(r?.campaign_id ?? a?.campaign_id ?? "");
      return { ...metaNumbers(r ?? {}), id, name: String(r?.ad_name ?? a?.name ?? ""), adsetId, adset: String(r?.adset_name ?? sm.get(adsetId)?.name ?? ""), campaignId, campaign: String(r?.campaign_name ?? cname(campaignId)),
        status: String(a?.effective_status ?? ""), own: String(a?.status ?? ""), thumb: String(cr.thumbnail_url ?? ""), image: String(cr.image_url ?? cr.thumbnail_url ?? ""),
        video: Boolean(cr.video_id) || String(cr.object_type ?? "") === "VIDEO", preview: String(a?.preview_shareable_link ?? ""), title: String(cr.title ?? ""), text: String(cr.body ?? "") };
    }).sort((x, y) => y.spend - x.spend);

    // Switched on but not spending. Skipped when Meta did not answer, so a failed call never raises a false alarm.
    const spent = new Set([...(recent ?? []), ...(todayRows ?? [])].filter((x) => Number(x.spend) > 0).map((x) => String(x.campaign_id)));
    const stalled = recent && todayRows ? campMeta.filter((c) => String(c.effective_status) === "ACTIVE" && !spent.has(String(c.id))).map((c) => ({ id: String(c.id), name: String(c.name ?? "") })) : [];
    const placements = slices(placement, (r) => `${title(String(r.publisher_platform ?? ""))} · ${title(String(r.platform_position ?? ""))}`);
    const platform = new Map<string, Row[]>();
    for (const r of placement) { const k = title(String(r.publisher_platform ?? "Unknown")); platform.set(k, [...(platform.get(k) ?? []), r]); }
    return {
      account: m.name ?? acc, currency: m.currency ?? "INR", fetchedAt: new Date().toISOString(), ...pr,
      now: one(now), before: one(prev), daily: daily.map((r) => ({ ...metaNumbers(r), date: String(r.date_start) })).sort((a, b) => a.date.localeCompare(b.date)),
      ads, adsets, campaigns, stalled, accountIssue: ACCOUNT_STATUS[Number(accInfo.account_status)] ?? "",
      age: slices(age, (r) => `${r.age} · ${r.gender === "male" ? "Men" : r.gender === "female" ? "Women" : "Unknown"}`),
      region: slices(region, (r) => String(r.region ?? "Unknown")),
      placement: placements,
      // Facebook, Instagram, Messenger, Audience Network: summed from the placement rows (numbers add up; ratios recomputed).
      platform: [...platform].map(([label, rows]) => ({ ...metaNumbers(sumRows(rows)), label })).filter((x) => x.spend > 0 || x.clicks > 0).sort((a, b) => b.spend - a.spend),
      device: slices(device, (r) => title(String(r.device_platform ?? "Unknown"))),
      hours: slices(hours, (r) => String(r.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 5)).sort((a, b) => a.label.localeCompare(b.label)),
    };
  });
}

/** Adds raw insight rows: plain counts and every action type, so metaNumbers can read the total. Reach is summed (an over-count across platforms). */
function sumRows(rows: Row[]): Row {
  const out: Row = {}, acts = (k: string) => { const m = new Map<string, number>(); for (const r of rows) for (const a of (r[k] as Row[] | undefined) ?? []) m.set(String(a.action_type), (m.get(String(a.action_type)) ?? 0) + (Number(a.value) || 0)); return [...m].map(([action_type, value]) => ({ action_type, value })); };
  for (const k of ["spend", "impressions", "reach", "clicks", "inline_link_clicks"]) out[k] = rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  for (const k of ["actions", "action_values", "video_thruplay_watched_actions"]) out[k] = acts(k);
  return out;
}

/** Purchases your app recorded in the same window Meta uses (last_7d and last_30d end yesterday), plus each Meta
 *  campaign's share of them (credited by course and day, see attributeSales). */
export async function appPurchases(wsId: number, tz: string, period: Period, onlyKind = "") {
  const pr = periodRange(period, todayIn(tz)), from = pr.since, to = pr.until;
  const buyOffset = zoneOffsetSql(tz, "e.created_at", new Date(+new Date(from) - 86400000), new Date(+new Date(to) + 86400000));
  const rows = await q(`SELECT e.amount, l.source, JSON_UNQUOTE(JSON_EXTRACT(l.utm, '$.utm_source')) utm, JSON_UNQUOTE(JSON_EXTRACT(l.utm, '$.utm_campaign')) utmc, l.email, c.name course, c.kind ckind,
      l.created_at signup_at, DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', ${buyOffset}), '%Y-%m-%d') buy, e.created_at at
    FROM enrollments e JOIN leads l ON l.id=e.lead_id LEFT JOIN courses c ON c.id=e.course_id
    WHERE e.workspace_id=? AND e.amount > 0 AND DATE(CONVERT_TZ(e.created_at, '+00:00', ${buyOffset})) BETWEEN ? AND ? ORDER BY e.created_at DESC`, [wsId, from, to]);
  // Days any Meta or Google ad spent money, back far enough to cover a 30-day signup-to-purchase gap.
  // A day counts only when ads really ran (₹100+ that day), so a few rupees of leftover spend doesn't claim organic signups.
  const adDays = new Set((await q(`SELECT DATE_FORMAT(spent_on, '%Y-%m-%d') d FROM ad_spend WHERE workspace_id=? AND source IN ('meta','google')
    AND spent_on >= DATE_SUB(?, INTERVAL 31 DAY) GROUP BY spent_on HAVING SUM(amount) >= 100`, [wsId, from])).map((x) => String(x.d)));
  const split: Record<PurchaseOrigin, { n: number; amount: number }> = { tracked: { n: 0, amount: 0 }, likely: { n: 0, amount: 0 }, general: { n: 0, amount: 0 } };
  const daily = new Map<string, Record<PurchaseOrigin, number>>(), courses = new Map<string, { n: number; amount: number; ads: number }>();
  const kinds = new Map<string, { n: number; amount: number; ads: number }>(), utms = new Map<string, { n: number; amount: number }>(), lag = [0, 0, 0, 0, 0];
  const dayNo = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
  const list = rows.filter((x) => !onlyKind || courseKind(String(x.course ?? ""), x.ckind) === onlyKind).map((x) => {
    const signup = toLocalInput(x.signup_at as Date, tz).slice(0, 10);
    const origin = purchaseOrigin({ source: String(x.source ?? ""), utmSource: x.utm ? String(x.utm) : "", signupDay: signup, buyDay: String(x.buy) }, adDays);
    const amount = Number(x.amount), fromAds = origin !== "general", course = String(x.course ?? "") || "Not set", kind = courseKind(String(x.course ?? ""), x.ckind);
    split[origin].n++; split[origin].amount += amount;
    const d = daily.get(String(x.buy)) ?? { tracked: 0, likely: 0, general: 0 }; d[origin] += amount; daily.set(String(x.buy), d);
    const c = courses.get(course) ?? { n: 0, amount: 0, ads: 0 }; c.n++; c.amount += amount; if (fromAds) c.ads++; courses.set(course, c);
    const k = kinds.get(kind) ?? { n: 0, amount: 0, ads: 0 }; k.n++; k.amount += amount; if (fromAds) k.ads++; kinds.set(kind, k);
    if (origin === "tracked" && x.utmc) { const u = utms.get(String(x.utmc)) ?? { n: 0, amount: 0 }; u.n++; u.amount += amount; utms.set(String(x.utmc), u); }
    if (fromAds) { const gap = Math.max(0, dayNo(String(x.buy)) - dayNo(signup)); lag[gap === 0 ? 0 : gap <= 2 ? 1 : gap <= 7 ? 2 : gap <= 30 ? 3 : 4]++; }
    return { origin, amount, email: String(x.email ?? ""), course: String(x.course ?? ""), kind, at: x.at as Date, signup };
  });
  const r = { n: list.length, amount: list.reduce((a, x) => a + x.amount, 0) };
  const days = Math.round((Date.now() - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  const byCampaign = new Map((await campaignResults(wsId, tz, days)).filter((c) => c.platform === "Meta").map((c) => [c.campaign.toLowerCase(), c]));
  const top = <T extends { amount: number }>(m: Map<string, T>, k = 10) => [...m].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.amount - a.amount).slice(0, k);
  return {
    n: r.n, amount: r.amount, byCampaign, split, list: list.slice(0, 200),
    daily: [...daily].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, v]) => ({ day, ...v })),
    courses: top(courses), kinds: top(kinds), utms: top(utms, 8),
    lag: [["Same day", lag[0]], ["1 to 2 days", lag[1]], ["3 to 7 days", lag[2]], ["8 to 30 days", lag[3]], ["Over 30 days", lag[4]]] as [string, number][],
  };
}

// Counters that only repeat others (net likes, unlikes, blocks), left out of the results list.
const NOISE = /post_net_|post_un(like|save)|messaging_block|^omni_custom$|post_interaction_net/;

export type CampaignDetail = {
  daily: (MetaNumbers & { date: string })[]; placement: Slice[]; platform: Slice[]; region: Slice[]; age: Slice[]; device: Slice[]; hours: Slice[];
  /** Per ad: where it ran (app · position), best first. */
  adPlaces: Record<string, Slice[]>;
  /** Every action Meta counted for this campaign (purchase, install, lead...), with value where Meta has one. */
  actions: { type: string; n: number; value: number }[];
};

/** One campaign's own breakdowns for the period: day by day, placements, where each ad ran, places, ages, devices, hours. */
export async function campaignDetail(wsId: number, adsRaw: unknown, period: Period, campaignId: string, fresh = false, tz = "Asia/Kolkata"): Promise<CampaignDetail | null> {
  const m = readAds(adsRaw).meta;
  if (!m || !/^\d{5,25}$/.test(campaignId)) return null;
  const token = decrypt(m.token);
  const pr = periodRange(period, todayIn(tz)), R = range(pr.since, pr.until);
  return cached(`c|${wsId}|${campaignId}|${pr.since}|${pr.until}`, fresh, async () => {
    const ins = (extra: string, fields = FIELDS) => insights(campaignId, token, R, extra, fields).catch(() => [] as Row[]);
    const [total, daily, placement, adPlace, region, age, device, hours] = await Promise.all([
      ins(""), ins("&time_increment=1", `${FIELDS},date_start`), ins("&breakdowns=publisher_platform,platform_position"),
      ins("&level=ad&breakdowns=publisher_platform,platform_position", `${FIELDS},ad_id`), ins("&breakdowns=region"), ins("&breakdowns=age,gender"),
      ins("&breakdowns=device_platform"), ins("&breakdowns=hourly_stats_aggregated_by_advertiser_time_zone"),
    ]);
    const place = (r: Row) => `${title(String(r.publisher_platform ?? ""))} · ${title(String(r.platform_position ?? ""))}`;
    const platform = new Map<string, Row[]>();
    for (const r of placement) { const k = title(String(r.publisher_platform ?? "Unknown")); platform.set(k, [...(platform.get(k) ?? []), r]); }
    const byAd = new Map<string, Row[]>();
    for (const r of adPlace) byAd.set(String(r.ad_id), [...(byAd.get(String(r.ad_id)) ?? []), r]);
    const t = total[0] ?? {}, vals = new Map(((t.action_values as Row[] | undefined) ?? []).map((a) => [String(a.action_type), Number(a.value) || 0]));
    return {
      daily: daily.map((r) => ({ ...metaNumbers(r), date: String(r.date_start) })).sort((a, b) => a.date.localeCompare(b.date)),
      placement: slices(placement, place),
      platform: [...platform].map(([label, rows]) => ({ ...metaNumbers(sumRows(rows)), label })).filter((x) => x.spend > 0 || x.clicks > 0).sort((a, b) => b.spend - a.spend),
      region: slices(region, (r) => String(r.region ?? "Unknown")),
      age: slices(age, (r) => `${r.age} · ${r.gender === "male" ? "Men" : r.gender === "female" ? "Women" : "Unknown"}`),
      device: slices(device, (r) => title(String(r.device_platform ?? "Unknown"))),
      hours: slices(hours, (r) => String(r.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 5)).sort((a, b) => a.label.localeCompare(b.label)),
      adPlaces: Object.fromEntries([...byAd].map(([id, rows]) => [id, slices(rows, place)])),
      actions: ((t.actions as Row[] | undefined) ?? []).map((a) => ({ type: String(a.action_type), n: Number(a.value) || 0, value: vals.get(String(a.action_type)) ?? 0 })).filter((a) => a.n > 0 && !NOISE.test(a.type)).sort((a, b) => b.n - a.n),
    };
  });
}
