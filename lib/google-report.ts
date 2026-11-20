// Google Ads full report: the Google Ads Script posts it (no developer token needed), we keep the latest copy per workspace.
// Day-by-day rows for campaigns, ad groups, ads, networks, devices and conversion actions cover 65 days, so any period up
// to a month can be compared with the one before it.

/** One day of numbers for one thing (campaign id, ad group id, ad id, network, device or conversion action). */
export type GRow = { d: string; k: string; cost: number; clk: number; imp: number; conv: number; val: number; inter: number; call: number; vw: number };
export type GReport = {
  at: string; account: string; currency: string; errors: string[];
  campaigns: { id: string; name: string; status: string; serving: string; type: string; budget: number }[];
  adGroups: { id: string; name: string; status: string; c: string }[];
  ads: { id: string; name: string; type: string; status: string; approval: string; g: string; c: string; headline: string; desc: string; url: string; image: string }[];
  assets: { id: string; type: string; field: string; text: string; image: string; yt: string; imp: number; clk: number; cost: number; conv: number }[];
  geo: { k: string; imp: number; clk: number; cost: number; conv: number }[];
  dc: GRow[]; dg: GRow[]; da: GRow[]; net: GRow[]; dev: GRow[]; act: GRow[];
  /** Per campaign: k is "campaignId|NETWORK" or "campaignId|DEVICE". Missing in reports from older scripts. */
  cnet?: GRow[]; cdev?: GRow[];
  /** Last 30 days. */
  kw?: { c: string; g: string; text: string; match: string; status: string; qs: number; imp: number; clk: number; cost: number; conv: number }[];
  terms?: { c: string; text: string; imp: number; clk: number; cost: number; conv: number }[];
};

type Any = Record<string, unknown>;
const str = (v: unknown, n = 190) => String(v ?? "").slice(0, n);
const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : 0; };
const arr = (v: unknown, max = 30000) => (Array.isArray(v) ? v.slice(0, max) : []) as Any[];
const url = (v: unknown) => { const s = str(v, 600); return /^https:\/\//i.test(s) ? s : ""; };
const row = (r: Any): GRow => ({ d: str(r.d, 10), k: str(r.k, 120), cost: num(r.cost), clk: num(r.clk), imp: num(r.imp), conv: num(r.conv), val: num(r.val), inter: num(r.inter), call: num(r.call), vw: num(r.vw) });
const rows = (v: unknown) => arr(v).map(row).filter((r) => /^\d{4}-\d\d-\d\d$/.test(r.d) && r.k);

/** The script's post, checked field by field: it arrives from the internet, so only known fields, clamped sizes and https links pass. */
export function cleanReport(b: Any, account: string, currency: string): GReport {
  return {
    at: new Date().toISOString(), account, currency, errors: arr(b.errors, 20).map((e) => str(e, 300)),
    campaigns: arr(b.campaigns, 2000).map((c) => ({ id: str(c.id, 40), name: str(c.name), status: str(c.status, 20), serving: str(c.serving, 30), type: str(c.type, 30), budget: num(c.budget) })),
    adGroups: arr(b.adGroups, 5000).map((g) => ({ id: str(g.id, 40), name: str(g.name), status: str(g.status, 20), c: str(g.c, 40) })),
    ads: arr(b.ads, 5000).map((a) => ({ id: str(a.id, 40), name: str(a.name), type: str(a.type, 40), status: str(a.status, 20), approval: str(a.approval, 30), g: str(a.g, 40), c: str(a.c, 40),
      headline: str(a.headline, 300), desc: str(a.desc, 300), url: url(a.url), image: url(a.image) })),
    assets: arr(b.assets, 2000).map((a) => ({ id: str(a.id, 40), type: str(a.type, 30), field: str(a.field, 40), text: str(a.text, 300), image: url(a.image), yt: /^[\w-]{6,20}$/.test(str(a.yt, 20)) ? str(a.yt, 20) : "",
      imp: num(a.imp), clk: num(a.clk), cost: num(a.cost), conv: num(a.conv) })),
    geo: arr(b.geo, 500).map((g) => ({ k: str(g.k, 120), imp: num(g.imp), clk: num(g.clk), cost: num(g.cost), conv: num(g.conv) })),
    dc: rows(b.dc), dg: rows(b.dg), da: rows(b.da), net: rows(b.net), dev: rows(b.dev), act: rows(b.act), cnet: rows(b.cnet), cdev: rows(b.cdev),
    kw: arr(b.kw, 1000).map((k) => ({ c: str(k.c, 40), g: str(k.g, 40), text: str(k.text, 200), match: str(k.match, 20), status: str(k.status, 20), qs: Math.min(10, num(k.qs)), imp: num(k.imp), clk: num(k.clk), cost: num(k.cost), conv: num(k.conv) })),
    terms: arr(b.terms, 1000).map((t) => ({ c: str(t.c, 40), text: str(t.text, 200), imp: num(t.imp), clk: num(t.clk), cost: num(t.cost), conv: num(t.conv) })),
  };
}

export type GSum = Omit<GRow, "d" | "k"> & { ctr: number; cpc: number; cpa: number; roas: number };
const zero = (): Omit<GRow, "d" | "k"> => ({ cost: 0, clk: 0, imp: 0, conv: 0, val: 0, inter: 0, call: 0, vw: 0 });
export const gRatios = (s: Omit<GRow, "d" | "k">): GSum => ({ ...s, ctr: s.imp ? (s.clk / s.imp) * 100 : 0, cpc: s.clk ? s.cost / s.clk : 0, cpa: s.conv ? s.cost / s.conv : 0, roas: s.cost ? s.val / s.cost : 0 });
/** Totals per key for the days since..until (inclusive). */
export function gSum(list: GRow[], since: string, until: string) {
  const out = new Map<string, Omit<GRow, "d" | "k">>();
  for (const r of list) {
    if (r.d < since || r.d > until) continue;
    const o = out.get(r.k) ?? zero();
    o.cost += r.cost; o.clk += r.clk; o.imp += r.imp; o.conv += r.conv; o.val += r.val; o.inter += r.inter; o.call += r.call; o.vw += r.vw;
    out.set(r.k, o);
  }
  return new Map([...out].map(([k, v]) => [k, gRatios(v)]));
}
/** One total for everything in the period. */
export const gTotal = (list: GRow[], since: string, until: string) => gRatios([...gSum(list, since, until).values()].reduce((a, s) => { for (const k of Object.keys(a) as (keyof typeof a)[]) a[k] += s[k]; return a; }, zero()));
export const gEmpty = () => gRatios(zero());

/** Pasted into Google Ads → Tools → Bulk actions → Scripts, scheduled Hourly. Every section is optional: one that Google refuses is skipped and named in the report. */
export const googleScriptV2 = (panel: string) => `// Sends your full Google Ads report to your marketing panel. Schedule it Hourly (or Daily).
// Read-only: it never changes campaigns, budgets or ads.
var PANEL_URL = '${panel}';
var DAYS = 65;

function main() {
  var acc = AdsApp.currentAccount(), tz = acc.getTimeZone(), errors = [];
  var day = function (back) { return Utilities.formatDate(new Date(Date.now() - back * 86400000), tz, 'yyyy-MM-dd'); };
  var range = "segments.date BETWEEN '" + day(DAYS) + "' AND '" + day(0) + "'";
  function q(sql, fn) { try { var it = AdsApp.search(sql); while (it.hasNext()) fn(it.next()); return true; } catch (e) { errors.push(String(e).slice(0, 250)); return false; } }
  function m(r, d, k) { var x = r.metrics || {}; return { d: d, k: String(k), cost: Number(x.costMicros || 0) / 1e6, clk: Number(x.clicks || 0), imp: Number(x.impressions || 0),
    conv: Number(x.conversions || 0), val: Number(x.conversionsValue || 0), inter: Number(x.interactions || 0), call: Number(x.phoneCalls || 0), vw: 0 }; }
  var M = 'metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value, metrics.interactions';

  var campaigns = [], names = {};
  q("SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.advertising_channel_type, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'", function (r) {
    names[r.campaign.id] = r.campaign.name;
    campaigns.push({ id: String(r.campaign.id), name: r.campaign.name, status: r.campaign.status, serving: r.campaign.servingStatus, type: r.campaign.advertisingChannelType,
      budget: Number((r.campaignBudget || {}).amountMicros || 0) / 1e6 });
  });
  var dc = [], idx = {};
  q('SELECT segments.date, campaign.id, ' + M + ', metrics.phone_calls FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', function (r) {
    var x = m(r, r.segments.date, r.campaign.id); idx[x.d + '|' + x.k] = x; dc.push(x);
  }) || q('SELECT segments.date, campaign.id, ' + M + ' FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', function (r) {
    var x = m(r, r.segments.date, r.campaign.id); idx[x.d + '|' + x.k] = x; dc.push(x);
  });
  var vw = function (r) { var x = idx[r.segments.date + '|' + r.campaign.id]; if (x) x.vw = Number(r.metrics.videoTrueviewViews || r.metrics.videoViews || 0); };
  q('SELECT segments.date, campaign.id, metrics.video_trueview_views FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', vw) ||
    q('SELECT segments.date, campaign.id, metrics.video_views FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', vw);

  var adGroups = [];
  q("SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group WHERE ad_group.status != 'REMOVED'", function (r) {
    adGroups.push({ id: String(r.adGroup.id), name: r.adGroup.name, status: r.adGroup.status, c: String(r.campaign.id) });
  });
  var dg = [];
  q('SELECT segments.date, ad_group.id, ' + M + ' FROM ad_group WHERE ' + range + ' AND metrics.impressions > 0', function (r) { dg.push(m(r, r.segments.date, r.adGroup.id)); });

  var ads = [];
  q("SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group.id, campaign.id, " +
    "ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.image_ad.image_url " +
    "FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'", function (r) {
    var a = r.adGroupAd.ad || {}, rsa = a.responsiveSearchAd || {}, txt = function (l) { return (l || []).map(function (h) { return h.text; }).slice(0, 3).join(' | '); };
    ads.push({ id: String(a.id), name: a.name || '', type: a.type, status: r.adGroupAd.status, approval: (r.adGroupAd.policySummary || {}).approvalStatus || '',
      g: String(r.adGroup.id), c: String(r.campaign.id), headline: txt(rsa.headlines), desc: txt(rsa.descriptions), url: (a.finalUrls || [])[0] || '', image: (a.imageAd || {}).imageUrl || '' });
  });
  var da = [];
  q('SELECT segments.date, ad_group_ad.ad.id, ' + M + ' FROM ad_group_ad WHERE ' + range + ' AND metrics.impressions > 0', function (r) { da.push(m(r, r.segments.date, r.adGroupAd.ad.id)); });

  var net = [], dev = [], act = [];
  q('SELECT segments.date, segments.ad_network_type, ' + M + ' FROM customer WHERE ' + range, function (r) { net.push(m(r, r.segments.date, r.segments.adNetworkType)); });
  q('SELECT segments.date, segments.device, ' + M + ' FROM customer WHERE ' + range, function (r) { dev.push(m(r, r.segments.date, r.segments.device)); });
  q('SELECT segments.date, segments.conversion_action_name, metrics.conversions, metrics.conversions_value FROM customer WHERE ' + range, function (r) {
    if (Number(r.metrics.conversions || 0) > 0) act.push(m(r, r.segments.date, r.segments.conversionActionName));
  });

  var cnet = [], cdev = [];
  q('SELECT segments.date, campaign.id, segments.ad_network_type, ' + M + ' FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', function (r) { cnet.push(m(r, r.segments.date, r.campaign.id + '|' + r.segments.adNetworkType)); });
  q('SELECT segments.date, campaign.id, segments.device, ' + M + ' FROM campaign WHERE ' + range + ' AND metrics.impressions > 0', function (r) { cdev.push(m(r, r.segments.date, r.campaign.id + '|' + r.segments.device)); });

  var kw = [];
  q('SELECT campaign.id, ad_group.id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.status, ad_group_criterion.quality_info.quality_score, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 500', function (r) {
    var c = r.adGroupCriterion || {}, k = c.keyword || {};
    kw.push({ c: String(r.campaign.id), g: String(r.adGroup.id), text: k.text || '', match: k.matchType || '', status: c.status || '', qs: Number((c.qualityInfo || {}).qualityScore || 0),
      imp: Number(r.metrics.impressions || 0), clk: Number(r.metrics.clicks || 0), cost: Number(r.metrics.costMicros || 0) / 1e6, conv: Number(r.metrics.conversions || 0) });
  });
  var termIdx = {}, terms = [];
  q('SELECT campaign.id, search_term_view.search_term, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view ' +
    'WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0 ORDER BY metrics.clicks DESC LIMIT 800', function (r) {
    var key = r.campaign.id + '|' + r.searchTermView.searchTerm, o = termIdx[key] || (termIdx[key] = { c: String(r.campaign.id), text: r.searchTermView.searchTerm, imp: 0, clk: 0, cost: 0, conv: 0 });
    o.imp += Number(r.metrics.impressions || 0); o.clk += Number(r.metrics.clicks || 0); o.cost += Number(r.metrics.costMicros || 0) / 1e6; o.conv += Number(r.metrics.conversions || 0);
  });
  for (var t in termIdx) terms.push(termIdx[t]);

  var assets = {};
  q('SELECT asset.id, asset.type, asset.text_asset.text, asset.image_asset.full_size.url, asset.youtube_video_asset.youtube_video_id, ad_group_ad_asset_view.field_type, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM ad_group_ad_asset_view WHERE segments.date DURING LAST_30_DAYS AND metrics.impressions > 0', function (r) {
    var s = r.asset || {}, id = String(s.id), o = assets[id] || (assets[id] = { id: id, type: s.type, field: (r.adGroupAdAssetView || {}).fieldType || '', text: (s.textAsset || {}).text || '',
      image: ((s.imageAsset || {}).fullSize || {}).url || '', yt: (s.youtubeVideoAsset || {}).youtubeVideoId || '', imp: 0, clk: 0, cost: 0, conv: 0 });
    o.imp += Number(r.metrics.impressions || 0); o.clk += Number(r.metrics.clicks || 0); o.cost += Number(r.metrics.costMicros || 0) / 1e6; o.conv += Number(r.metrics.conversions || 0);
  });

  var geoIds = {}, geo = [];
  q('SELECT segments.geo_target_region, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM geographic_view WHERE segments.date DURING LAST_30_DAYS', function (r) {
    var k = r.segments.geoTargetRegion; if (!k) return;
    var o = geoIds[k] || (geoIds[k] = { k: k, imp: 0, clk: 0, cost: 0, conv: 0 });
    o.imp += Number(r.metrics.impressions || 0); o.clk += Number(r.metrics.clicks || 0); o.cost += Number(r.metrics.costMicros || 0) / 1e6; o.conv += Number(r.metrics.conversions || 0);
  });
  var keys = Object.keys(geoIds).slice(0, 200);
  if (keys.length) q("SELECT geo_target_constant.resource_name, geo_target_constant.name FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('" + keys.join("','") + "')", function (r) {
    var o = geoIds[r.geoTargetConstant.resourceName]; if (o) o.k = r.geoTargetConstant.name;
  });
  for (var g in geoIds) geo.push(geoIds[g]);

  // Last 30 days per campaign for the panel's return-on-ads numbers.
  var since30 = day(30), rows = dc.filter(function (x) { return x.d >= since30; }).map(function (x) {
    return { date: x.d, campaignId: x.k, campaign: names[x.k] || x.k, cost: x.cost, clicks: x.clk, impressions: x.imp, conversions: x.conv };
  });
  var assetList = []; for (var a in assets) assetList.push(assets[a]);
  var res = UrlFetchApp.fetch(PANEL_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ account: acc.getCustomerId(), currency: acc.getCurrencyCode(), rows: rows,
      report: { campaigns: campaigns, adGroups: adGroups, ads: ads, assets: assetList, geo: geo, dc: dc, dg: dg, da: da, net: net, dev: dev, act: act, cnet: cnet, cdev: cdev, kw: kw, terms: terms, errors: errors } }) });
  Logger.log('Panel replied ' + res.getResponseCode() + ': ' + res.getContentText() + (errors.length ? '\\nSkipped: ' + errors.join('\\n') : ''));
}
`;
