import Link from "@/components/panel-link";
import { BadgeIndianRupee, CalendarClock, GraduationCap, Link2, ListChecks, Package, Percent, Receipt, Target, Timer, TrendingUp, Trophy, Users } from "lucide-react";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { PillNav } from "@/components/ads-report";
import { AreaChart, Columns, RankBars } from "@/components/charts";
import { fmtDate, KINDS } from "@/lib/pure";
import type { appPurchases } from "@/lib/meta-live";

type App = NonNullable<Awaited<ReturnType<typeof appPurchases>>>;
const ORIGINS = [["tracked", "From ads (tracked)", "#10b981", "text-emerald-700"], ["likely", "Likely from ads", "#3b82f6", "text-blue-700"], ["general", "General", "#94a3b8", "text-copy"]] as const;
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%

/** "Sales from ads": what the app really recorded, split by where it came from, with return, cost per sale and the breakdowns that show what to scale. */
export function SalesFromAds({ app, spend, metaValue, range, m, n, tz, origin, href, scopeLabel }: {
  app: App; spend: number; metaValue: number; range: string; m: (v: number) => string; n: (v: number) => string; tz: string; origin: string; href: (o: string) => string; scopeLabel?: string;
}) {
  const ads = { n: app.split.tracked.n + app.split.likely.n, amount: app.split.tracked.amount + app.split.likely.amount };
  const roas = spend ? ads.amount / spend : 0, cps = ads.n ? spend / ads.n : 0, aov = ads.n ? ads.amount / ads.n : 0;
  const campaigns = [...app.byCampaign.values()].filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 12);
  const rows = origin ? app.list.filter((x) => x.origin === origin) : app.list;
  const labels = app.daily.map((d) => fmtDate(`${d.day}T12:00:00Z`, "UTC"));
  return (
    <div className="space-y-3">
      {scopeLabel && <p className="rounded-xl bg-sky-50 px-3 py-2 text-[12.5px] font-medium text-sky-900">Showing {scopeLabel} only. Change it from the menu at the top, or pick “All products”.</p>}

      <div className="stagger grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={<GraduationCap />} tone="green" label="Sales from ads" value={m(ads.amount)} sub={`${n(ads.n)} purchases · ${range}`} />
        <Stat icon={<TrendingUp />} tone="blue" label="Return on ad spend" value={roas ? `${roas.toFixed(1)}×` : "—"} sub={spend ? `${m(spend)} spent` : "No spend in this period"} />
        <Stat icon={<Target />} tone="pink" label="Cost per sale" value={cps ? m(cps) : "—"} sub="Spend ÷ purchases from ads" />
        <Stat icon={<Receipt />} tone="orange" label="Average order" value={aov ? m(aov) : "—"} sub="Purchases from ads" />
        <Stat icon={<Percent />} tone="purple" label="Share from ads" value={`${pct(ads.n, app.n)}%`} sub={`${n(ads.n)} of ${n(app.n)} purchases`} />
        <Stat icon={<BadgeIndianRupee />} tone="teal" label="Meta says" value={m(metaValue)} sub={!ads.amount ? "App recorded none" : metaValue ? `App recorded ${m(ads.amount)} (${pct(ads.amount, metaValue)}% of it)` : `App recorded ${m(ads.amount)}`} />
      </div>

      <Card title="Where purchases came from" icon={<GraduationCap />} pad={false} sub={`${range} · every purchase in your app, split into ads and general`}
        info={<ul><li><b>From ads (tracked)</b>: came through an ad link tagged with utm_source or a Meta lead form.</li><li><b>Likely from ads</b>: a new app signup on a day your ads were spending, who bought within 30 days.</li><li><b>General</b>: older students, renewals, imports, signups on days without ads.</li></ul>}>
        <div className="p-3">
          <div className="flex h-3 overflow-hidden rounded-full bg-gray-100" role="img" aria-label="Revenue split by origin">
            {ORIGINS.map(([k, , color]) => <span key={k} style={{ width: `${pct(app.split[k].amount, app.amount)}%`, backgroundColor: color }} />)}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {ORIGINS.map(([k, label, color, text]) => (
              <div key={k} className="rounded-xl bg-gray-50 p-3">
                <div className="flex items-center gap-1.5 text-[11.5px] text-mute"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />{label}</div>
                <div className={`whitespace-nowrap text-[18px] font-bold ${text}`}>{n(app.split[k].n)} <span className="text-[13px] font-semibold">· {m(app.split[k].amount)}</span></div>
                <div className="text-[11.5px] text-mute">{pct(app.split[k].n, app.n)}% of purchases · average {app.split[k].n ? m(app.split[k].amount / app.split[k].n) : "—"}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card title="Sales by day" icon={<CalendarClock />} sub="Revenue each day, by where it came from" info={<p>Money from app purchases each day of the period, one line per origin: tracked from ads, likely from ads and general. The origins are explained under “Where purchases came from”.</p>}>
        {app.daily.length < 2 ? <Empty title="Not enough days yet" desc="Pick a longer period to see the trend." /> : (
          <AreaChart labels={labels} series={ORIGINS.map(([k, label, color]) => ({ name: label, color, values: app.daily.map((d) => d[k]) }))} />
        )}
      </Card>

      <div className="grid gap-3 xl:grid-cols-2">
        <Card title="By campaign" icon={<Target />} pad={false} sub="Spend and what the app recorded. Sales are estimated by spend share when links are not tagged." info={<ul><li>The 12 campaigns with the most spend in the period.</li><li><b>App sales (est.)</b>: app purchases of the campaign&apos;s course on a day it spent money (or the day after), shared between that course&apos;s campaigns by their spend that day, so they can be fractions. Campaigns with no course in their name share the sales left over.</li><li><b>Return</b>: revenue ÷ spend. <b>Cost per sale</b>: spend ÷ sales, shown once there is at least half a sale.</li></ul>}>
          {campaigns.length === 0 ? <Empty title="No campaign spend yet" /> : (
            <Table head={["Campaign", "Spend", "App sales (est.)", "Revenue", "Return", "Cost per sale"]}>
              {campaigns.map((c) => (
                <tr key={c.campaign}>
                  <td className="max-w-[220px] break-words font-semibold text-ink" title={c.campaign}>{c.campaign}</td><td className="tabular-nums">{m(c.spend)}</td>
                  <td className="tabular-nums">{c.appSales >= 0.05 ? c.appSales.toFixed(1) : "—"}</td><td className="tabular-nums font-semibold text-emerald-700">{c.appRevenue ? m(c.appRevenue) : "—"}</td>
                  <td className="tabular-nums">{c.appRevenue && c.spend ? `${(c.appRevenue / c.spend).toFixed(1)}×` : "—"}</td><td className="tabular-nums">{c.appSales >= 0.5 ? m(c.spend / c.appSales) : "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Best-selling courses" icon={<Trophy />} sub="Revenue in this period, with how many sales came from ads" info={<p>Money from app purchases per course in the period, with the number of sales and how many of them were tracked or likely from ads.</p>}>
          {app.courses.length === 0 ? <Empty title="No purchases" /> : <RankBars money data={app.courses.map((c) => ({ label: c.label, value: c.amount, sub: `${n(c.n)} sales · ${n(c.ads)} from ads` }))} />}
        </Card>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <Card title="By product type" icon={<Package />} pad={false} info={<p>App purchases in the period by product type (course, test series, digital product...). <b>From ads</b> is the share of those sales that were tracked or likely from ads.</p>}>
          {app.kinds.length === 0 ? <Empty title="No purchases" /> : <Table head={["Type", "Sales", "Revenue", "From ads"]}>
            {app.kinds.map((k) => <tr key={k.label}><td className="font-semibold text-ink">{KINDS.find(([x]) => x === k.label)?.[1] ?? k.label}</td><td className="tabular-nums">{n(k.n)}</td><td className="tabular-nums">{m(k.amount)}</td><td className="tabular-nums">{pct(k.ads, k.n)}%</td></tr>)}
          </Table>}
        </Card>
        <Card title="How fast ad students buy" icon={<Timer />} sub="Days from signup to purchase" info={<p>For purchases tracked or likely from ads: the days between the student joining your list and the purchase, in five groups from same day to over 30 days. Most sales in the first days means quick follow-up emails and calls pay off.</p>}>
          {ads.n === 0 ? <Empty title="No ad purchases yet" /> : <Columns data={app.lag.map(([label, value]) => ({ label, value }))} color="#2f56d6" height={150} />}
        </Card>
        <Card title="Your tagged links" icon={<Link2 />} pad={false} sub="Purchases from links with utm_campaign" info={<p>Purchases in the period by students who arrived through a link with utm_campaign, grouped by that value. These are exact, not estimated.</p>}>
          {app.utms.length === 0 ? <Empty title="No tagged purchases" desc="Add utm_campaign to ad links to see exact results." /> : (
            <Table head={["utm_campaign", "Sales", "Revenue"]}>{app.utms.map((u) => <tr key={u.label}><td className="max-w-[160px] break-words font-semibold text-ink" title={u.label}>{u.label}</td><td className="tabular-nums">{n(u.n)}</td><td className="tabular-nums">{m(u.amount)}</td></tr>)}</Table>
          )}
        </Card>
      </div>

      <Card title="Recent purchases" icon={<Receipt />} pad={false} sub="Latest 50 for this period" info={<p>The 50 newest app purchases in the period, with where each one came from and when the student signed up. Use the buttons to show only tracked, likely or general sales.</p>} actions={<PillNav label="Came from" items={([["", "All", ListChecks], ["tracked", "Tracked", Link2], ["likely", "Likely", Target], ["general", "General", Users]] as const).map(([k, l, Icon]) => ({ key: k, label: l, href: href(k), on: origin === k, icon: Icon }))} />}>
        {rows.length === 0 ? <Empty title="No purchases here" /> : (
          <Table head={["When", "Student", "Course", "Type", "Amount", "Came from", "Signed up"]}>
            {rows.slice(0, 50).map((x, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap">{fmtDate(x.at, tz, true)}</td><td className="max-w-[200px] break-words" title={x.email}>{x.email}</td>
                <td className="max-w-[220px] break-words" title={x.course}>{x.course || "—"}</td><td><Badge tone="gray">{KINDS.find(([k]) => k === x.kind)?.[1] ?? x.kind}</Badge></td>
                <td className="tabular-nums font-semibold text-ink">{m(x.amount)}</td>
                <td><Badge tone={x.origin === "tracked" ? "green" : x.origin === "likely" ? "blue" : "gray"}>{x.origin === "tracked" ? "Ads (tracked)" : x.origin === "likely" ? "Likely ads" : "General"}</Badge></td>
                <td className="whitespace-nowrap">{x.signup}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
