import Link from "next/link";
import { Activity, BadgeIndianRupee, CircleAlert, GraduationCap, TrendingUp, Eye, Flame, MousePointerClick, Radio, RefreshCw, ShoppingCart, Smartphone, Target, TrendingDown, UserPlus, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { fmtDate, hour12 } from "@/lib/pure";
import { appPurchases, liveReport, type AdLine, type Period, type Slice } from "@/lib/meta-live";
import { Badge, Card, Empty, PageHeader, Stat, Table, change } from "@/components/ui";
import { AutoRefresh } from "@/components/client";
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
      <PageHeader title="Live ads report" icon={<Activity />} tone="pink" desc={r ? `${r.account} · from Meta ${fmtDate(r.fetchedAt, ctx.ws.timezone, true)} · updates every 5 minutes` : "Straight from your Meta ad account"}
        info={<><p>Read live from Meta each time you open it (kept for 5 minutes, and the page refreshes itself every 5 minutes while open). Meta itself updates numbers every 15–30 minutes.</p><ul><li><b>Leads and purchases</b> are what Meta counts. For sales your app recorded, see <b>Ads: Meta &amp; Google → What your ads really sold</b>.</li><li>Ad warnings are rules of thumb: check before you switch an ad off.</li></ul></>}>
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
          {(r.stalled.length > 0 || r.accountIssue) && (
            <div role="alert" className="mb-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <b>{r.stalled.length ? `${r.stalled.length} campaign${r.stalled.length > 1 ? "s are" : " is"} switched on but spent nothing in the last 3 days.` : "Meta reports a problem with the ad account."}</b>
                {r.accountIssue && <> {r.accountIssue}</>}
                {r.stalled.length > 0 && <div className="mt-0.5">{r.stalled.map((c) => c.name).join(" · ")}</div>}
                <div className="mt-0.5 text-amber-800">In Ads Manager check the payment method, the account spending limit, the campaign and ad set end dates, and whether any ad was rejected.</div>
              </div>
            </div>
          )}
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
            <Stat icon={<BadgeIndianRupee />} tone="pink" label="Spend" value={m(r.now.spend)} change={change(r.now.spend, r.before.spend)} sub={vsLabel} />
            <Stat icon={<Users />} tone="blue" label="Reach" value={n(r.now.reach)} sub={`Seen ${r.now.frequency.toFixed(1)}× each`} />
            <Stat icon={<Eye />} tone="purple" label="Impressions" value={n(r.now.impressions)} sub={`${m(r.now.cpm)} per 1,000`} />
            <Stat icon={<MousePointerClick />} tone="orange" label="Clicks" value={n(r.now.clicks)} change={change(r.now.clicks, r.before.clicks)} sub={`CTR ${pc(r.now.ctr)}`} />
            <Stat icon={<Target />} tone="teal" label="Cost per click" value={m(r.now.cpc)} change={r.before.cpc ? -(change(r.now.cpc, r.before.cpc) ?? 0) : null} sub="Lower is better" />
            <Stat icon={<UserPlus />} tone="green" label="Leads" value={n(r.now.leads)} change={change(r.now.leads, r.before.leads)} sub={r.now.leads ? `${m(r.now.cpl)} each` : "—"} />
            <Stat icon={<ShoppingCart />} tone="blue" label="Purchases (Meta)" value={n(r.now.purchases)} sub={r.now.value ? `${m(r.now.value)} value` : r.now.purchases ? `${m(r.now.cpp)} each` : "Turn on the Pixel"} />
            <Stat icon={<GraduationCap />} tone="green" label="Purchases (your app)" value={n(app?.n ?? 0)} sub={app?.n ? (r.now.spend > 0 ? `${m(app.amount)} · ${m(r.now.spend / app.n)} ad cost each` : m(app.amount)) : "No sales recorded in this period"} />
            <Stat icon={<TrendingUp />} tone="teal" label="Real return" value={r.now.spend && app?.amount ? `${(app.amount / r.now.spend).toFixed(1)}×` : "—"} sub="App sales ÷ Meta spend" />
            <Stat icon={<Smartphone />} tone="gray" label="App installs" value={n(r.now.installs)} sub={r.now.installs ? `${m(r.now.spend / r.now.installs)} each` : r.now.landing ? `${n(r.now.landing)} page views` : undefined} />
          </div>

          {app && (
            <Card title="Where purchases came from" icon={<GraduationCap />} pad={false} className="mb-3"
              sub="Every purchase in your app, split into ads and general"
              info={<><ul><li><b>From ads (tracked)</b>: the student came through an ad link tagged with utm_source (facebook, instagram, google) or a Meta lead form. Exact.</li><li><b>Likely from ads</b>: a new student whose app signup arrived on a day your Meta or Google ads were spending, and who bought within 30 days. Your app does not tell us the ad itself, so this is the best estimate.</li><li><b>General</b>: older students, renewals, imported students and signups on days without ads.</li></ul><p>Tag every ad link with utm_source to move more sales into &ldquo;tracked&rdquo;.</p></>}>
              <div className="grid gap-3 border-b border-line p-3 sm:grid-cols-3">
                {([["tracked", "From ads (tracked)", "text-emerald-700", "green"], ["likely", "Likely from ads", "text-blue-700", "blue"], ["general", "General", "text-copy", "gray"]] as const).map(([k, l, c]) => (
                  <div key={k} className="rounded-xl bg-gray-50 p-3">
                    <div className="text-[11.5px] text-mute">{l}</div>
                    <div className={`text-[18px] font-bold ${c}`}>{n(app.split[k].n)} <span className="text-[13px] font-semibold">· {m(app.split[k].amount)}</span></div>
                    <div className="text-[11.5px] text-mute">{app.n ? Math.round((app.split[k].n / app.n) * 100) : 0}% of purchases</div>
                  </div>
                ))}
              </div>
              {(() => { const adSalesN = app.split.tracked.n + app.split.likely.n, adRev = app.split.tracked.amount + app.split.likely.amount;
                return adSalesN > 0 && r.now.spend > 0 ? <p className="px-3 pt-3 text-[12.5px]">Ads brought <b>{n(adSalesN)}</b> purchases worth <b>{m(adRev)}</b> for <b>{m(r.now.spend)}</b> of Meta spend: <b>{m(r.now.spend / adSalesN)}</b> per ad sale, <b>{(adRev / r.now.spend).toFixed(1)}×</b> return.</p> : null; })()}
              {app.list.length === 0 ? <Empty title="No purchases in this period" /> : (
                <Table head={["When", "Student", "Course", "Amount", "Came from", "Signed up"]}>
                  {app.list.map((x, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{fmtDate(x.at, ctx.ws.timezone, true)}</td>
                      <td className="max-w-[220px] truncate">{x.email}</td>
                      <td className="max-w-[220px] truncate" title={x.course}>{x.course || "—"}</td>
                      <td className="tabular-nums font-semibold text-ink">{m(x.amount)}</td>
                      <td><Badge tone={x.origin === "tracked" ? "green" : x.origin === "likely" ? "blue" : "gray"}>{x.origin === "tracked" ? "Ads (tracked)" : x.origin === "likely" ? "Likely ads" : "General"}</Badge></td>
                      <td className="whitespace-nowrap">{x.signup}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          )}

          <AutoRefresh minutes={5} />
          <Card title="Campaigns" icon={<Target />} pad={false} className="mb-3" sub="Status, budget and results per campaign · click a campaign to see only its ads">
            {r.campaigns.length === 0 ? <Empty title="No campaigns in this period" /> : (
              <Table head={["Campaign", "Status", "Objective", "Daily budget", "Spend", "Reach", "Freq.", "CTR", "CPC", "Installs", "Cost per install", "Leads", "Cost per lead", "Purchases (Meta)", "App sales (est.)", "Return"]}>
                {r.campaigns.map((c) => {
                  const est = app?.byCampaign.get(c.name.toLowerCase());
                  return (
                    <tr key={c.id} className={sp.c === c.id ? "bg-indigo-50/60" : undefined}>
                      <td className="max-w-[280px]"><Link href={`${base}?p=${period}${sp.c === c.id ? "" : `&c=${c.id}`}`} className="block truncate font-semibold text-brand hover:underline" title={c.name}>{c.name}</Link></td>
                      <td><Badge tone={c.status === "ACTIVE" ? "green" : c.status.includes("PAUSED") ? "orange" : "gray"}>{c.status ? c.status.toLowerCase().replace(/_/g, " ") : "—"}</Badge>{r.stalled.some((x) => x.id === c.id) && <> <Badge tone="red">not spending</Badge></>}</td>
                      <td className="whitespace-nowrap">{c.objective || "—"}</td>
                      <td className="tabular-nums">{c.budget ? m(c.budget) : "—"}</td>
                      <td className="tabular-nums font-semibold text-ink">{m(c.spend)}</td><td className="tabular-nums">{n(c.reach)}</td>
                      <td className={`tabular-nums ${c.frequency >= 3.5 ? "font-semibold text-amber-700" : ""}`}>{c.frequency.toFixed(1)}</td>
                      <td className="tabular-nums">{pc(c.ctr)}</td><td className="tabular-nums">{m(c.cpc)}</td>
                      <td className="tabular-nums">{n(c.installs)}</td><td className="tabular-nums">{c.installs ? m(c.spend / c.installs) : "—"}</td>
                      <td className="tabular-nums">{n(c.leads)}</td><td className="tabular-nums">{c.leads ? m(c.cpl) : "—"}</td>
                      <td className="tabular-nums">{n(c.purchases)}</td>
                      <td className="tabular-nums font-semibold text-emerald-700">{est && est.appSales >= 0.05 ? `${est.appSales.toFixed(1)} · ${m(est.appRevenue)}` : "—"}</td>
                      <td className="tabular-nums">{est && c.spend ? `${(est.appRevenue / c.spend).toFixed(1)}×` : "—"}</td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Card>

          <Card title={sp.c ? `Ads in ${r.campaigns.find((c) => c.id === sp.c)?.name ?? "this campaign"}` : "Every ad"} icon={<Flame />} pad={false} sub="Sorted by spend · warnings help you decide what to pause or scale"
            actions={sp.c ? <Link href={`${base}?p=${period}`} className="btn btn-sm">Show all ads</Link> : undefined}>
            {r.ads.length === 0 ? <Empty title="No ad delivery in this period" /> : (() => {
              const campName = sp.c ? r.campaigns.find((c) => c.id === sp.c)?.name : undefined;
              const shown = campName ? r.ads.filter((a) => a.campaign === campName) : r.ads;
              const avgCpl = r.now.cpl, avgCtr = r.now.ctr, avgCpi = r.now.installs ? r.now.spend / r.now.installs : 0;
              return (
                <Table head={["Ad", "Status", "Spend", "Reach", "Freq.", "CTR", "CPC", "Installs", "Cost per install", "Leads", "Cost per lead", "Purchases (Meta)", "App sales (est.)", "What to do"]}>
                  {shown.map((a) => (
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
            <Breakdown title="Gender" icon={<Users />} rows={group(r.age, (l) => l.split(" · ")[1] ?? "Unknown")} m={m} />
            <Breakdown title="Age" icon={<Users />} rows={group(r.age, (l) => l.split(" · ")[0])} m={m} />
            <Breakdown title="Age and gender" icon={<Users />} rows={r.age} m={m} />
            <Breakdown title="States and regions" icon={<Target />} rows={r.region.slice(0, 12)} m={m} />
            <Breakdown title="Placements" icon={<Radio />} rows={r.placement.slice(0, 12)} m={m} />
            <Breakdown title="Devices" icon={<Smartphone />} rows={r.device} m={m} />
          </div>

          <Card title="Hour of day" icon={<Activity />} className="mt-3" sub="Clicks by hour in your ad account's time zone · put more budget where the tall bars are">
            {r.hours.length === 0 ? <Empty title="No hourly data for this period" /> : <Columns data={r.hours.map((h) => ({ label: hour12(Number(h.label.slice(0, 2))).replace(" ", ""), value: h.clicks, hint: `${hour12(Number(h.label.slice(0, 2)))}: ${n(h.clicks)} clicks · ${n(h.leads)} leads · ${m(h.spend)}` }))} color="#ec4899" />}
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

/** Adds up slices that share a label part, e.g. all ages of one gender. */
function group(rows: Slice[], key: (label: string) => string): Slice[] {
  const out = new Map<string, Slice>();
  for (const r of rows) {
    const k = key(r.label), o = out.get(k);
    out.set(k, o ? { ...o, spend: o.spend + r.spend, clicks: o.clicks + r.clicks, leads: o.leads + r.leads, impressions: o.impressions + r.impressions, installs: o.installs + r.installs,
      cpl: (o.leads + r.leads) ? (o.spend + r.spend) / (o.leads + r.leads) : 0 } : { ...r, label: k });
  }
  return [...out.values()].sort((a, b) => b.spend - a.spend);
}
