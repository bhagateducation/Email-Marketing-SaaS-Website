// Live Meta report: asks the Graph API on demand (cached 10 minutes per workspace and question), so nothing extra is stored.
import { decrypt } from "./mail";
import { campaignResults, readAds } from "./ads";
import { q } from "./db";
import { purchaseOrigin, zoneOffset, type PurchaseOrigin } from "./pure";
import { metaNumbers, scaleNumbers, type MetaNumbers } from "./pure";

const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
const FIELDS = "spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,action_values";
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

export type Period = "today" | "yesterday" | "last_7d" | "last_30d";
export type Slice = MetaNumbers & { label: string };
export type CampaignLine = MetaNumbers & { id: string; name: string; status: string; objective: string; budget: number };
export type AdLine = MetaNumbers & { id: string; name: string; adset: string; campaign: string; status: string; thumb: string };
export type LiveReport = {
  account: string; currency: string; fetchedAt: string;
  now: MetaNumbers; before: MetaNumbers; week: MetaNumbers;
  ads: AdLine[]; campaigns: CampaignLine[];
  /** Campaigns switched on that spent nothing today or in the last 3 days, and why the account may be blocked. */
  stalled: { id: string; name: string }[]; accountIssue: string; age: Slice[]; region: Slice[]; placement: Slice[]; device: Slice[]; hours: Slice[];
};

// Meta's ad account states other than 1 (active), in plain words.
const ACCOUNT_STATUS: Record<number, string> = {
  2: "The ad account is disabled by Meta.", 3: "The ad account has an unpaid balance: Meta stops the ads until it is paid.",
  7: "The ad account is under Meta's risk review.", 8: "A payment is pending settlement.", 9: "The ad account is in a payment grace period.", 101: "The ad account is closed.",
};
const insights = async (account: string, token: string, preset: string, extra = "", fields = FIELDS) =>
  ((await get(`/${account}/insights?fields=${fields}&date_preset=${preset}&limit=500${extra}`, token)).data ?? []) as Row[];
const one = (rows: Row[]) => metaNumbers(rows[0] ?? {});
const slices = (rows: Row[], label: (r: Row) => string) =>
  rows.map((r) => ({ ...metaNumbers(r), label: label(r) })).filter((s) => s.spend > 0 || s.clicks > 0).sort((a, b) => b.spend - a.spend);

/** Everything the Live report shows for one period. Throws Meta's own message when the token or account fails. */
export async function liveReport(wsId: number, adsRaw: unknown, period: Period, fresh = false): Promise<LiveReport | null> {
  const m = readAds(adsRaw).meta;
  if (!m) return null;
  const token = decrypt(m.token), acc = m.account;
  return cached(`${wsId}|${acc}|${period}`, fresh, async () => {
    const before = period === "today" ? "yesterday" : period === "yesterday" ? "last_7d" : period === "last_7d" ? "last_14d" : "last_90d";
    const [now, prev, week, adRows, adMeta, campRows, campMeta, recent, todayRows, accInfo, age, region, placement, device, hours] = await Promise.all([
      insights(acc, token, period), insights(acc, token, before), insights(acc, token, "last_7d"),
      insights(acc, token, period, "&level=ad", `${FIELDS},ad_id,ad_name,adset_name,campaign_name`),
      get(`/${acc}/ads?fields=name,effective_status,creative{thumbnail_url}&limit=300`, token).then((b) => (b.data ?? []) as Row[]).catch(() => [] as Row[]),
      insights(acc, token, period, "&level=campaign", `${FIELDS},campaign_id,campaign_name`),
      get(`/${acc}/campaigns?fields=name,effective_status,objective,daily_budget,lifetime_budget&limit=300`, token).then((b) => (b.data ?? []) as Row[]).catch(() => [] as Row[]),
      insights(acc, token, "last_3d", "&level=campaign", "spend,campaign_id").catch(() => null),
      insights(acc, token, "today", "&level=campaign", "spend,campaign_id").catch(() => null),
      get(`/${acc}?fields=account_status,disable_reason`, token).catch(() => ({} as Row)),
      insights(acc, token, period, "&breakdowns=age,gender"),
      insights(acc, token, period, "&breakdowns=region"),
      insights(acc, token, period, "&breakdowns=publisher_platform,platform_position"),
      insights(acc, token, period, "&breakdowns=device_platform"),
      insights(acc, token, period, "&breakdowns=hourly_stats_aggregated_by_advertiser_time_zone"),
    ]);
    // "before" covers a longer window for 7/30-day views, so compare per-day averages there.
    const prevNums = one(prev), scale = period === "last_7d" ? 0.5 : period === "last_30d" ? 1 / 3 : 1;
    const beforeAvg = scaleNumbers(prevNums, scale);
    const meta = new Map(adMeta.map((a) => [String(a.id), a]));
    const ads = adRows.map((r) => {
      const a = meta.get(String(r.ad_id)) as Row | undefined;
      return { ...metaNumbers(r), id: String(r.ad_id), name: String(r.ad_name ?? ""), adset: String(r.adset_name ?? ""), campaign: String(r.campaign_name ?? ""),
        status: String(a?.effective_status ?? ""), thumb: String((a?.creative as Row | undefined)?.thumbnail_url ?? "") };
    }).sort((x, y) => y.spend - x.spend);
    const title = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    // Every campaign that delivered in the period, plus active ones with no delivery yet, with status and budget.
    const cm = new Map(campMeta.map((c) => [String(c.id), c]));
    const objective = (o: string) => o.replace(/^OUTCOME_/, "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (x) => x.toUpperCase());
    const campaigns: CampaignLine[] = campRows.map((r) => {
      const c = cm.get(String(r.campaign_id)) as Row | undefined;
      return { ...metaNumbers(r), id: String(r.campaign_id), name: String(r.campaign_name ?? ""), status: String(c?.effective_status ?? ""), objective: objective(String(c?.objective ?? "")), budget: (Number(c?.daily_budget) || 0) / 100 };
    });
    for (const c of campMeta) if (String(c.effective_status) === "ACTIVE" && !campaigns.some((x) => x.id === String(c.id)))
      campaigns.push({ ...metaNumbers({}), id: String(c.id), name: String(c.name ?? ""), status: "ACTIVE", objective: objective(String(c.objective ?? "")), budget: (Number(c.daily_budget) || 0) / 100 });
    campaigns.sort((x, y) => y.spend - x.spend);
    // Switched on but not spending. Skipped when Meta did not answer, so a failed call never raises a false alarm.
    const spent = new Set([...(recent ?? []), ...(todayRows ?? [])].filter((x) => Number(x.spend) > 0).map((x) => String(x.campaign_id)));
    const stalled = recent && todayRows ? campMeta.filter((c) => String(c.effective_status) === "ACTIVE" && !spent.has(String(c.id))).map((c) => ({ id: String(c.id), name: String(c.name ?? "") })) : [];
    const accountIssue = ACCOUNT_STATUS[Number(accInfo.account_status)] ?? "";
    return {
      account: m.name ?? acc, currency: m.currency ?? "INR", fetchedAt: new Date().toISOString(),
      now: one(now), before: beforeAvg, week: one(week), ads, campaigns, stalled, accountIssue,
      age: slices(age, (r) => `${r.age} · ${r.gender === "male" ? "Men" : r.gender === "female" ? "Women" : "Unknown"}`),
      region: slices(region, (r) => String(r.region ?? "Unknown")),
      placement: slices(placement, (r) => `${title(String(r.publisher_platform ?? ""))} · ${title(String(r.platform_position ?? ""))}`),
      device: slices(device, (r) => title(String(r.device_platform ?? "Unknown"))),
      hours: slices(hours, (r) => String(r.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 5)).sort((a, b) => a.label.localeCompare(b.label)),
    };
  });
}

/** Purchases your app recorded in the same window Meta uses (last_7d and last_30d end yesterday), plus each Meta
 *  campaign's share of them (credited by course and day, see attributeSales). */
export async function appPurchases(wsId: number, tz: string, period: Period) {
  const day = (back: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - back * 86_400_000));
  const [from, to] = period === "today" ? [day(0), day(0)] : period === "yesterday" ? [day(1), day(1)] : period === "last_7d" ? [day(7), day(1)] : [day(30), day(1)];
  const off = zoneOffset(tz);
  const rows = await q(`SELECT e.amount, l.source, JSON_UNQUOTE(JSON_EXTRACT(l.utm, '$.utm_source')) utm, l.email, c.name course,
      DATE_FORMAT(CONVERT_TZ(l.created_at, '+00:00', ?), '%Y-%m-%d') signup, DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', ?), '%Y-%m-%d') buy, e.created_at at
    FROM enrollments e JOIN leads l ON l.id=e.lead_id LEFT JOIN courses c ON c.id=e.course_id
    WHERE e.workspace_id=? AND e.amount > 0 AND DATE(CONVERT_TZ(e.created_at, '+00:00', ?)) BETWEEN ? AND ? ORDER BY e.created_at DESC`, [off, off, wsId, off, from, to]);
  // Days any Meta or Google ad spent money, back far enough to cover a 30-day signup-to-purchase gap.
  // A day counts only when ads really ran (₹100+ that day), so a few rupees of leftover spend doesn't claim organic signups.
  const adDays = new Set((await q(`SELECT DATE_FORMAT(spent_on, '%Y-%m-%d') d FROM ad_spend WHERE workspace_id=? AND source IN ('meta','google')
    AND spent_on >= DATE_SUB(?, INTERVAL 31 DAY) GROUP BY spent_on HAVING SUM(amount) >= 100`, [wsId, from])).map((x) => String(x.d)));
  const split: Record<PurchaseOrigin, { n: number; amount: number }> = { tracked: { n: 0, amount: 0 }, likely: { n: 0, amount: 0 }, general: { n: 0, amount: 0 } };
  const list = rows.map((x) => {
    const origin = purchaseOrigin({ source: String(x.source ?? ""), utmSource: x.utm ? String(x.utm) : "", signupDay: String(x.signup), buyDay: String(x.buy) }, adDays);
    split[origin].n++; split[origin].amount += Number(x.amount);
    return { origin, amount: Number(x.amount), email: String(x.email ?? ""), course: String(x.course ?? ""), at: x.at as Date, signup: String(x.signup) };
  });
  const r = { n: rows.length, amount: rows.reduce((a, x) => a + Number(x.amount), 0) };
  const days = period === "today" ? 1 : period === "yesterday" ? 2 : period === "last_7d" ? 8 : 31;
  const byCampaign = new Map((await campaignResults(wsId, tz, days)).filter((c) => c.platform === "Meta").map((c) => [c.campaign.toLowerCase(), c]));
  return { n: r.n, amount: r.amount, byCampaign, split, list: list.slice(0, 50) };
}
