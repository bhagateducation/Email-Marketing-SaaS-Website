import Link from "next/link";
import { Activity, BadgeIndianRupee, CircleAlert, ExternalLink, Eye, Film, Image as ImageIcon, Layers, LayoutDashboard, ListChecks, MapPin, MousePointerClick, Phone, Play, Radio, Smartphone, Target, Type, Wallet } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { getSetting, q } from "@/lib/db";
import { readAds } from "@/lib/ads";
import { gEmpty, gSum, gTotal, type GReport, type GRow, type GSum } from "@/lib/google-report";
import { AD_PERIODS, fmtDate, periodRange, todayIn, vsLabel, type AdPeriod } from "@/lib/pure";
import { Card, Empty, PageHeader, Stat, Table, Upgrade } from "@/components/ui";
import { AreaChart, Donut, RankBars } from "@/components/charts";
import { Compare, Delta, PeriodTabs, StatusBadge, StatusFilter, Tabs, Thumb, qsFor, statusGroup } from "@/components/ads-report";

export const metadata = { title: "Google Ads" };
const TABS = [["overview", "Overview", LayoutDashboard], ["campaigns", "Campaigns", Target], ["adgroups", "Ad groups", Layers], ["ads", "Ads", Type], ["assets", "Images, videos & text", ImageIcon], ["audience", "Networks, devices & places", Radio], ["conversions", "Conversions", ListChecks]] as const;
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pc = (v: number) => `${v.toFixed(2)}%`;
const NET: Record<string, string> = { SEARCH: "Google Search", SEARCH_PARTNERS: "Search partners", CONTENT: "Display network", YOUTUBE: "YouTube", YOUTUBE_SEARCH: "YouTube search", YOUTUBE_WATCH: "YouTube videos", MIXED: "Cross-network (PMax)", GOOGLE_TV: "Google TV" };
const DEV: Record<string, string> = { MOBILE: "Mobile", DESKTOP: "Computer", TABLET: "Tablet", CONNECTED_TV: "TV", OTHER: "Other" };
const label = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export default async function GoogleAds({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Google Ads reports" points={["Campaigns, ad groups and ads", "Networks, devices and states", "Conversions: installs, signups, purchases"]} />;
  const period = (AD_PERIODS.find(([k]) => k === sp.p)?.[0] ?? "last_7d") as AdPeriod;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "overview";
  const st = ["active", "paused", "other"].includes(sp.st ?? "") ? sp.st! : "";
  const tz = ctx.ws.timezone, cfg = readAds(ctx.ws.ads).google;
  const base = `/${slug}/google-ads`, qs = qsFor(base, sp);
  const pr = periodRange(period, todayIn(tz));
  let rep = cfg ? await getSetting<GReport | null>(`gads:${ctx.ws.id}`, null) : null;
  // An older script sends only daily cost per campaign: show that until the new script runs.
  const basic = !!cfg && !rep;
  if (basic) {
    const rows = await q(`SELECT DATE_FORMAT(spent_on, '%Y-%m-%d') d, ext_key, campaign, amount, clicks, impressions, leads FROM ad_spend WHERE workspace_id=? AND source='google' AND spent_on >= ?`, [ctx.ws.id, pr.prevSince]);
    const names = new Map<string, string>();
    const dc: GRow[] = rows.map((r) => { const k = String(r.ext_key ?? "").split("|")[2] ?? String(r.campaign); names.set(k, String(r.campaign)); return { d: String(r.d), k, cost: Number(r.amount), clk: Number(r.clicks ?? 0), imp: Number(r.impressions ?? 0), conv: Number(r.leads ?? 0), val: 0, inter: 0, call: 0, vw: 0 }; });
    rep = { at: cfg?.lastSync ?? "", account: cfg?.account ?? "", currency: cfg?.currency ?? "INR", errors: [], campaigns: [...names].map(([id, name]) => ({ id, name, status: "", serving: "", type: "", budget: 0 })), adGroups: [], ads: [], assets: [], geo: [], dc, dg: [], da: [], net: [], dev: [], act: [] };
  }
  const m = (v: number) => money(Math.round(v), rep?.currency || "INR");
  const day = (d: string) => fmtDate(`${d}T12:00:00Z`, "UTC");
  const range = pr.since === pr.until ? day(pr.since) : `${day(pr.since)} – ${day(pr.until)}`;
  const before = pr.prevSince === pr.prevUntil ? day(pr.prevSince) : `${day(pr.prevSince)} – ${day(pr.prevUntil)}`;
  const vs = vsLabel(period);
  const filt = <T extends { status: string }>(list: T[]) => ({ list: st ? list.filter((x) => statusGroup(x.status) === st) : list, counts: list.reduce((a, x) => { const g = statusGroup(x.status); a[g] = (a[g] ?? 0) + 1; return a; }, {} as Record<string, number>) });

  return (
    <>
      <PageHeader title="Google Ads" icon={<Target />} tone="green" desc={rep ? `${rep.account ? `Account ${rep.account} · ` : ""}${range}${rep.at ? ` · received ${fmtDate(rep.at, tz, true)}` : ""}` : "Search, YouTube, Display and app campaigns"}
        info={<><p>Your Google Ads Script sends this report (read-only; nothing here changes your ads). Schedule the script <b>Hourly</b> so Today stays fresh.</p><ul><li><b>Change %</b> compares with the period just before, of the same length.</li><li><b>Conversions</b> are what Google counts: installs, signups, purchases, calls and leads, per your conversion actions.</li></ul></>}>
        <PeriodTabs period={period} qs={qs} />
      </PageHeader>

      {!cfg ? (
        <Card title="Google Ads is not connected"><Empty title="Connect Google Ads first" desc="On the Ads setup page press Create my Google Ads script, paste it into Google Ads → Tools → Scripts and schedule it Hourly. This report fills in after its first run.">
          <Link href={`/${slug}/ads`} className="btn-primary btn-sm">Open Ads setup</Link></Empty></Card>
      ) : rep && (
        <>
          {basic && (
            <p role="status" className="mb-3 flex gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Showing cost, clicks and conversions only. For ad groups, ads, images and videos, networks, devices, places, calls and statuses, copy the <b>new script</b> from <Link href={`/${slug}/ads`} className="font-semibold underline">Ads setup</Link> and replace the old one in Google Ads.</span></p>
          )}
          {!basic && rep.errors.length > 0 && <p className="mb-3 text-[11.5px] text-mute" title={rep.errors.join("\n")}>Google skipped {rep.errors.length} part{rep.errors.length > 1 ? "s" : ""} of the report (some campaign types do not support every breakdown).</p>}
          <Tabs tabs={TABS} tab={tab} qs={qs} label="Google Ads sections" />

          {tab === "overview" && (() => {
            const a = gTotal(rep.dc, pr.since, pr.until), b = gTotal(rep.dc, pr.prevSince, pr.prevUntil);
            const days = [...new Set(rep.dc.filter((r) => r.d >= pr.since && r.d <= pr.until).map((r) => r.d))].sort();
            const byDay = gSum(rep.dc.map((r) => ({ ...r, k: r.d })), pr.since, pr.until);
            const nets = [...gSum(rep.net, pr.since, pr.until)].filter(([, s]) => s.cost > 0 || s.clk > 0);
            const stat = (l: string, icon: React.ReactNode, tone: string, k: keyof GSum, f: (v: number) => string, sub?: string, invert?: boolean) =>
              <Stat key={l} icon={icon} tone={tone} label={l} value={f(a[k])} change={b[k] ? Math.round(((a[k] - b[k]) / b[k]) * 100) : null} invert={invert} sub={sub ?? vs} />;
            return (
              <>
                <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-6">
                  {stat("Cost", <Wallet />, "pink", "cost", m)}
                  {stat("Conversion value", <BadgeIndianRupee />, "green", "val", m, a.roas ? `${a.roas.toFixed(1)}× return` : vs)}
                  {stat("Impressions (views)", <Eye />, "purple", "imp", n)}
                  {stat("Clicks", <MousePointerClick />, "orange", "clk", n, `CTR ${pc(a.ctr)}`)}
                  {stat("Avg. cost per click", <Target />, "teal", "cpc", m, "Lower is better", true)}
                  {stat("Conversions", <ListChecks />, "green", "conv", (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 }), a.conv ? `${m(a.cpa)} each` : vs)}
                  {stat("Cost per conversion", <Wallet />, "gray", "cpa", m, "Lower is better", true)}
                  {stat("Interactions", <Activity />, "blue", "inter", n)}
                  {stat("Phone calls", <Phone />, "green", "call", n)}
                  {stat("Video views", <Play />, "red", "vw", n)}
                  {stat("CTR", <MousePointerClick />, "orange", "ctr", pc)}
                  {stat("Return (value ÷ cost)", <BadgeIndianRupee />, "teal", "roas", (v) => `${v.toFixed(2)}×`)}
                </div>
                <div className="grid items-start gap-3 lg:grid-cols-3">
                  <Card title="Day by day" icon={<Activity />} className="lg:col-span-2" sub={range}>
                    {days.length < 2 ? <Empty title="Pick a longer period for a trend" /> :
                      <AreaChart independent labels={days.map((d) => d.slice(5))} series={[
                        { name: "Cost", color: "#ec4899", values: days.map((d) => byDay.get(d)?.cost ?? 0), money: true },
                        { name: "Clicks", color: "#f59e0b", values: days.map((d) => byDay.get(d)?.clk ?? 0) },
                        { name: "Conversions", color: "#10b981", values: days.map((d) => byDay.get(d)?.conv ?? 0) },
                      ]} />}
                  </Card>
                  <Card title="Where ads were shown" icon={<Radio />} sub="Cost by network">
                    {nets.length === 0 ? <Empty title={basic ? "Needs the new script" : "No delivery"} /> : <Donut money data={nets.map(([k, s]) => ({ label: NET[k] ?? label(k), value: Math.round(s.cost) }))} />}
                  </Card>
                </div>
                <div className="mt-3"><Compare nowLabel={range} beforeLabel={before} rows={[
                  ["Cost", a.cost, b.cost, m], ["Conversion value", a.val, b.val, m], ["Impressions", a.imp, b.imp, n], ["Clicks", a.clk, b.clk, n], ["CTR", a.ctr, b.ctr, pc],
                  ["Avg. cost per click", a.cpc, b.cpc, m, true], ["Conversions", a.conv, b.conv, (v) => v.toFixed(1)], ["Cost per conversion", a.cpa, b.cpa, m, true],
                  ["Phone calls", a.call, b.call, n], ["Video views", a.vw, b.vw, n], ["Interactions", a.inter, b.inter, n],
                ]} /></div>
              </>
            );
          })()}

          {tab === "campaigns" && (() => {
            const now = gSum(rep.dc, pr.since, pr.until), prev = gSum(rep.dc, pr.prevSince, pr.prevUntil);
            const all = rep.campaigns.map((c) => ({ ...c, s: now.get(c.id) ?? gEmpty(), p: prev.get(c.id) ?? gEmpty() })).sort((x, y) => y.s.cost - x.s.cost);
            const { list, counts } = filt(all);
            return (
              <Card title="Campaigns" icon={<Target />} pad={false} sub={`${range} · change ${vs} · click a campaign for its ad groups`} actions={basic ? undefined : <StatusFilter st={st} qs={qs} counts={counts} />}>
                {list.length === 0 ? <Empty title="No campaigns here" /> : (
                  <Table head={["Campaign", "Status", "Type", "Daily budget", "Cost", "Change", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions", "Cost / conv.", "Conv. value", "Return", "Calls", "Video views"]}>
                    {list.map((c) => (
                      <tr key={c.id}>
                        <td className="max-w-[260px]"><Link href={qs({ tab: "adgroups", c: c.id })} className="block truncate font-semibold text-brand hover:underline" title={c.name}>{c.name}</Link>{c.serving && c.serving !== "SERVING" && <div className="text-[11px] text-amber-700">{label(c.serving)}</div>}</td>
                        <td className="whitespace-nowrap">{c.status ? <StatusBadge s={c.status} /> : "—"}</td><td className="whitespace-nowrap">{c.type ? label(c.type) : "—"}</td>
                        <td className="tabular-nums">{c.budget ? m(c.budget) : "—"}</td><td className="tabular-nums font-semibold text-ink">{m(c.s.cost)}</td><td><Delta now={c.s.cost} before={c.p.cost} /></td>
                        <td className="tabular-nums">{n(c.s.imp)}</td><td className="tabular-nums">{n(c.s.clk)}</td><td className="tabular-nums">{pc(c.s.ctr)}</td><td className="tabular-nums">{m(c.s.cpc)}</td>
                        <td className="tabular-nums">{c.s.conv.toFixed(1)}</td><td className="tabular-nums">{c.s.conv ? m(c.s.cpa) : "—"}</td><td className="tabular-nums">{c.s.val ? m(c.s.val) : "—"}</td>
                        <td className="tabular-nums">{c.s.roas ? `${c.s.roas.toFixed(1)}×` : "—"}</td><td className="tabular-nums">{n(c.s.call)}</td><td className="tabular-nums">{n(c.s.vw)}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            );
          })()}

          {tab === "adgroups" && (() => {
            const now = gSum(rep.dg, pr.since, pr.until), cn = new Map(rep.campaigns.map((c) => [c.id, c.name]));
            const all = rep.adGroups.filter((g) => !sp.c || g.c === sp.c).map((g) => ({ ...g, s: now.get(g.id) ?? gEmpty() })).sort((x, y) => y.s.cost - x.s.cost);
            const { list, counts } = filt(all);
            return (
              <Card title={sp.c ? `Ad groups in ${cn.get(sp.c) ?? "this campaign"}` : "Ad groups"} icon={<Layers />} pad={false} sub={`${range} · click an ad group for its ads`}
                actions={<div className="flex flex-wrap items-center gap-2">{sp.c && <Link href={qs({ c: "" })} className="btn btn-sm">All ad groups</Link>}<StatusFilter st={st} qs={qs} counts={counts} /></div>}>
                {list.length === 0 ? <Empty title={basic ? "Needs the new script" : "No ad groups here"} /> : (
                  <Table head={["Ad group", "Status", "Cost", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions", "Cost / conv.", "Conv. value"]}>
                    {list.map((g) => (
                      <tr key={g.id}>
                        <td className="max-w-[280px]"><Link href={qs({ tab: "ads", g: g.id, c: "" })} className="block truncate font-semibold text-brand hover:underline" title={g.name}>{g.name}</Link><div className="truncate text-[11.5px] text-mute">{cn.get(g.c) ?? ""}</div></td>
                        <td className="whitespace-nowrap"><StatusBadge s={g.status} /></td><td className="tabular-nums font-semibold text-ink">{m(g.s.cost)}</td><td className="tabular-nums">{n(g.s.imp)}</td><td className="tabular-nums">{n(g.s.clk)}</td>
                        <td className="tabular-nums">{pc(g.s.ctr)}</td><td className="tabular-nums">{m(g.s.cpc)}</td><td className="tabular-nums">{g.s.conv.toFixed(1)}</td><td className="tabular-nums">{g.s.conv ? m(g.s.cpa) : "—"}</td><td className="tabular-nums">{g.s.val ? m(g.s.val) : "—"}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            );
          })()}

          {tab === "ads" && (() => {
            const now = gSum(rep.da, pr.since, pr.until), cn = new Map(rep.campaigns.map((c) => [c.id, c.name])), gn = new Map(rep.adGroups.map((g) => [g.id, g.name]));
            const all = rep.ads.filter((a) => !sp.g || a.g === sp.g).map((a) => ({ ...a, s: now.get(a.id) ?? gEmpty() })).sort((x, y) => y.s.cost - x.s.cost);
            const { list, counts } = filt(all);
            return (
              <Card title={sp.g ? `Ads in ${gn.get(sp.g) ?? "this ad group"}` : "Every ad"} icon={<Type />} pad={false} sub={`${range} · sorted by cost`}
                actions={<div className="flex flex-wrap items-center gap-2">{sp.g && <Link href={qs({ g: "" })} className="btn btn-sm">All ads</Link>}<StatusFilter st={st} qs={qs} counts={counts} /></div>}>
                {list.length === 0 ? <Empty title={basic ? "Needs the new script" : "No ads here"} /> : (
                  <Table head={["Ad", "Status", "Review", "Type", "Cost", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions", "Cost / conv."]}>
                    {list.map((a) => (
                      <tr key={a.id}>
                        <td className="max-w-[340px]"><div className="flex items-center gap-2.5">{a.image && <Thumb src={a.image} />}<div className="min-w-0">
                          <div className="flex items-center gap-1"><span className="truncate font-semibold text-ink" title={a.headline || a.name}>{a.headline || a.name || `Ad ${a.id}`}</span>{a.url && <a href={a.url} target="_blank" rel="noreferrer" aria-label="Open landing page" className="shrink-0 text-mute hover:text-brand"><ExternalLink className="h-3.5 w-3.5" /></a>}</div>
                          {a.desc && <div className="truncate text-[11.5px] text-copy" title={a.desc}>{a.desc}</div>}
                          <div className="truncate text-[11px] text-mute">{cn.get(a.c) ?? ""} › {gn.get(a.g) ?? ""}</div></div></div></td>
                        <td className="whitespace-nowrap"><StatusBadge s={a.status} /></td>
                        <td className="whitespace-nowrap">{a.approval ? <span className={/DISAPPROVED/.test(a.approval) ? "font-semibold text-red-700" : /LIMITED/.test(a.approval) ? "text-amber-700" : "text-emerald-700"}>{label(a.approval)}</span> : "—"}</td>
                        <td className="whitespace-nowrap">{label(a.type)}</td><td className="tabular-nums font-semibold text-ink">{m(a.s.cost)}</td><td className="tabular-nums">{n(a.s.imp)}</td><td className="tabular-nums">{n(a.s.clk)}</td>
                        <td className="tabular-nums">{pc(a.s.ctr)}</td><td className="tabular-nums">{m(a.s.cpc)}</td><td className="tabular-nums">{a.s.conv.toFixed(1)}</td><td className="tabular-nums">{a.s.conv ? m(a.s.cpa) : "—"}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            );
          })()}

          {tab === "assets" && (() => {
            const list = [...rep.assets].sort((a, b) => b.conv - a.conv || b.clk - a.clk);
            const media = list.filter((a) => a.image || a.yt), text = list.filter((a) => !a.image && !a.yt && a.text);
            return (
              <>
                <p className="hint mb-2">Last 30 days · ranked by conversions, then clicks. Google reports asset numbers for Search, Display, Demand Gen and App campaigns.</p>
                {list.length === 0 ? <Card><Empty title={basic ? "Needs the new script" : "No asset numbers from Google yet"} /></Card> : (
                  <>
                    {media.length > 0 && <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                      {media.slice(0, 24).map((a, i) => (
                        <article key={a.id} className="card overflow-hidden">
                          <div className="relative aspect-video bg-gray-100">
                            {a.yt ? <img src={`https://i.ytimg.com/vi/${a.yt}/mqdefault.jpg`} alt="" className="h-full w-full object-cover" loading="lazy" /> : <img src={a.image} alt="" className="h-full w-full object-cover" loading="lazy" />}
                            <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">#{i + 1}</span>
                            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-ink">{a.yt ? <><Film className="h-3 w-3" />Video</> : <><ImageIcon className="h-3 w-3" />Image</>}</span>
                          </div>
                          <div className="p-2.5 text-[11.5px]">
                            <div className="flex items-center gap-1"><b className="truncate text-ink">{label(a.field || a.type)}</b>{a.yt && <a href={`https://www.youtube.com/watch?v=${a.yt}`} target="_blank" rel="noreferrer" aria-label="Watch on YouTube" className="ml-auto text-mute hover:text-brand"><ExternalLink className="h-3.5 w-3.5" /></a>}</div>
                            <dl className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums">
                              <dt className="text-mute">Cost</dt><dd className="text-right font-semibold text-ink">{m(a.cost)}</dd><dt className="text-mute">Conversions</dt><dd className="text-right font-semibold text-ink">{a.conv.toFixed(1)}</dd>
                              <dt className="text-mute">Clicks</dt><dd className="text-right">{n(a.clk)}</dd><dt className="text-mute">CTR</dt><dd className="text-right">{pc(a.imp ? (a.clk / a.imp) * 100 : 0)}</dd>
                            </dl>
                          </div>
                        </article>
                      ))}
                    </div>}
                    {text.length > 0 && <Card title="Headlines and descriptions" icon={<Type />} pad={false}>
                      <Table head={["Text", "Used as", "Impressions", "Clicks", "CTR", "Conversions", "Cost"]}>
                        {text.slice(0, 100).map((a) => <tr key={a.id}><td className="max-w-[380px] truncate text-ink" title={a.text}>{a.text}</td><td className="whitespace-nowrap">{label(a.field)}</td><td className="tabular-nums">{n(a.imp)}</td><td className="tabular-nums">{n(a.clk)}</td><td className="tabular-nums">{pc(a.imp ? (a.clk / a.imp) * 100 : 0)}</td><td className="tabular-nums">{a.conv.toFixed(1)}</td><td className="tabular-nums">{m(a.cost)}</td></tr>)}
                      </Table>
                    </Card>}
                  </>
                )}
              </>
            );
          })()}

          {tab === "audience" && (
            <div className="grid items-start gap-3 lg:grid-cols-2">
              {([["Networks (Search, YouTube, Display)", Radio, rep.net, NET], ["Devices", Smartphone, rep.dev, DEV]] as const).map(([t, I, rows, names]) => {
                const s = [...gSum(rows, pr.since, pr.until)].filter(([, x]) => x.cost > 0 || x.clk > 0).sort((a, b) => b[1].cost - a[1].cost);
                return <Card key={t} title={t} icon={<I />} sub={`${range} · cost, with clicks and conversions`}>
                  {s.length === 0 ? <Empty title={basic ? "Needs the new script" : "No data for this period"} /> : <RankBars color="#10b981" money data={s.map(([k, x]) => ({ key: k, label: (names as Record<string, string>)[k] ?? label(k), value: Math.round(x.cost), sub: `· ${n(x.clk)} clicks · ${x.conv.toFixed(1)} conv.` }))} />}
                </Card>;
              })}
              <Card title="States and places" icon={<MapPin />} sub="Last 30 days · where people saw your ads" className="lg:col-span-2">
                {rep.geo.length === 0 ? <Empty title={basic ? "Needs the new script" : "No location data"} /> : <RankBars color="#10b981" money data={[...rep.geo].sort((a, b) => b.cost - a.cost).slice(0, 20).map((g) => ({ key: g.k, label: g.k, value: Math.round(g.cost), sub: `· ${n(g.clk)} clicks · ${g.conv.toFixed(1)} conv.` }))} />}
              </Card>
            </div>
          )}

          {tab === "conversions" && (() => {
            const now = gSum(rep.act, pr.since, pr.until), prev = gSum(rep.act, pr.prevSince, pr.prevUntil);
            const list = [...now].sort((a, b) => b[1].conv - a[1].conv);
            return (
              <Card title="Conversions by action" icon={<ListChecks />} pad={false} sub={`${range} · installs, signups, purchases, calls and leads as Google counts them · change ${vs}`}>
                {list.length === 0 ? <Empty title={basic ? "Needs the new script" : "No conversions in this period"} /> : (
                  <Table head={["Conversion action", "Conversions", "Change", "Value"]}>
                    {list.map(([k, s]) => <tr key={k}><td className="font-semibold text-ink">{k}</td><td className="tabular-nums">{s.conv.toFixed(1)}</td><td><Delta now={s.conv} before={prev.get(k)?.conv ?? 0} /></td><td className="tabular-nums">{s.val ? m(s.val) : "—"}</td></tr>)}
                  </Table>
                )}
              </Card>
            );
          })()}
        </>
      )}
    </>
  );
}
