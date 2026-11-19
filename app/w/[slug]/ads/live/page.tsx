import Link from "next/link";
import { Activity, BadgeIndianRupee, CircleAlert, GraduationCap, TrendingUp, Eye, Flame, MousePointerClick, Radio, RefreshCw, ShoppingCart, Smartphone, Target, TrendingDown, UserPlus, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { appPurchases, liveReport, type AdLine, type Period, type Slice } from "@/lib/meta-live";
import { Badge, Card, Empty, PageHeader, Stat, Table, change } from "@/components/ui";
import { Columns, RankBars } from "@/components/charts";

export const metadata = { title: "Live ads report" };
const PERIODS: [Period, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["last_7d", "Last 7 days"], ["last_30d", "Last 30 days"]];
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pc = (v: number) => `${v.toFixed(2)}%`;

/** Plain-language warnings for one ad, cheapest to act on first. */
// Each ad is judged by its own result: installs for app-install ads, leads for lead ads.
function flags(a: AdLine, avgCpl: number, avgCtr: number, avgCpi: number) {
  const f: [string, string][] = [];
  if (a.frequency >= 3.5) f.push(["orange", "Tired: same people saw it 3.5+ times"]);
  if (a.spend >= 300 && a.leads === 0 && a.purchases === 0 && a.installs === 0) f.push(["red", "Spending with no results"]);
  const cpi = a.installs ? a.spend / a.installs : 0;
  if (avgCpi && a.installs >= 20 && cpi > avgCpi * 1.5) f.push(["orange", "Install cost 50% above average"]);
  if (avgCpi && a.installs >= 20 && cpi < avgCpi * 0.7) f.push(["green", "Winner: cheap installs, give it more budget"]);
  if (avgCpl && a.leads >= 2 && a.cpl > avgCpl * 1.6) f.push(["orange", "Lead cost 60% above average"]);
  if (avgCtr && a.impressions >= 2000 && a.ctr < avgCtr * 0.5) f.push(["gray", "Few clicks: try a new picture or first line"]);
  if (avgCpl && a.leads >= 3 && a.cpl < avgCpl * 0.7) f.push(["green", "Winner: cheap leads, give it more budget"]);
  return f;
}

export default async function LiveAds({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  const period = (PERIODS.find(([k]) => k === sp.p)?.[0] ?? "today") as Period;
  let r: Awaited<ReturnType<typeof liveReport>> = null, error = "";
  try { r = await liveReport(ctx.ws.id, ctx.ws.ads, period, sp.fresh === "1"); } catch (e) { error = (e as Error).message; }
  const app = r ? await appPurchases(ctx.ws.id, ctx.ws.timezone, period) : null;
  // An ad's share of its campaign's app sales, by its share of the campaign's spend.
  const campSpend = new Map<string, number>();
  for (const a of r?.ads ?? []) campSpend.set(a.campaign.toLowerCase(), (campSpend.get(a.campaign.toLowerCase()) ?? 0) + a.spend);
  const adSales = (a: AdLine) => { const c = app?.byCampaign.get(a.campaign.toLowerCase()); const t = campSpend.get(a.campaign.toLowerCase()) ?? 0; return c && t ? { n: c.appSales * a.spend / t, amount: c.appRevenue * a.spend / t } : null; };
  const base = `/w/${slug}/ads/live`;
  const cur = r?.currency ?? "INR";
  const m = (v: number) => money(Math.round(v), cur);
  const vsLabel = period === "today" ? "vs yesterday" : period === "yesterday" ? "vs 7-day average" : "vs the period before";

  return (
    <>
      <PageHeader title="Live ads report" icon={<Activity />} tone="pink" desc={r ? `${r.account} · from Meta ${fmtDate(r.fetchedAt, ctx.ws.timezone, true)} · refreshes every 10 minutes` : "Straight from your Meta ad account"}
        info={<><p>Read live from Meta each time you open it (kept for 10 minutes, so the page stays fast). Meta itself updates numbers every 15–30 minutes.</p><ul><li><b>Leads and purchases</b> are what Meta counts. For sales your app recorded, see <b>Ads: Meta &amp; Google → What your ads really sold</b>.</li><li>Ad warnings are rules of thumb: check before you switch an ad off.</li></ul></>}>
        <nav className="seg-tabs mb-0" aria-label="Period">{PERIODS.map(([k, l]) => <Link key={k} href={`${base}?p=${k}`} aria-current={period === k ? "page" : undefined} className="seg-tab">{l}</Link>)}</nav>
        <Link href={`${base}?p=${period}&fresh=1`} className="btn btn-sm" prefetch={false}><RefreshCw className="h-3.5 w-3.5" />Refresh now</Link>
      </PageHeader>

      {!r && !error ? (
        <Card title="Meta is not connected"><Empty title="Connect Meta first" desc="Press Continue with Facebook (or paste a token) on the Ads page. The live report appears here straight after.">
          <Link href={`/w/${slug}/ads`} className="btn-primary btn-sm">Open Ads: Meta &amp; Google</Link></Empty></Card>
      ) : error ? (
        <Card title="Meta did not answer"><p className="flex gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>
          <p className="mt-2 text-[12.5px]">If the login expired or permissions changed, press <b>Reconnect with Facebook</b> on the <Link className="text-brand underline" href={`/w/${slug}/ads`}>Ads page</Link>.</p></Card>
      ) : r && (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
            <Stat icon={<BadgeIndianRupee />} tone="pink" label="Spend" value={m(r.now.spend)} change={change(r.now.spend, r.before.spend)} sub={vsLabel} />
            <Stat icon={<Users />} tone="blue" label="Reach" value={n(r.now.reach)} sub={`Seen ${r.now.frequency.toFixed(1)}× each`} />
            <Stat icon={<Eye />} tone="purple" label="Impressions" value={n(r.now.impressions)} sub={`${m(r.now.cpm)} per 1,000`} />
            <Stat icon={<MousePointerClick />} tone="orange" label="Clicks" value={n(r.now.clicks)} change={change(r.now.clicks, r.before.clicks)} sub={`CTR ${pc(r.now.ctr)}`} />
            <Stat icon={<Target />} tone="teal" label="Cost per click" value={m(r.now.cpc)} change={r.before.cpc ? -(change(r.now.cpc, r.before.cpc) ?? 0) : null} sub="Lower is better" />
            <Stat icon={<UserPlus />} tone="green" label="Leads" value={n(r.now.leads)} change={change(r.now.leads, r.before.leads)} sub={r.now.leads ? `${m(r.now.cpl)} each` : "—"} />
            <Stat icon={<ShoppingCart />} tone="blue" label="Purchases (Meta)" value={n(r.now.purchases)} sub={r.now.value ? `${m(r.now.value)} value` : r.now.purchases ? `${m(r.now.cpp)} each` : "Turn on the Pixel"} />
            <Stat icon={<GraduationCap />} tone="green" label="Purchases (your app)" value={n(app?.n ?? 0)} sub={app?.n ? `${m(app.amount)} · ${m(r.now.spend / app.n)} ad cost each` : "No sales recorded in this period"} />
            <Stat icon={<TrendingUp />} tone="teal" label="Real return" value={r.now.spend && app?.amount ? `${(app.amount / r.now.spend).toFixed(1)}×` : "—"} sub="App sales ÷ Meta spend" />
            <Stat icon={<Smartphone />} tone="gray" label="App installs" value={n(r.now.installs)} sub={r.now.installs ? `${m(r.now.spend / r.now.installs)} each` : r.now.landing ? `${n(r.now.landing)} page views` : undefined} />
          </div>

          <Card title="Every ad" icon={<Flame />} pad={false} sub="Sorted by spend · warnings help you decide what to pause or scale">
            {r.ads.length === 0 ? <Empty title="No ad delivery in this period" /> : (() => {
              const avgCpl = r.now.cpl, avgCtr = r.now.ctr, avgCpi = r.now.installs ? r.now.spend / r.now.installs : 0;
              return (
                <Table head={["Ad", "Status", "Spend", "Reach", "Freq.", "CTR", "CPC", "Installs", "Cost per install", "Leads", "Cost per lead", "Purchases (Meta)", "App sales (est.)", "What to do"]}>
                  {r.ads.map((a) => (
                    <tr key={a.id}>
                      <td className="max-w-[300px]"><div className="flex items-center gap-2.5">
                        {a.thumb ? <img src={a.thumb} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-line" loading="lazy" /> : <span className="h-10 w-10 shrink-0 rounded-lg bg-gray-100" />}
                        <div className="min-w-0"><div className="truncate font-semibold text-ink" title={a.name}>{a.name}</div><div className="truncate text-[11.5px] text-mute" title={`${a.campaign} › ${a.adset}`}>{a.campaign} › {a.adset}</div></div></div></td>
                      <td><Badge tone={a.status === "ACTIVE" ? "green" : a.status ? "gray" : "gray"}>{a.status ? a.status.toLowerCase().replace(/_/g, " ") : "—"}</Badge></td>
                      <td className="tabular-nums font-semibold text-ink">{m(a.spend)}</td><td className="tabular-nums">{n(a.reach)}</td>
                      <td className={`tabular-nums ${a.frequency >= 3.5 ? "font-semibold text-amber-700" : ""}`}>{a.frequency.toFixed(1)}</td>
                      <td className="tabular-nums">{pc(a.ctr)}</td><td className="tabular-nums">{m(a.cpc)}</td><td className="tabular-nums">{n(a.installs)}</td><td className="tabular-nums">{a.installs ? m(a.spend / a.installs) : "—"}</td><td className="tabular-nums">{n(a.leads)}</td>
                      <td className="tabular-nums">{a.leads ? m(a.cpl) : "—"}</td><td className="tabular-nums">{n(a.purchases)}</td><td className="tabular-nums font-semibold text-emerald-700">{(() => { const s = adSales(a); return s && s.n >= 0.05 ? `${s.n.toFixed(1)} · ${m(s.amount)}` : "—"; })()}</td>
                      <td><div className="flex max-w-[260px] flex-wrap gap-1">{flags(a, avgCpl, avgCtr, avgCpi).map(([t, l]) => <Badge key={l} tone={t}>{l}</Badge>)}</div></td>
                    </tr>
                  ))}
                </Table>
              );
            })()}
          </Card>

          <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
            <Breakdown title="Age and gender" icon={<Users />} rows={r.age} m={m} />
            <Breakdown title="States and regions" icon={<Target />} rows={r.region.slice(0, 12)} m={m} />
            <Breakdown title="Placements" icon={<Radio />} rows={r.placement.slice(0, 12)} m={m} />
            <Breakdown title="Devices" icon={<Smartphone />} rows={r.device} m={m} />
          </div>

          <Card title="Hour of day" icon={<Activity />} className="mt-3" sub="Clicks by hour in your ad account's time zone · put more budget where the tall bars are">
            {r.hours.length === 0 ? <Empty title="No hourly data for this period" /> : <Columns data={r.hours.map((h) => ({ label: h.label.slice(0, 2), value: h.clicks, hint: `${h.label}: ${n(h.clicks)} clicks · ${n(h.leads)} leads · ${m(h.spend)}` }))} color="#ec4899" />}
          </Card>

          {r.now.spend > 0 && r.now.leads === 0 && r.now.purchases === 0 && (
            <p className="mt-3 flex gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900"><TrendingDown className="mt-0.5 h-4 w-4 shrink-0" />Meta shows spend but no leads or purchases for this period. If your ads send students to your app, Meta cannot see the result: turn on the Pixel on the Ads page so purchases from your app reach Meta.</p>
          )}
        </>
      )}
    </>
  );
}

function Breakdown({ title, icon, rows, m }: { title: string; icon: React.ReactNode; rows: Slice[]; m: (v: number) => string }) {
  return (
    <Card title={title} icon={icon} sub="Spend, with clicks and leads">
      {rows.length === 0 ? <Empty title="No data for this period" /> : <RankBars color="#ec4899" data={rows.map((s) => ({ key: s.label, label: s.label, value: Math.round(s.spend), sub: `· ${n(s.clicks)} clicks · ${n(s.leads)} leads${s.leads ? ` · ${m(s.cpl)}/lead` : ""}` }))} money />}
    </Card>
  );
}
