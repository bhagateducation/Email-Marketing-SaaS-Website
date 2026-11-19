// Live Meta report: asks the Graph API on demand (cached 10 minutes per workspace and question), so nothing extra is stored.
import { decrypt } from "./mail";
import { readAds } from "./ads";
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
  if (!fresh && hit && Date.now() - hit.at < 10 * 60_000) return hit.data as T;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return data;
}

export type Period = "today" | "yesterday" | "last_7d" | "last_30d";
export type Slice = MetaNumbers & { label: string };
export type AdLine = MetaNumbers & { id: string; name: string; adset: string; campaign: string; status: string; thumb: string };
export type LiveReport = {
  account: string; currency: string; fetchedAt: string;
  now: MetaNumbers; before: MetaNumbers; week: MetaNumbers;
  ads: AdLine[]; age: Slice[]; region: Slice[]; placement: Slice[]; device: Slice[]; hours: Slice[];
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
    const [now, prev, week, adRows, adMeta, age, region, placement, device, hours] = await Promise.all([
      insights(acc, token, period), insights(acc, token, before), insights(acc, token, "last_7d"),
      insights(acc, token, period, "&level=ad", `${FIELDS},ad_id,ad_name,adset_name,campaign_name`),
      get(`/${acc}/ads?fields=name,effective_status,creative{thumbnail_url}&limit=300`, token).then((b) => (b.data ?? []) as Row[]).catch(() => [] as Row[]),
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
    return {
      account: m.name ?? acc, currency: m.currency ?? "INR", fetchedAt: new Date().toISOString(),
      now: one(now), before: beforeAvg, week: one(week), ads,
      age: slices(age, (r) => `${r.age} · ${r.gender === "male" ? "Men" : r.gender === "female" ? "Women" : "Unknown"}`),
      region: slices(region, (r) => String(r.region ?? "Unknown")),
      placement: slices(placement, (r) => `${title(String(r.publisher_platform ?? ""))} · ${title(String(r.platform_position ?? ""))}`),
      device: slices(device, (r) => title(String(r.device_platform ?? "Unknown"))),
      hours: slices(hours, (r) => String(r.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 5)).sort((a, b) => a.label.localeCompare(b.label)),
    };
  });
}
