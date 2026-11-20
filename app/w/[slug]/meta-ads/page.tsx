import Link from "next/link";
import { Activity, BadgeIndianRupee, CircleAlert, ExternalLink, Eye, Film, Flame, GraduationCap, Image as ImageIcon, Layers, LayoutDashboard, MessageCircle, MousePointerClick, Phone, Play, Radio, RefreshCw, ShoppingCart, Smartphone, Target, TrendingUp, UserPlus, Users, Wallet } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { AD_PERIODS, fmtDate, hour12, metaResults, vsLabel, type AdPeriod, type MetaNumbers } from "@/lib/pure";
import { appPurchases, campaignDetail, liveReport, type AdLine, type CampaignDetail, type CampaignLine, type Slice } from "@/lib/meta-live";
import { Badge, Card, Empty, PageHeader, Stat, Table, Upgrade } from "@/components/ui";
import { AutoRefresh } from "@/components/client";
import { AreaChart, Columns, Donut, RankBars } from "@/components/charts";
import { Compare, Delta, Toolbar, pct, PeriodTabs, StatusBadge, StatusFilter, Tabs, Thumb, qsFor, statusGroup } from "@/components/ads-report";

export const metadata = { title: "Meta Ads" };
const TABS = [["overview", "Overview", LayoutDashboard], ["campaigns", "Campaigns", Target], ["adsets", "Ad sets", Layers], ["ads", "Ads", Flame], ["creatives", "Creatives", ImageIcon], ["audience", "Audience & placements", Users], ["sales", "Sales from ads", GraduationCap]] as const;
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pc = (v: number) => `${v.toFixed(2)}%`;

/** Plain-language warnings for one ad, cheapest to act on first. Each ad is judged by its own result. */
function flags(a: AdLine, avgCpl: number, avgCtr: number, avgCpi: number) {
  const f: [string, string][] = [];
  if (a.frequency >= 3.5) f.push(["orange", "Tired: same people saw it 3.5+ times"]);
  if (a.spend >= 300 && metaResults(a) === 0) f.push(["red", "Spending with no results"]);
  const cpi = a.installs ? a.spend / a.installs : 0;
  if (avgCpi && a.installs >= 20 && cpi > avgCpi * 1.5) f.push(["orange", "Install cost 50% above average"]);
  if (avgCpi && a.installs >= 20 && cpi < avgCpi * 0.7) f.push(["green", "Winner: cheap installs"]);
  if (avgCpl && a.leads >= 2 && a.cpl > avgCpl * 1.6) f.push(["orange", "Lead cost 60% above average"]);
  if (avgCtr && a.impressions >= 2000 && a.ctr < avgCtr * 0.5) f.push(["gray", "Few clicks: try a new picture or first line"]);
  if (avgCpl && a.leads >= 3 && a.cpl < avgCpl * 0.7) f.push(["green", "Winner: cheap leads"]);
  return f;
}

export default async function MetaAds({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Meta Ads reports" points={["Campaigns, ad sets and ads with status", "Best images and videos", "Change vs yesterday, last week and month"]} />;
  const period = (AD_PERIODS.find(([k]) => k === sp.p)?.[0] ?? "today") as AdPeriod;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "overview";
  const st = ["active", "paused", "other"].includes(sp.st ?? "") ? sp.st! : "";
  const tz = ctx.ws.timezone;
  let r: Awaited<ReturnType<typeof liveReport>> = null, error = "";
  try { r = await liveReport(ctx.ws.id, ctx.ws.ads, period, sp.fresh === "1", tz); } catch (e) { error = (e as Error).message; }
  let cd: CampaignDetail | null = null;
  const camp = r && tab === "campaigns" && sp.c ? r.campaigns.find((c) => c.id === sp.c) : undefined;
  if (camp) try { cd = await campaignDetail(ctx.ws.id, ctx.ws.ads, period, camp.id, sp.fresh === "1", tz); } catch { cd = null; }
  const app = r && (tab === "overview" || tab === "campaigns" || tab === "ads" || tab === "sales") ? await appPurchases(ctx.ws.id, tz, period) : null;
  const base = `/${slug}/meta-ads`, qs = qsFor(base, sp);
  const cur = r?.currency ?? "INR";
  const m = (v: number) => money(Math.round(v), cur);
  const day = (d: string) => fmtDate(`${d}T12:00:00Z`, "UTC");
  const range = r ? (r.since === r.until ? day(r.since) : `${day(r.since)} – ${day(r.until)}`) : "";
  const before = r ? (r.prevSince === r.prevUntil ? day(r.prevSince) : `${day(r.prevSince)} – ${day(r.prevUntil)}`) : "";
  const vs = vsLabel(period);
  const byStatus = <T extends { status: string }>(list: T[]) => ({ list: st ? list.filter((x) => statusGroup(x.status) === st) : list, counts: list.reduce((a, x) => { const g = statusGroup(x.status); a[g] = (a[g] ?? 0) + 1; return a; }, {} as Record<string, number>) });

  // An ad's share of its campaign's app sales, by its share of the campaign's spend.
  const campSpend = new Map<string, number>();
  for (const a of r?.ads ?? []) campSpend.set(a.campaign.toLowerCase(), (campSpend.get(a.campaign.toLowerCase()) ?? 0) + a.spend);
  const adSales = (a: AdLine) => { const c = app?.byCampaign.get(a.campaign.toLowerCase()); const t = campSpend.get(a.campaign.toLowerCase()) ?? 0; return c && t ? { n: c.appSales * a.spend / t, amount: c.appRevenue * a.spend / t } : null; };

  return (
    <>
      <PageHeader title="Meta Ads" icon={<Activity />} tone="blue" desc={r ? `${r.account} · ${range} · from Meta ${fmtDate(r.fetchedAt, tz, true)}` : "Facebook and Instagram ads, live from your ad account"}
        info={<><p>Read live from Meta (kept for 5 minutes; the page refreshes itself while open). Meta updates its numbers every 15–30 minutes.</p><ul><li><b>Change %</b> compares with the period just before, of the same length.</li><li><b>Leads and purchases</b> are what Meta counts. <b>Sales from ads</b> shows what your app really recorded.</li><li>Read-only: nothing here changes your ads.</li></ul></>}>
        <PeriodTabs period={period} qs={qs} />
        <Link href={`${qs({})}${qs({}).includes("?") ? "&" : "?"}fresh=1`} className="btn btn-sm !flex-none" aria-label="Refresh" prefetch={false}><RefreshCw className="h-3.5 w-3.5" /><span className="hidden sm:inline">Refresh</span></Link>
      </PageHeader>

      {!r && !error ? (
        <Card title="Meta is not connected"><Empty title="Connect Meta first" desc="Press Continue with Facebook on the Ads setup page. This report fills in straight after.">
          <Link href={`/${slug}/ads`} className="btn-primary btn-sm">Open Ads setup</Link></Empty></Card>
      ) : error ? (
        <Card title="Meta did not answer"><p className="flex gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>
          <p className="mt-2 text-[12.5px]">If the login expired or permissions changed, press <b>Reconnect with Facebook</b> on the <Link className="text-brand underline" href={`/${slug}/ads`}>Ads setup page</Link>.</p></Card>
      ) : r && (
        <>
          <AutoRefresh minutes={5} />
          {(r.stalled.length > 0 || r.accountIssue) && (
            <div role="alert" className="mb-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <b>{r.stalled.length ? `${r.stalled.length} campaign${r.stalled.length > 1 ? "s are" : " is"} switched on but spent nothing in the last 3 days.` : "Meta reports a problem with the ad account."}</b>
                {r.accountIssue && <> {r.accountIssue}</>}
                {r.stalled.length > 0 && <div className="mt-0.5">{r.stalled.map((c) => c.name).join(" · ")}</div>}
                <div className="mt-0.5 text-amber-800">In Ads Manager check the payment method, the account spending limit, the end dates, and whether any ad was rejected.</div>
              </div>
            </div>
          )}
          <Tabs tabs={TABS} tab={tab} qs={qs} label="Meta Ads sections" />

          {tab === "overview" && <Overview r={r} m={m} vs={vs} range={range} before={before} app={app} />}

          {tab === "campaigns" && camp && <CampaignView c={camp} d={cd} r={r} app={app} m={m} vs={vs} range={range} before={before} qs={qs} />}

          {tab === "campaigns" && !camp && (() => { const { list, counts } = byStatus(r.campaigns); return (
            <Card title="Campaigns" icon={<Target />} pad={false} sub={`${range} · change ${vs} · click a campaign for its full report`} >
              <Toolbar><StatusFilter st={st} qs={qs} counts={counts} /></Toolbar>
              {list.length === 0 ? <Empty title="No campaigns here" /> : (
                <Table head={["Campaign", "Status", "Objective", "Budget", "Spend", "Change", "Impressions", "Reach", "Clicks", "CTR", "CPC", "Installs", "Signups", "Leads", "Purchases", "Revenue (Meta)", "Calls", "Messages", "Video views", "App sales (est.)", "Return"]}>
                  {list.map((c) => { const est = app?.byCampaign.get(c.name.toLowerCase()); return (
                    <tr key={c.id}>
                      <td className="max-w-[260px]"><Link href={qs({ tab: "campaigns", c: c.id, st: "" })} className="block truncate font-semibold text-brand hover:underline" title={c.name}>{c.name}</Link></td>
                      <td className="whitespace-nowrap"><StatusBadge s={c.status} />{r.stalled.some((x) => x.id === c.id) && <> <Badge tone="red">not spending</Badge></>}</td>
                      <td className="whitespace-nowrap">{c.objective || "—"}</td><td className="tabular-nums">{c.budget ? m(c.budget) : "—"}</td>
                      <td className="tabular-nums font-semibold text-ink">{m(c.spend)}</td><td><Delta now={c.spend} before={c.before.spend} /></td>
                      <td className="tabular-nums">{n(c.impressions)}</td><td className="tabular-nums">{n(c.reach)}</td><td className="tabular-nums">{n(c.clicks)}</td>
                      <td className="tabular-nums">{pc(c.ctr)}</td><td className="tabular-nums">{m(c.cpc)}</td>
                      <td className="tabular-nums">{n(c.installs)}</td><td className="tabular-nums">{n(c.signups)}</td><td className="tabular-nums">{n(c.leads)}</td><td className="tabular-nums">{n(c.purchases)}</td>
                      <td className="tabular-nums">{c.value ? m(c.value) : "—"}</td><td className="tabular-nums">{n(c.calls)}</td><td className="tabular-nums">{n(c.messages)}</td><td className="tabular-nums">{n(c.videoViews)}</td>
                      <td className="tabular-nums font-semibold text-emerald-700">{est && est.appSales >= 0.05 ? `${est.appSales.toFixed(1)} · ${m(est.appRevenue)}` : "—"}</td>
                      <td className="tabular-nums">{est && c.spend ? `${(est.appRevenue / c.spend).toFixed(1)}×` : "—"}</td>
                    </tr>); })}
                </Table>
              )}
            </Card>); })()}

          {tab === "adsets" && (() => { const { list, counts } = byStatus(sp.c ? r.adsets.filter((a) => a.campaignId === sp.c) : r.adsets); const cn = r.campaigns.find((c) => c.id === sp.c)?.name; return (
            <Card title={cn ? `Ad sets in ${cn}` : "Ad sets"} icon={<Layers />} pad={false} sub={`${range} · click an ad set for its ads`}
              >
                <Toolbar>{sp.c && <Link href={qs({ c: "" })} className="btn btn-sm">All ad sets</Link>}<StatusFilter st={st} qs={qs} counts={counts} /></Toolbar>
              {list.length === 0 ? <Empty title="No ad sets here" /> : (
                <Table head={["Ad set", "Status", "Optimised for", "Budget", "Spend", "Impressions", "Reach", "Freq.", "Clicks", "CTR", "CPC", "Installs", "Signups", "Leads", "Cost per lead", "Purchases", "Calls", "Messages"]}>
                  {list.map((a) => (
                    <tr key={a.id}>
                      <td className="max-w-[280px]"><Link href={qs({ tab: "ads", as: a.id, c: "" })} className="block truncate font-semibold text-brand hover:underline" title={a.name}>{a.name}</Link><div className="truncate text-[11.5px] text-mute" title={a.campaign}>{a.campaign}</div></td>
                      <td className="whitespace-nowrap"><StatusBadge s={a.status} /></td><td className="whitespace-nowrap">{a.goal || "—"}</td><td className="tabular-nums">{a.budget ? m(a.budget) : "Campaign budget"}</td>
                      <td className="tabular-nums font-semibold text-ink">{m(a.spend)}</td><td className="tabular-nums">{n(a.impressions)}</td><td className="tabular-nums">{n(a.reach)}</td>
                      <td className={`tabular-nums ${a.frequency >= 3.5 ? "font-semibold text-amber-700" : ""}`}>{a.frequency.toFixed(1)}</td><td className="tabular-nums">{n(a.clicks)}</td>
                      <td className="tabular-nums">{pc(a.ctr)}</td><td className="tabular-nums">{m(a.cpc)}</td><td className="tabular-nums">{n(a.installs)}</td><td className="tabular-nums">{n(a.signups)}</td>
                      <td className="tabular-nums">{n(a.leads)}</td><td className="tabular-nums">{a.leads ? m(a.cpl) : "—"}</td><td className="tabular-nums">{n(a.purchases)}</td><td className="tabular-nums">{n(a.calls)}</td><td className="tabular-nums">{n(a.messages)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>); })()}

          {tab === "ads" && (() => {
            const { list, counts } = byStatus(sp.as ? r.ads.filter((a) => a.adsetId === sp.as) : r.ads);
            const asName = r.adsets.find((a) => a.id === sp.as)?.name;
            const avgCpl = r.now.cpl, avgCtr = r.now.ctr, avgCpi = r.now.installs ? r.now.spend / r.now.installs : 0;
            return (
              <Card title={asName ? `Ads in ${asName}` : "Every ad"} icon={<Flame />} pad={false} sub={`${range} · sorted by spend · warnings help decide what to pause or scale`}
                >
                <Toolbar>{sp.as && <Link href={qs({ as: "" })} className="btn btn-sm">All ads</Link>}<StatusFilter st={st} qs={qs} counts={counts} /></Toolbar>
                {list.length === 0 ? <Empty title="No ads here" /> : (
                  <Table head={["Ad", "Status", "Spend", "Impressions", "Reach", "Freq.", "Clicks", "CTR", "CPC", "Installs", "Signups", "Leads", "Cost per lead", "Purchases", "Calls", "Messages", "Video views", "App sales (est.)", "What to do"]}>
                    {list.map((a) => (
                      <tr key={a.id}>
                        <td className="max-w-[300px]"><div className="flex items-center gap-2.5"><Thumb src={a.thumb} video={a.video} />
                          <div className="min-w-0"><div className="flex items-center gap-1"><span className="truncate font-semibold text-ink" title={a.name}>{a.name}</span>{a.preview && <a href={a.preview} target="_blank" rel="noreferrer" aria-label={`Preview ${a.name}`} className="shrink-0 text-mute hover:text-brand"><ExternalLink className="h-3.5 w-3.5" /></a>}</div>
                            <div className="truncate text-[11.5px] text-mute" title={`${a.campaign} › ${a.adset}`}>{a.campaign} › {a.adset}</div></div></div></td>
                        <td className="whitespace-nowrap"><StatusBadge s={a.status} /></td>
                        <td className="tabular-nums font-semibold text-ink">{m(a.spend)}</td><td className="tabular-nums">{n(a.impressions)}</td><td className="tabular-nums">{n(a.reach)}</td>
                        <td className={`tabular-nums ${a.frequency >= 3.5 ? "font-semibold text-amber-700" : ""}`}>{a.frequency.toFixed(1)}</td><td className="tabular-nums">{n(a.clicks)}</td>
                        <td className="tabular-nums">{pc(a.ctr)}</td><td className="tabular-nums">{m(a.cpc)}</td><td className="tabular-nums">{n(a.installs)}</td><td className="tabular-nums">{n(a.signups)}</td><td className="tabular-nums">{n(a.leads)}</td>
                        <td className="tabular-nums">{a.leads ? m(a.cpl) : "—"}</td><td className="tabular-nums">{n(a.purchases)}</td><td className="tabular-nums">{n(a.calls)}</td><td className="tabular-nums">{n(a.messages)}</td><td className="tabular-nums">{n(a.videoViews)}</td>
                        <td className="tabular-nums font-semibold text-emerald-700">{(() => { const s = adSales(a); return s && s.n >= 0.05 ? `${s.n.toFixed(1)} · ${m(s.amount)}` : "—"; })()}</td>
                        <td><div className="flex max-w-[260px] flex-wrap gap-1">{flags(a, avgCpl, avgCtr, avgCpi).map(([t, l]) => <Badge key={l} tone={t}>{l}</Badge>)}</div></td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            );
          })()}

          {tab === "creatives" && <Creatives ads={r.ads} m={m} range={range} />}

          {tab === "audience" && (
            <>
              <div className="grid items-start gap-3 lg:grid-cols-2">
                <Breakdown title="Facebook, Instagram, Messenger" icon={<Radio />} rows={r.platform} m={m} />
                <Breakdown title="Placements" icon={<Radio />} rows={r.placement.slice(0, 15)} m={m} />
                <Breakdown title="States and regions" icon={<Target />} rows={r.region.slice(0, 15)} m={m} />
                <Breakdown title="Devices" icon={<Smartphone />} rows={r.device} m={m} />
                <Breakdown title="Gender" icon={<Users />} rows={group(r.age, (l) => l.split(" · ")[1] ?? "Unknown")} m={m} />
                <Breakdown title="Age" icon={<Users />} rows={group(r.age, (l) => l.split(" · ")[0])} m={m} />
              </div>
              <Card title="Hour of day" icon={<Activity />} className="mt-3" sub="Clicks by hour in your ad account's time zone · put more budget where the tall bars are">
                {r.hours.length === 0 ? <Empty title="No hourly data for this period" /> : <Columns data={r.hours.map((h) => ({ label: hour12(Number(h.label.slice(0, 2))).replace(" ", ""), value: h.clicks, hint: `${hour12(Number(h.label.slice(0, 2)))}: ${n(h.clicks)} clicks · ${n(h.leads)} leads · ${m(h.spend)}` }))} color="#3b82f6" />}
              </Card>
            </>
          )}

          {tab === "sales" && app && (
            <Card title="Where purchases came from" icon={<GraduationCap />} pad={false} sub={`${range} · every purchase in your app, split into ads and general`}
              info={<ul><li><b>From ads (tracked)</b>: came through an ad link tagged with utm_source or a Meta lead form.</li><li><b>Likely from ads</b>: a new app signup on a day your ads were spending, who bought within 30 days.</li><li><b>General</b>: older students, renewals, imports, signups on days without ads.</li></ul>}>
              <div className="grid gap-3 border-b border-line p-3 sm:grid-cols-3">
                {([["tracked", "From ads (tracked)", "text-emerald-700"], ["likely", "Likely from ads", "text-blue-700"], ["general", "General", "text-copy"]] as const).map(([k, l, c]) => (
                  <div key={k} className="rounded-xl bg-gray-50 p-3">
                    <div className="text-[11.5px] text-mute">{l}</div>
                    <div className={`whitespace-nowrap text-[18px] font-bold ${c}`}>{n(app.split[k].n)} <span className="text-[13px] font-semibold">· {m(app.split[k].amount)}</span></div>
                    <div className="text-[11.5px] text-mute">{app.n ? Math.round((app.split[k].n / app.n) * 100) : 0}% of purchases</div>
                  </div>
                ))}
              </div>
              {app.list.length === 0 ? <Empty title="No purchases in this period" /> : (
                <Table head={["When", "Student", "Course", "Amount", "Came from", "Signed up"]}>
                  {app.list.map((x, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{fmtDate(x.at, tz, true)}</td><td className="max-w-[220px] truncate">{x.email}</td>
                      <td className="max-w-[220px] truncate" title={x.course}>{x.course || "—"}</td><td className="tabular-nums font-semibold text-ink">{m(x.amount)}</td>
                      <td><Badge tone={x.origin === "tracked" ? "green" : x.origin === "likely" ? "blue" : "gray"}>{x.origin === "tracked" ? "Ads (tracked)" : x.origin === "likely" ? "Likely ads" : "General"}</Badge></td>
                      <td className="whitespace-nowrap">{x.signup}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          )}
        </>
      )}
    </>
  );
}

type App = Awaited<ReturnType<typeof appPurchases>> | null;
function Overview({ r, m, vs, range, before, app }: { r: NonNullable<Awaited<ReturnType<typeof liveReport>>>; m: (v: number) => string; vs: string; range: string; before: string; app: App }) {
  const a = r.now, b = r.before, ch = (x: number, y: number) => (y ? Math.round(((x - y) / Math.abs(y)) * 100) : null);
  const st = (label: string, icon: React.ReactNode, tone: string, k: keyof MetaNumbers, f: (v: number) => string, sub?: string, invert?: boolean) =>
    <Stat key={label} icon={icon} tone={tone} label={label} value={f(a[k])} change={ch(a[k], b[k])} invert={invert} sub={sub ?? vs} />;
  const appRoas = a.spend && app?.amount ? app.amount / a.spend : 0;
  return (
    <>
      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-6">
        {st("Spend", <Wallet />, "pink", "spend", m)}
        {st("Revenue (Meta)", <BadgeIndianRupee />, "green", "value", m, a.spend && a.value ? `${(a.value / a.spend).toFixed(1)}× return` : vs)}
        <Stat icon={<GraduationCap />} tone="green" label="App sales" value={app ? m(app.amount) : "—"} sub={app?.n ? `${n(app.n)} purchases · ${appRoas ? `${appRoas.toFixed(1)}×` : "—"}` : "None recorded"} />
        {st("Impressions (views)", <Eye />, "purple", "impressions", n, `${m(a.cpm)} per 1,000`)}
        {st("Reach (delivered to)", <Users />, "blue", "reach", n, `Seen ${a.frequency.toFixed(1)}× each`)}
        {st("Clicks", <MousePointerClick />, "orange", "clicks", n, `CTR ${pc(a.ctr)}`)}
        {st("Link clicks", <MousePointerClick />, "orange", "linkClicks", n)}
        {st("Cost per click", <Target />, "teal", "cpc", m, "Lower is better", true)}
        {st("App installs", <Smartphone />, "gray", "installs", n, a.installs ? `${m(a.spend / a.installs)} each` : vs)}
        {st("Signups", <UserPlus />, "green", "signups", n)}
        {st("Leads", <UserPlus />, "teal", "leads", n, a.leads ? `${m(a.cpl)} each` : vs)}
        {st("Purchases (Meta)", <ShoppingCart />, "blue", "purchases", n, a.purchases ? `${m(a.cpp)} each` : vs)}
        {st("Calls", <Phone />, "green", "calls", n)}
        {st("Messages", <MessageCircle />, "blue", "messages", n)}
        {st("Video views (3s)", <Play />, "red", "videoViews", n)}
        {st("ThruPlays", <Film />, "red", "thruplays", n)}
        {st("Landing page views", <Eye />, "purple", "landing", n)}
        {st("Engagement", <TrendingUp />, "pink", "engagement", n)}
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Card title="Day by day" icon={<Activity />} className="lg:col-span-2" sub={range}>
          {r.daily.length < 2 ? <Empty title="Pick a longer period for a trend" desc="Today and Yesterday are single days." /> :
            <AreaChart independent labels={r.daily.map((d) => d.date.slice(5))} series={[
              { name: "Spend", color: "#ec4899", values: r.daily.map((d) => d.spend), money: true },
              { name: "Clicks", color: "#f59e0b", values: r.daily.map((d) => d.clicks) },
              { name: "Results", color: "#10b981", values: r.daily.map((d) => metaResults(d)) },
            ]} />}
        </Card>
        <Card title="Where ads were shown" icon={<Radio />} sub="Spend by app">
          {r.platform.length === 0 ? <Empty title="No delivery" /> : <Donut money data={r.platform.map((p) => ({ label: p.label, value: Math.round(p.spend) }))} />}
        </Card>
      </div>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Compare nowLabel={range} beforeLabel={before} rows={[
          ["Spend", a.spend, b.spend, m], ["Revenue (Meta)", a.value, b.value, m], ["Impressions", a.impressions, b.impressions, n], ["Reach", a.reach, b.reach, n],
          ["Clicks", a.clicks, b.clicks, n], ["CTR", a.ctr, b.ctr, pc], ["Cost per click", a.cpc, b.cpc, m, true], ["Cost per 1,000", a.cpm, b.cpm, m, true],
          ["Installs", a.installs, b.installs, n], ["Signups", a.signups, b.signups, n], ["Leads", a.leads, b.leads, n], ["Cost per lead", a.cpl, b.cpl, m, true],
          ["Purchases", a.purchases, b.purchases, n], ["Calls", a.calls, b.calls, n], ["Messages", a.messages, b.messages, n], ["Video views", a.videoViews, b.videoViews, n],
        ]} />
        <Card title="Best ads this period" icon={<Flame />} sub="Most results for the money" pad={false}>
          <TopAds ads={r.ads} m={m} />
        </Card>
      </div>
    </>
  );
}

const results = (a: AdLine) => metaResults(a);
function TopAds({ ads, m }: { ads: AdLine[]; m: (v: number) => string }) {
  const top = ads.filter((a) => a.spend > 0).sort((x, y) => results(y) - results(x) || y.ctr - x.ctr).slice(0, 6);
  if (!top.length) return <Empty title="No ad delivery in this period" />;
  return (
    <ul className="divide-y divide-line">
      {top.map((a) => (
        <li key={a.id} className="flex items-center gap-2.5 px-3 py-2">
          <Thumb src={a.thumb} video={a.video} />
          <div className="min-w-0 flex-1"><div className="truncate text-[12.5px] font-semibold text-ink" title={a.name}>{a.name}</div><div className="truncate text-[11px] text-mute">{a.campaign}</div></div>
          <div className="shrink-0 text-right text-[11.5px]"><div className="whitespace-nowrap font-semibold text-ink tabular-nums">{n(results(a))} results</div><div className="whitespace-nowrap text-mute tabular-nums">{m(a.spend)} · CTR {pc(a.ctr)}</div></div>
        </li>
      ))}
    </ul>
  );
}

function Creatives({ ads, m, range }: { ads: AdLine[]; m: (v: number) => string; range: string }) {
  const live = ads.filter((a) => a.spend > 0 || a.impressions > 0).sort((x, y) => results(y) - results(x) || y.ctr - x.ctr);
  const kind = (v: boolean) => live.filter((a) => a.video === v).reduce((o, a) => ({ n: o.n + 1, spend: o.spend + a.spend, imp: o.imp + a.impressions, clk: o.clk + a.clicks, res: o.res + results(a) }), { n: 0, spend: 0, imp: 0, clk: 0, res: 0 });
  const img = kind(false), vid = kind(true);
  return (
    <>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        {([["Images", ImageIcon, img], ["Videos", Film, vid]] as const).map(([l, I, k]) => (
          <div key={l} className="card flex items-center gap-3 p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 text-white"><I className="h-5 w-5" /></span>
            <div className="min-w-0 text-[12px]"><div className="font-bold text-ink">{l}: {n(k.n)} ads</div>
              <div className="text-mute">{m(k.spend)} · CTR {pc(k.imp ? (k.clk / k.imp) * 100 : 0)} · {n(k.res)} results{k.res ? ` · ${m(k.spend / k.res)} each` : ""}</div></div>
          </div>
        ))}
      </div>
      {live.length === 0 ? <Card><Empty title="No ad delivery in this period" /></Card> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {live.slice(0, 24).map((a, i) => (
            <article key={a.id} className="card overflow-hidden">
              <div className="relative aspect-square bg-gray-100">
                {a.image && <img src={a.image} alt="" className="h-full w-full object-cover" loading="lazy" />}
                <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">#{i + 1}</span>
                <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-ink">{a.video ? <><Play className="h-3 w-3" />Video</> : <><ImageIcon className="h-3 w-3" />Image</>}</span>
              </div>
              <div className="p-2.5 text-[11.5px]">
                <div className="flex items-center gap-1"><b className="truncate text-[12.5px] text-ink" title={a.name}>{a.name}</b>{a.preview && <a href={a.preview} target="_blank" rel="noreferrer" aria-label={`Preview ${a.name}`} className="ml-auto shrink-0 text-mute hover:text-brand"><ExternalLink className="h-3.5 w-3.5" /></a>}</div>
                {a.text && <p className="mt-0.5 line-clamp-2 text-mute" title={a.text}>{a.text}</p>}
                <dl className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums">
                  <dt className="text-mute">Spend</dt><dd className="text-right font-semibold text-ink">{m(a.spend)}</dd>
                  <dt className="text-mute">Results</dt><dd className="text-right font-semibold text-ink">{n(results(a))}</dd>
                  <dt className="text-mute">CTR</dt><dd className="text-right">{pc(a.ctr)}</dd>
                  <dt className="text-mute">{a.video ? "Video views" : "Clicks"}</dt><dd className="text-right">{n(a.video ? a.videoViews : a.clicks)}</dd>
                </dl>
                <div className="mt-1.5"><StatusBadge s={a.status} /></div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="hint mt-2">{range} · ranked by results (purchases, installs, leads, calls, messages), then CTR.</p>
    </>
  );
}

function Breakdown({ title, icon, rows, m }: { title: string; icon: React.ReactNode; rows: Slice[]; m: (v: number) => string }) {
  return (
    <Card title={title} icon={icon} sub="Spend, with clicks and results">
      {rows.length === 0 ? <Empty title="No data for this period" /> : <RankBars color="#3b82f6" data={rows.map((s) => ({ key: s.label, label: s.label, value: Math.round(s.spend), sub: `· ${n(s.clicks)} clicks · ${n(metaResults(s))} results${s.leads ? ` · ${m(s.cpl)}/lead` : ""}` }))} money />}
    </Card>
  );
}

/** Adds up slices that share a label part, e.g. all ages of one gender. */
function group(rows: Slice[], key: (label: string) => string): Slice[] {
  const out = new Map<string, Slice>();
  for (const r of rows) {
    const k = key(r.label), o = out.get(k);
    if (!o) { out.set(k, { ...r, label: k }); continue; }
    const s = { ...o };
    for (const f of ["spend", "clicks", "leads", "impressions", "installs", "purchases", "calls", "messages"] as const) s[f] = o[f] + r[f];
    s.cpl = s.leads ? s.spend / s.leads : 0;
    out.set(k, s);
  }
  return [...out.values()].sort((a, b) => b.spend - a.spend);
}

const ACT: Record<string, string> = {
  purchase: "Purchases", omni_purchase: "Purchases (all)", "offsite_conversion.fb_pixel_purchase": "Website purchases", "app_custom_event.fb_mobile_purchase": "App purchases",
  mobile_app_install: "App installs", omni_app_install: "App installs (all)", lead: "Leads", "onsite_conversion.lead_grouped": "Instant-form leads", "offsite_conversion.fb_pixel_lead": "Website leads",
  complete_registration: "Signups", omni_complete_registration: "Signups (all)", "app_custom_event.fb_mobile_complete_registration": "App signups", link_click: "Link clicks",
  landing_page_view: "Landing page views", video_view: "Video views (3s)", post_engagement: "Post engagement", page_engagement: "Page engagement", post_reaction: "Reactions", comment: "Comments",
  "onsite_conversion.post_save": "Saves", post: "Shares", "onsite_conversion.messaging_conversation_started_7d": "Chats started", click_to_call_native_call_placed: "Calls placed",
  "app_custom_event.fb_mobile_activate_app": "App opens", "app_custom_event.fb_mobile_add_to_cart": "App add to cart", "app_custom_event.fb_mobile_initiated_checkout": "App checkouts started",
};
const actLabel = (t: string) => ACT[t] ?? t.split(".").pop()!.replace(/^fb_(mobile|pixel)_/, "").replace(/_/g, " ").replace(/^\w/, (x) => x.toUpperCase());

/** One campaign on its own: numbers vs before, purchases, placements, where each ad ran, ad sets and ads. */
function CampaignView({ c, d, r, app, m, vs, range, before, qs }: { c: CampaignLine; d: CampaignDetail | null; r: NonNullable<Awaited<ReturnType<typeof liveReport>>>; app: App; m: (v: number) => string; vs: string; range: string; before: string; qs: (x: Record<string, string>) => string }) {
  const b = c.before, est = app?.byCampaign.get(c.name.toLowerCase());
  const st = (label: string, icon: React.ReactNode, tone: string, k: keyof MetaNumbers, f: (v: number) => string, sub?: string, invert?: boolean) =>
    <Stat key={label} icon={icon} tone={tone} label={label} value={f(c[k])} change={pct(c[k], b[k])} invert={invert} sub={sub ?? vs} />;
  const sets = r.adsets.filter((a) => a.campaignId === c.id), ads = r.ads.filter((a) => a.campaignId === c.id);
  const adSpend = ads.reduce((t, a) => t + a.spend, 0);
  return (
    <>
      <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
        <Link href={qs({ c: "", st: "" })} className="btn btn-sm !flex-none">← All campaigns</Link>
        <div className="min-w-0 flex-1"><h2 className="truncate text-[15px] font-bold text-ink" title={c.name}>{c.name}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute"><StatusBadge s={c.status} />{c.objective && <span>Objective: {c.objective}</span>}{c.budget > 0 && <span>· Budget {m(c.budget)}</span>}<span>· {sets.length} ad sets · {ads.length} ads</span>
            {r.stalled.some((x) => x.id === c.id) && <Badge tone="red">not spending</Badge>}</div></div>
      </div>

      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-6">
        {st("Spend", <Wallet />, "pink", "spend", m)}
        {st("Purchases (Meta)", <ShoppingCart />, "blue", "purchases", n, c.purchases ? `${m(c.cpp)} each` : vs)}
        {st("Purchase value (Meta)", <BadgeIndianRupee />, "green", "value", m, c.spend && c.value ? `${(c.value / c.spend).toFixed(1)}× return` : vs)}
        <Stat icon={<GraduationCap />} tone="green" label="App sales (est.)" value={est && est.appSales >= 0.05 ? m(est.appRevenue) : "—"} sub={est && est.appSales >= 0.05 ? `${est.appSales.toFixed(1)} sales · ${c.spend ? `${(est.appRevenue / c.spend).toFixed(1)}×` : "—"}` : "None matched"} />
        {st("Impressions (views)", <Eye />, "purple", "impressions", n, `${m(c.cpm)} per 1,000`)}
        {st("Reach", <Users />, "blue", "reach", n, `Seen ${c.frequency.toFixed(1)}× each`)}
        {st("Clicks", <MousePointerClick />, "orange", "clicks", n, `CTR ${pc(c.ctr)}`)}
        {st("Cost per click", <Target />, "teal", "cpc", m, "Lower is better", true)}
        {st("App installs", <Smartphone />, "gray", "installs", n, c.installs ? `${m(c.spend / c.installs)} each` : vs)}
        {st("Signups", <UserPlus />, "green", "signups", n)}
        {st("Leads", <UserPlus />, "teal", "leads", n, c.leads ? `${m(c.cpl)} each` : vs)}
        {st("Calls", <Phone />, "green", "calls", n)}
        {st("Messages", <MessageCircle />, "blue", "messages", n)}
        {st("Video views (3s)", <Play />, "red", "videoViews", n)}
        {st("ThruPlays", <Film />, "red", "thruplays", n)}
        {st("Landing page views", <Eye />, "purple", "landing", n)}
        {st("Link clicks", <MousePointerClick />, "orange", "linkClicks", n)}
        {st("Engagement", <TrendingUp />, "pink", "engagement", n)}
      </div>

      {!d ? <Card><Empty title="Meta did not send this campaign's breakdowns" desc="Press Refresh in a minute." /></Card> : (
        <>
          <div className="grid items-start gap-3 lg:grid-cols-3">
            <Card title="Day by day" icon={<Activity />} className="lg:col-span-2" sub={range}>
              {d.daily.length < 2 ? <Empty title="Pick a longer period for a trend" desc="Today and Yesterday are single days." /> :
                <AreaChart independent labels={d.daily.map((x) => x.date.slice(5))} series={[
                  { name: "Spend", color: "#ec4899", values: d.daily.map((x) => x.spend), money: true },
                  { name: "Clicks", color: "#f59e0b", values: d.daily.map((x) => x.clicks) },
                  { name: "Results", color: "#10b981", values: d.daily.map((x) => metaResults(x)) },
                ]} />}
            </Card>
            <Card title="Facebook, Instagram, Messenger" icon={<Radio />} sub="Spend by app">
              {d.platform.length === 0 ? <Empty title="No delivery" /> : <Donut money data={d.platform.map((p) => ({ label: p.label, value: Math.round(p.spend) }))} />}
            </Card>
          </div>

          <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
            <Card title="Purchases and results from this campaign" icon={<ShoppingCart />} pad={false} sub={`Everything Meta counted · ${range}`}>
              {d.actions.length === 0 ? <Empty title="No results in this period" /> : (
                <Table head={["Result", "Count", "Cost each", "Value"]}>
                  {d.actions.map((a) => <tr key={a.type}><td className="font-medium text-ink" title={a.type}>{actLabel(a.type)}</td><td className="tabular-nums font-semibold text-ink">{n(a.n)}</td><td className="tabular-nums">{c.spend ? m(c.spend / a.n) : "—"}</td><td className="tabular-nums">{a.value ? m(a.value) : "—"}</td></tr>)}
                </Table>
              )}
            </Card>
            <Compare nowLabel={range} beforeLabel={before} rows={[
              ["Spend", c.spend, b.spend, m], ["Purchases", c.purchases, b.purchases, n], ["Purchase value", c.value, b.value, m], ["Impressions", c.impressions, b.impressions, n], ["Reach", c.reach, b.reach, n],
              ["Clicks", c.clicks, b.clicks, n], ["CTR", c.ctr, b.ctr, pc], ["Cost per click", c.cpc, b.cpc, m, true], ["Installs", c.installs, b.installs, n], ["Signups", c.signups, b.signups, n],
              ["Leads", c.leads, b.leads, n], ["Cost per lead", c.cpl, b.cpl, m, true], ["Calls", c.calls, b.calls, n], ["Messages", c.messages, b.messages, n], ["Video views", c.videoViews, b.videoViews, n],
            ]} />
          </div>

          <Card title="Ads in this campaign and where each one ran" icon={<Flame />} pad={false} className="mt-3" sub={`${range} · placements are the apps and spots Meta showed the ad in, by share of spend`}>
            {ads.length === 0 ? <Empty title="No ads in this campaign" /> : (
              <Table head={["Ad", "Status", "Where it ran", "Spend", "Impressions", "Clicks", "CTR", "Results", "Installs", "Leads", "Purchases", "Purchase value", "App sales (est.)"]}>
                {ads.map((a) => { const pl = d.adPlaces[a.id] ?? [], share = est && adSpend ? { n: est.appSales * a.spend / adSpend, v: est.appRevenue * a.spend / adSpend } : null; return (
                  <tr key={a.id}>
                    <td className="max-w-[280px]"><div className="flex items-center gap-2.5"><Thumb src={a.thumb} video={a.video} />
                      <div className="min-w-0"><div className="flex items-center gap-1"><span className="truncate font-semibold text-ink" title={a.name}>{a.name}</span>{a.preview && <a href={a.preview} target="_blank" rel="noreferrer" aria-label={`Preview ${a.name}`} className="shrink-0 text-mute hover:text-brand"><ExternalLink className="h-3.5 w-3.5" /></a>}</div>
                        <div className="truncate text-[11.5px] text-mute" title={a.adset}>{a.adset}</div></div></div></td>
                    <td className="whitespace-nowrap"><StatusBadge s={a.status} /></td>
                    <td><div className="flex max-w-[300px] flex-wrap gap-1">{pl.length === 0 ? <span className="text-mute">—</span> : pl.slice(0, 4).map((p) => <span key={p.label} className="whitespace-nowrap rounded-full bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-800" title={`${m(p.spend)} · ${n(p.impressions)} views · ${n(p.clicks)} clicks · ${n(metaResults(p))} results`}>{p.label} <b className="tabular-nums">{a.spend ? Math.round((p.spend / a.spend) * 100) : 0}%</b></span>)}{pl.length > 4 && <span className="text-[11px] text-mute">+{pl.length - 4}</span>}</div></td>
                    <td className="tabular-nums font-semibold text-ink">{m(a.spend)}</td><td className="tabular-nums">{n(a.impressions)}</td><td className="tabular-nums">{n(a.clicks)}</td><td className="tabular-nums">{pc(a.ctr)}</td>
                    <td className="tabular-nums">{n(metaResults(a))}</td><td className="tabular-nums">{n(a.installs)}</td><td className="tabular-nums">{n(a.leads)}</td><td className="tabular-nums">{n(a.purchases)}</td><td className="tabular-nums">{a.value ? m(a.value) : "—"}</td>
                    <td className="tabular-nums font-semibold text-emerald-700">{share && share.n >= 0.05 ? `${share.n.toFixed(1)} · ${m(share.v)}` : "—"}</td>
                  </tr>); })}
              </Table>
            )}
          </Card>

          <Card title="Ad sets in this campaign" icon={<Layers />} pad={false} className="mt-3" sub={range}>
            {sets.length === 0 ? <Empty title="No ad sets" /> : (
              <Table head={["Ad set", "Status", "Optimised for", "Budget", "Spend", "Impressions", "Reach", "Freq.", "Clicks", "CTR", "Installs", "Leads", "Purchases"]}>
                {sets.map((a) => (
                  <tr key={a.id}>
                    <td className="max-w-[260px]"><Link href={qs({ tab: "ads", as: a.id, c: "" })} className="block truncate font-semibold text-brand hover:underline" title={a.name}>{a.name}</Link></td>
                    <td className="whitespace-nowrap"><StatusBadge s={a.status} /></td><td className="whitespace-nowrap">{a.goal || "—"}</td><td className="tabular-nums">{a.budget ? m(a.budget) : "Campaign budget"}</td>
                    <td className="tabular-nums font-semibold text-ink">{m(a.spend)}</td><td className="tabular-nums">{n(a.impressions)}</td><td className="tabular-nums">{n(a.reach)}</td>
                    <td className={`tabular-nums ${a.frequency >= 3.5 ? "font-semibold text-amber-700" : ""}`}>{a.frequency.toFixed(1)}</td><td className="tabular-nums">{n(a.clicks)}</td><td className="tabular-nums">{pc(a.ctr)}</td>
                    <td className="tabular-nums">{n(a.installs)}</td><td className="tabular-nums">{n(a.leads)}</td><td className="tabular-nums">{n(a.purchases)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
            <Breakdown title="Placements" icon={<Radio />} rows={d.placement.slice(0, 15)} m={m} />
            <Breakdown title="States and regions" icon={<Target />} rows={d.region.slice(0, 15)} m={m} />
            <Breakdown title="Devices" icon={<Smartphone />} rows={d.device} m={m} />
            <Breakdown title="Gender" icon={<Users />} rows={group(d.age, (l) => l.split(" · ")[1] ?? "Unknown")} m={m} />
            <Breakdown title="Age" icon={<Users />} rows={group(d.age, (l) => l.split(" · ")[0])} m={m} />
            <Card title="Hour of day" icon={<Activity />} sub="Clicks by hour in your ad account's time zone">
              {d.hours.length === 0 ? <Empty title="No hourly data for this period" /> : <Columns data={d.hours.map((h) => ({ label: hour12(Number(h.label.slice(0, 2))).replace(" ", ""), value: h.clicks, hint: `${hour12(Number(h.label.slice(0, 2)))}: ${n(h.clicks)} clicks · ${n(h.leads)} leads · ${m(h.spend)}` }))} color="#3b82f6" />}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
