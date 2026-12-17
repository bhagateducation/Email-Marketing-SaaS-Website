import Link from "@/components/panel-link";
import type { ReactNode } from "react";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { BadgeIndianRupee, BookOpen, ChartPie, ClipboardCheck, Download, Layers, Lightbulb, Megaphone, MousePointerClick, Package, Percent, Receipt, Repeat, RotateCcw, ShoppingCart, Target, Timer, Trash2, TrendingUp, UserPlus, Users, Wallet, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { readScope } from "@/lib/scope";
import { loadAnalytics } from "@/lib/analytics";
import { AD_CHANNELS, growthInsights } from "@/lib/insights";
import { fmtDate, hour12 } from "@/lib/pure";
import { Badge, Card, change, Empty, Field, NewBadge, PageHeader, Select, Stat, Table, Tile } from "@/components/ui";
import { AreaChart, Columns, Donut, IndiaMap, RankBars, Ring, Spark } from "@/components/charts";
import { ActionButton, ActionForm, CustomDates, LinkSpinner, MoreMenu, Submit, FilterMenu, PeriodPills, PhonePeriod } from "@/components/client";
import { refreshAnalytics, saveAdSpend, saveGoal } from "@/app/actions/growth";
import { draftFor } from "@/app/actions/email";
import { setCallStatus } from "@/app/actions/leads";
import { SMART_SEGMENTS } from "@/lib/domain";
import { CalendarClock, Check, ListChecks, Mail, MapPin, PackageX, RefreshCw, Shuffle, Trophy, X } from "lucide-react";
import { AllMetrics } from "./metrics";

export const metadata = { title: "Analytics" };
const n = (v: number) => v.toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TABS = [["overview", "Overview", ChartPie], ["metrics", "All metrics", ListChecks], ["revenue", "Revenue", Wallet], ["products", "Products & categories", Package], ["students", "Students & funnel", Users], ["tests", "Tests", ClipboardCheck], ["ads", "Ads & ROI", Megaphone]] as const;
const NEW_DAYS = 14;
const CAT_TONES = ["sky", "emerald", "amber", "rose", "slate"];

export default async function Analytics({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  const tz = ctx.ws.timezone, base = `/${slug}`;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : "overview";
  const scope = await readScope();
  const A = await loadAnalytics(ctx, { ...sp, kind: scope });
  const { range, s, p } = A;
  const c = (e: string, x = s) => x.count[e] ?? 0;
  const canEdit = ctx.can("campaigns.manage");
  const people = tab === "tests" ? [...s.recentTests, ...s.topScorers]
    : tab === "students" ? [...s.recovery.open, ...s.recentPurchases, ...s.topSpenders]
    : tab === "revenue" && ctx.can("leads.view") ? A.renewals.slice(0, 100) : [];
  const emails = [...new Set(people.map((r) => r.email).filter(Boolean))];
  const bought = tab === "tests" ? "EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')" : "0";
  const leadRows = emails.length ? await q(`SELECT l.email, l.id, ${tab === "students" ? "l.tags" : "NULL"} tags, ${bought} bought FROM leads l WHERE l.workspace_id=? AND l.email IN (?)`, [ctx.ws.id, emails]) : [];
  const leadId = new Map<string, number>(leadRows.map((r) => [r.email, r.id]));
  const callOf = new Map<string, string>(leadRows.map((r) => [r.email, /(^|,)call:done(,|$)/.test(r.tags ?? "") ? "done" : /(^|,)call:later(,|$)/.test(r.tags ?? "") ? "later" : ""]));
  const ownsCourse = new Set(leadRows.filter((r) => Number(r.bought)).map((r) => r.email as string));
  const topScorers = s.topScorers.filter((r) => !ownsCourse.has(r.email));
  const canLeads = ctx.can("leads.edit") && ctx.can("leads.view");
  // One click: a ready draft campaign for a smart audience, with its suggested subject and message.
  const emailAll = (key: string, label: string) => canEdit && <ActionButton action={draftFor.bind(null, slug)} className="btn-primary btn-sm" fields={{ audience: `smart:${key}`, name: SMART_SEGMENTS[key].label, subject: SMART_SEGMENTS[key].subject, body: SMART_SEGMENTS[key].body }}><Mail className="h-3.5 w-3.5" />{label}</ActionButton>;
  const callCell = (email: string) => {
    const id = leadId.get(email), v = callOf.get(email) ?? "";
    if (!id || !canLeads) return v ? <Badge tone={v === "done" ? "green" : "orange"}>{v === "done" ? "Called" : "Call later"}</Badge> : "—";
    const set = (to: string, label: ReactNode, cls: string, title: string) => <ActionButton action={setCallStatus.bind(null, slug)} fields={{ id, v: to }} className={cls} title={title}>{label}</ActionButton>;
    return <span className="inline-flex items-center gap-1">
      {v && <Badge tone={v === "done" ? "green" : "orange"}>{v === "done" ? "Called" : "Later"}</Badge>}
      {/* Icon-only once a status is set, so the clear button fits the fixed-width column. */}
      {v !== "done" && set("done", v ? <Check className="h-3 w-3" /> : <><Check className="h-3 w-3" />Called</>, v ? "btn btn-sm !px-1.5" : "btn btn-sm !px-2", "Mark as called")}
      {!v && set("later", "Later", "btn btn-sm !px-2", "Call again later")}
      {v && set("", <X className="h-3 w-3" />, "btn btn-sm !px-1.5", "Clear call status")}
    </span>;
  };
  // Student contact details need leads.view; report-only roles see the numbers without the people.
  const pii = ctx.can("leads.view");
  const who = (email: string, name = "") => !pii ? "Student" : leadId.has(email) ? <Link href={`${base}/leads/${leadId.get(email)}`} className="text-brand hover:underline">{name || email}</Link> : (name || email || "—");
  const keep = { days: range.custom ? "" : String(range.days), from: range.custom ? sp.from ?? "" : "", to: range.custom ? sp.to ?? "" : "", course: A.opt.course, category: A.opt.category, tab };
  const qs = (extra: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ ...keep, ...extra }).filter(([, v]) => v)).toString();
  const toInput = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format;
  // One list of periods for the pills (bigger screens) and the one-button picker (phones). Today = since midnight; Yesterday = that calendar day.
  const yDay = toInput(new Date(Date.now() - 864e5));
  const periods = ([["1", "Today"], ["y", "Yesterday"], ["7", "Weekly"], ["30", "Monthly"]] as const).map(([d, l]) => [d, l, qs(d === "y" ? { days: "", from: yDay, to: yDay } : { days: d, from: "", to: "" }), d === "y" ? range.custom && sp.from === yDay && sp.to === yDay : !range.custom && Number(d) === range.days] as const);
  const short = (day: string) => fmtDate(new Date(day + "T12:00:00Z"), tz).replace(/,? \d{4}$/, "");
  const series = A.trend; // every hour (one day) or every day of the period, empty steps included
  const aov = c("purchase") ? Math.round(s.gross / c("purchase")) : 0, aovP = c("purchase", p) ? Math.round(p.gross / c("purchase", p)) : 0;
  const isNew = (title: string) => s.published.some((x) => x.title === title && Date.now() - +x.at < NEW_DAYS * 864e5);
  const newCats = new Set(s.published.filter((x) => +new Date() - +x.at < NEW_DAYS * 864e5).map((x) => x.category));
  const insights = tab === "overview" ? growthInsights(s, { spend: A.spendTotal, goal: A.goals.monthly, monthNet: A.month.net, dayOfMonth: A.month.dayOfMonth, daysInMonth: A.month.daysInMonth }) : [];
  const roas = A.spendTotal ? s.net / A.spendTotal : 0;
  const reachedLeads = A.spend.reduce((a, r) => a + Number(r.leads ?? 0), 0) || c("signup") + c("demo-lead") + c("contact");

  const heatMax = tab === "students" ? Math.max(1, ...s.heat.flat()) : 1;
  const heatmap = tab === "students" && c("purchase") > 0 && (
    <div className="overflow-x-auto">
      <table className="text-[10.5px]" aria-label="Purchases by weekday and hour">
        <thead><tr><th />{Array.from({ length: 24 }, (_, h) => <th key={h} scope="col" className="w-[18px] font-normal text-mute">{h % 3 === 0 ? h : ""}</th>)}</tr></thead>
        <tbody>{s.heat.map((row, i) => <tr key={i}><th scope="row" className="pr-1.5 text-left font-normal text-mute">{WD[i]}</th>{row.map((v, h) => <td key={h} title={`${WD[i]} ${hour12(h)} · ${v} purchases`} className="p-[1px]"><span className="block h-[16px] w-[16px] rounded-[4px] transition hover:scale-125" style={{ background: v ? `rgba(47,86,214,${0.15 + 0.85 * (v / heatMax)})` : "var(--chart-grid)" }} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
  const funnel = (
    <div className="space-y-3">
      {([["Reached you", s.funnel.reached, "Signup, demo or contact form", "#5a63ea", UserPlus], ["Took a demo", s.funnel.demo, "Of those reached", "#0ea5e9", MousePointerClick], ["Bought a course", s.funnel.bought, "Of those reached", "#10b981", ShoppingCart]] as const).map(([l, v, h, col, Ic], i) => (
        <div key={l}>
          <div className="mb-1 flex items-baseline justify-between text-[12.5px]"><span className="flex items-center gap-1.5 font-semibold text-ink"><span className="flex h-5 w-5 items-center justify-center rounded-md text-white" style={{ background: col }}><Ic className="h-3 w-3" /></span>{l} <span className="font-normal text-mute">· {h}</span></span><span className="tabular-nums font-semibold text-ink">{n(v)} <span className="font-normal text-mute">({pct(v, s.funnel.reached)}%)</span></span></div>
          <div className="h-7 overflow-hidden rounded-lg bg-gray-50"><div className="chart-bar flex h-full items-center rounded-lg px-2 text-[11px] font-semibold text-white" style={{ width: `${Math.max(4, pct(v, s.funnel.reached))}%`, background: col, animationDelay: `${i * 80}ms` }} /></div>
        </div>
      ))}
    </div>
  );

  const funnelInfo = <ul><li><b>Reached you</b>: different students (by email) with an app signup, demo request or contact form in the selected dates.</li><li><b>Took a demo</b> and <b>Bought a course</b>: how many of those same students also have a demo or a purchase in the dates.</li><li>Students who bought without a signup, demo or contact form in these dates are not in the funnel.</li></ul>;

  return (
    <>
      <PageHeader info={HELP.analytics} title="Analytics" icon={<ChartPie />} tone="purple" desc={`${fmtDate(range.from, tz)} to ${fmtDate(new Date(+range.to - 1), tz)}${A.opt.category ? ` · category “${A.opt.category}”` : ""}${A.opt.course ? ` · course “${A.opt.course}”` : ""}`}>
        <div className="filters">
          <PhonePeriod items={periods.map(([, l, href, on]) => ({ label: l, href, on }))} from={range.custom ? toInput(range.from) : ""} to={range.custom ? toInput(new Date(+range.to - 1)) : ""} custom={range.custom && !periods.some(([, , , on]) => on)}
            action={`${base}/appx-analytics`} keep={Object.entries({ tab, course: A.opt.course, category: A.opt.category }).filter(([, v]) => v) as [string, string][]} />
          <div className="hidden max-w-full overflow-x-auto rounded-full border border-line bg-gray-50 p-0.5 [scrollbar-width:none] sm:inline-flex [&>a]:shrink-0 [&>a]:whitespace-nowrap" role="group" aria-label="Date range">
            {/* One row: Today · Yesterday · Weekly · Monthly. Today is the "since midnight" preset; Yesterday is that one calendar day. */}
            <PeriodPills items={periods.map(([, l, href, on]) => ({ label: l, href, on }))} />
          </div>
          <form className="filters max-sm:!hidden" aria-label="Custom dates">
            <input type="hidden" name="tab" value={tab} />{A.opt.course && <input type="hidden" name="course" value={A.opt.course} />}{A.opt.category && <input type="hidden" name="category" value={A.opt.category} />}
            <CustomDates from={toInput(range.from)} to={toInput(new Date(+range.to - 1))} on={range.custom} days={range.custom ? undefined : String(range.days)} apply />
          </form>
          <form className="filters" role="search" aria-label="Filter analytics">
            <input type="hidden" name="tab" value={tab} />
            {range.custom ? <><input type="hidden" name="from" value={toInput(range.from)} /><input type="hidden" name="to" value={toInput(new Date(+range.to - 1))} /></> : <input type="hidden" name="days" value={String(range.days)} />}
            <FilterMenu count={[A.opt.course, A.opt.category].filter(Boolean).length} clearHref={qs({ course: "", category: "" })}>
              {A.categories.length > 0 && <label className="block"><span className="label"><LabelIcon text="Category" />Category</span><select name="category" defaultValue={A.opt.category} className="input"><option value="">All categories</option>{A.categories.map((x) => <option key={x}>{x}</option>)}</select></label>}
              <label className="block"><span className="label"><LabelIcon text="Course" />Course</span><select name="course" defaultValue={A.opt.course} className="input"><option value="">All courses</option>{A.courses.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
            </FilterMenu>
          </form>
        </div>
        <ActionButton action={refreshAnalytics.bind(null, slug)} className="btn" title="Recount with the latest app data"><RefreshCw className="h-3.5 w-3.5" />Refresh data</ActionButton>
        {ctx.can("leads.export") && <a href={`${base}/appx-analytics/export${qs({ tab: "" })}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
      </PageHeader>


      <nav className="seg-tabs" aria-label="Analytics sections">
        {TABS.map(([k, l, Icon]) => <Link key={k} href={qs({ tab: k })} aria-current={tab === k ? "page" : undefined} className="seg-tab"><Icon />{l}<LinkSpinner /></Link>)}
      </nav>

      {A.eventCount === 0 && tab !== "ads" ? (
        <Card><Empty title="No Appx events in this period" desc="Once your app sends webhooks, sales, products, signups and test results appear here."><Link href={`${base}/integrations`} className="btn btn-sm">Open Appx integration</Link></Empty></Card>
      ) : tab === "overview" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-8">
            <Stat href={qs({ tab: "revenue" })} icon={<BadgeIndianRupee />} tone="green" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} spark={<Spark values={series.map((d) => d.revenue)} color="#10b981" />} />
            <Stat href={`${base}/enrollments`} icon={<ShoppingCart />} tone="purple" label="Purchases" value={n(c("purchase"))} change={change(c("purchase"), c("purchase", p))} sub={`${n(s.buyers.count)} buyers`} spark={<Spark values={series.map((d) => d.purchases)} color="#7c3a6e" />} />
            <Stat href={`${base}/leads?source=appx_signup`} icon={<UserPlus />} tone="blue" label="App signups" value={n(c("signup"))} change={change(c("signup"), c("signup", p))} spark={<Spark values={series.map((d) => d.signups)} color="#3b82f6" />} />
            <Stat href={qs({ tab: "students" })} icon={<Percent />} tone="pink" label="Signup → purchase" value={`${pct(s.funnel.bought, s.funnel.reached)}%`} sub={`${n(s.funnel.bought)} of ${n(s.funnel.reached)}`} />
            <Stat href={qs({ tab: "revenue" })} icon={<Receipt />} tone="teal" label="Average order" value={money(aov)} change={change(aov, aovP)} />
            <Stat href={`${base}/leads?smart=demo_not_bought`} icon={<MousePointerClick />} tone="orange" label="Demo leads" value={n(c("demo-lead"))} change={change(c("demo-lead"), c("demo-lead", p))} sub={`${n(c("contact"))} contact forms`} />
            <Stat href={`${base}/leads?smart=cancelled_not_bought`} icon={<XCircle />} tone="red" label="Cancelled payments" value={n(s.recovery.cancelled)} sub={`${pct(s.recovery.recovered, s.recovery.cancelled)}% recovered`} />
            <Stat href={qs({ tab: "ads" })} icon={<Megaphone />} tone="gray" label="Ad return (ROAS)" value={A.spendTotal ? `${roas.toFixed(1)}×` : "—"} sub={A.spendTotal ? `${money(A.spendTotal)} spent` : "Add ad spend on Ads & ROI"} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <Card title="Sales and signups" icon={<TrendingUp />} sub={A.per === "hour" ? "Hour by hour today · updates by itself as events arrive" : "Sales in rupees on top, people below; hover a day for numbers"} info={<ul><li>Per day in your timezone, from your app&apos;s webhooks: sales (purchase amounts before refunds), new signups and cancelled payments.</li><li>Shows up to the last 60 days of the selected dates.</li><li>The category and course filters apply to sales and cancelled payments, not to signups.</li></ul>}>
              {!series.some((d) => d.revenue || d.signups || d.cancelled) ? <Empty title={A.per === "hour" ? "Nothing yet today" : "No sales or signups yet"} desc={A.per === "hour" ? "This fills in by itself, hour by hour, as your app sends signups and sales." : undefined} /> : <AreaChart per={A.per} labels={series.map((d) => d.label)} series={[{ name: "Sales (₹)", color: "#10b981", values: series.map((d) => d.revenue), money: true }, { name: "Signups", color: "#5a63ea", values: series.map((d) => d.signups), axis: "right" }, { name: "Cancelled", color: "#f59e0b", values: series.map((d) => d.cancelled), axis: "right" }]} />}
            </Card>
            <Card title="Sales by category" icon={<Layers />} info={<p>Purchase amounts in the selected dates (before refunds), split by course category. The category comes from Appx when a course is published, or is guessed from the course name. Press Details for each category&apos;s orders, buyers and refunds.</p>} actions={<Link href={qs({ tab: "products" })} className="btn btn-sm">Details</Link>}>
              {s.byCategory.length === 0 ? <Empty title="No sales yet" /> : <Donut money data={s.byCategory.map((r) => ({ label: r.label, value: r.revenue }))} />}
            </Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Top courses" icon={<BookOpen />} info={<p>The 7 courses with the most sales in the selected dates (purchase amounts before refunds), with the number of orders. Click a course to filter the whole page to it.</p>}>{s.byCourse.length === 0 ? <Empty title="No course sales yet" /> : <RankBars money data={s.byCourse.filter((r) => r.revenue).slice(0, 7).map((r) => ({ key: r.label, label: <Link href={qs({ course: r.label })} className="hover:text-brand">{r.label}{isNew(r.label) && <> <NewBadge /></>}</Link>, value: r.revenue, sub: `· ${r.purchases}` }))} />}</Card>
            <Card title="Funnel" icon={<Users />} info={funnelInfo}>{funnel}</Card>
            <Card title="Top suggestions" icon={<Lightbulb />} info={<p>The 4 Growth plan suggestions most likely to bring in money, worked out from the same dates and filters. Press All to see every suggestion, each with a button that opens a ready campaign draft.</p>} actions={<Link href={`${base}/growth${qs({ tab: "" })}`} className="btn btn-sm">All</Link>}>
              {insights.length === 0 ? <Empty title="Nothing urgent" desc="Suggestions appear as data arrives." /> : (
                <ul className="space-y-2">{insights.slice(0, 4).map((x) => <li key={x.title} className="rounded-xl border border-line/80 bg-gray-50/60 px-3 py-2"><div className="flex items-center gap-1.5 text-[11px] font-semibold text-mute"><Badge tone={x.tone}>{x.area}</Badge></div><div className="mt-0.5 text-[12.5px] font-semibold text-ink">{x.title}</div></li>)}</ul>
              )}
            </Card>
          </div>
          <Card title="Buyers across India" icon={<MapPin />} className="mt-3" sub="Purchases by the student's state · hover a state for sales and signups" info={<p>Purchases and signups in the selected dates, by the state your app sends with the student. Events with no state are left out. Use it to see where to aim ads or offline promotion.</p>}
            actions={<Link href={qs({ tab: "students" })} className="btn btn-sm">Students</Link>}>
            <IndiaMap data={s.byState} money={money} />
          </Card>
        </>
      ) : tab === "metrics" ? (
        <AllMetrics A={A} wsId={ctx.ws.id} base={base} />
      ) : tab === "revenue" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <Stat href={`${base}/enrollments`} icon={<BadgeIndianRupee />} tone="blue" label="Gross sales" value={money(s.gross)} change={change(s.gross, p.gross)} />
            <Stat href={`${base}/leads?smart=refunded`} icon={<RotateCcw />} tone="red" label="Refunds" value={money(s.refundAmt)} sub={`${n(c("refund"))} · ${pct(c("refund"), c("purchase"))}% of orders`} />
            <Stat icon={<Wallet />} tone="green" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} />
            <Stat icon={<Receipt />} tone="teal" label="Average order" value={money(aov)} change={change(aov, aovP)} />
            <Stat href={`${base}/customers?tab=customers`} icon={<Users />} tone="purple" label="Net per buyer" value={money(s.buyers.perBuyer)} sub={`${n(s.buyers.count)} buyers`} />
            <Stat href={`${base}/customers?tab=customers&sort=orders`} icon={<Repeat />} tone="orange" label="Repeat buyers" value={n(s.buyers.repeat)} sub={`${pct(s.buyers.repeat, s.buyers.count)}% of buyers`} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <Card title="Net sales by month" icon={<TrendingUp />} info={<p>Purchases minus refunds for each month in the selected dates, from your app&apos;s webhooks. Hover a column for orders and the amount refunded. The dashed line is your monthly goal.</p>} sub={A.goals.monthly ? "Dashed line: your monthly goal" : "Set a monthly goal to see the target line"}>
              {s.months.length === 0 ? <Empty title="No sales yet" /> : <Columns money target={A.goals.monthly || undefined} color="#10b981" data={s.months.map((m) => ({ label: fmtDate(new Date(m.label + "-15T12:00:00Z"), tz).replace(/^\d+ /, ""), value: m.net, hint: `${m.purchases} orders, ${money(m.refunded)} refunded` }))} />}
            </Card>
            <Card title="This month's goal" icon={<Target />} info={<ul><li><b>So far</b>: purchases minus refunds from the 1st of this calendar month until now, whatever dates are picked above.</li><li><b>Projected</b>: so far ÷ days passed × days in the month.</li><li>Type a goal and press Save; it also shows on the Growth plan.</li></ul>}>
              <div className="flex flex-wrap items-center gap-4">
                <Ring pct={A.goals.monthly ? pct(A.month.net, A.goals.monthly) : 0} label={A.goals.monthly ? undefined : "—"} />
                <div className="min-w-[150px] flex-1 space-y-1 text-[12.5px]">
                  <div><LabelIcon text="Sales" /><span className="text-mute">So far:</span> <b className="text-ink">{money(A.month.net)}</b></div>
                  {A.goals.monthly ? <><div><LabelIcon text="Goal" /><span className="text-mute">Goal:</span> <b className="text-ink">{money(A.goals.monthly)}</b></div><div><LabelIcon text="Trend" /><span className="text-mute">Projected:</span> <b className="text-ink">{money(A.month.dayOfMonth ? Math.round((A.month.net / A.month.dayOfMonth) * A.month.daysInMonth) : 0)}</b></div></> : <p className="text-mute">No goal set yet.</p>}
                </div>
              </div>
              {canEdit && <ActionForm action={saveGoal.bind(null, slug)} className="mt-3 flex items-end gap-2"><Field wrap="flex-1" label="Monthly net sales goal (₹)" name="monthly" type="number" min={0} step={1000} defaultValue={A.goals.monthly || ""} /><Submit className="btn">Save</Submit></ActionForm>}
            </Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Payment modes" icon={<Wallet />} info={<p>Purchase amounts in the selected dates by the payment mode your app reports (UPI, card...). “Not reported” means Appx did not send a mode.</p>}>{s.byMode.length === 0 ? <Empty title="Nothing reported yet" /> : <Donut money data={s.byMode.map((r) => ({ label: r.label, value: r.amt }))} />}</Card>
            <Card title="Product types" icon={<Package />} info={<p>Purchase amounts in the selected dates by the product type Appx sends with each purchase.</p>}>{s.byProduct.length === 0 ? <Empty title="Nothing reported yet" desc="Appx sends productType with purchases." /> : <Donut money data={s.byProduct.map((r) => ({ label: r.label, value: r.amt }))} />}</Card>
            <Card title="Coupons" icon={<Percent />} pad={false} info={<p>Coupon codes used on purchases in the selected dates, with the number of orders and the amount paid with each. Codes are counted in capitals, so “early50” and “EARLY50” are one coupon.</p>}>{s.byCoupon.length === 0 ? <Empty title="No coupons used" /> : <Table head={["Coupon", "Orders", "Sales"]}>{s.byCoupon.map((r) => <tr key={r.label}><td className="font-semibold text-ink">{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>}</Card>
          </div>
          <Card title={`Renewals due in 30 days (${n(A.renewals.length)})`} icon={<CalendarClock />} className="mt-3" pad={false}
            sub={A.renewals.length ? `${money(A.renewals.reduce((a, r) => a + r.amount, 0))} at last price · the “Renewal reminder” automation emails them before expiry` : undefined}
            info={<p>Students whose course access ends in the next 30 days, from the expiry date Appx sends with each purchase. Renewals are the cheapest sale you can make: remind them before access ends and call the high-value ones.</p>}>
            {A.renewals.length === 0 ? <Empty title="No access ends in the next 30 days" desc="Appx must send the expiry date with purchases for renewals to appear here." /> : (
              <Table head={["Student", "Course", "Access ends", "Last paid", ""]}>
                {A.renewals.slice(0, 100).map((r, i) => (
                  <tr key={i}>
                    <td className="max-w-[200px] break-words">{who(r.email, r.name)}</td><td className="max-w-[240px] break-words" title={r.course}>{r.course || "—"}</td>
                    <td className="whitespace-nowrap"><Badge tone={+r.expires - Date.now() < 7 * 864e5 ? "red" : "orange"}>{fmtDate(r.expires, tz)}</Badge></td>
                    <td className="tabular-nums font-semibold text-ink">{money(r.amount)}</td>
                    <td className="text-right">{pii && r.phone ? <MoreMenu><a href={`tel:${r.phone}`}>Call student</a><a href={`https://wa.me/${r.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp student</a></MoreMenu> : null}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Revenue by course" icon={<BookOpen />} pad={false} className="mt-3" info={<ul><li>Every course with app activity in the selected dates.</li><li><b>Gross</b>: purchase amounts. <b>Net</b>: gross minus refunds. <b>Buyers</b>: different students.</li><li><b>Refund rate</b>: refunds ÷ orders. A high rate means the course is not what students expected.</li></ul>}>
            {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
              <Table head={["Course", "Category", "Orders", "Buyers", "Gross", "Refunded", "Net", "Average order", "Refund rate"]}>
                {s.byCourse.map((r) => <tr key={r.label}><td className="max-w-[240px] break-words font-semibold text-ink" title={r.label}>{r.label}</td><td>{r.category}</td><td className="tabular-nums">{n(r.purchases)}</td><td className="tabular-nums">{n(r.buyers)}</td><td className="tabular-nums">{money(r.revenue)}</td><td className="tabular-nums">{money(r.refunded)}</td><td className="tabular-nums font-semibold text-ink">{money(r.revenue - r.refunded)}</td><td className="tabular-nums">{money(r.purchases ? Math.round(r.revenue / r.purchases) : 0)}</td><td className="tabular-nums">{pct(r.refunds, r.purchases)}%</td></tr>)}
              </Table>
            )}
          </Card>
        </>
      ) : tab === "products" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat href={qs({ tab: "revenue" })} icon={<Layers />} tone="purple" label="Categories" value={n(s.byCategory.length)} sub={s.byCategory[0] ? `Top: ${s.byCategory[0].label}` : undefined} />
            <Stat href={`${base}/courses`} icon={<BookOpen />} tone="blue" label="Courses sold" value={n(s.byCourse.filter((r) => r.purchases).length)} sub={`of ${n(s.byCourse.length)} with activity`} />
            <Stat href={`${base}/enrollments`} icon={<ShoppingCart />} tone="green" label="Orders" value={n(c("purchase"))} change={change(c("purchase"), c("purchase", p))} />
            <Stat href={qs({ tab: "revenue" })} icon={<BadgeIndianRupee />} tone="teal" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} />
            <Stat href={`${base}/leads?smart=refunded`} icon={<RotateCcw />} tone="red" label="Refunds" value={n(c("refund"))} sub={`${pct(c("refund"), c("purchase"))}% of orders`} invert change={change(c("refund"), c("refund", p))} />
          </div>
          {s.byCategory.length === 0 ? <Card><Empty title="No product activity yet" /></Card> : (
            <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4" role="tablist" aria-label="Filter by category">
              {s.byCategory.map((r, i) => (
                <Tile key={r.label} href={qs({ category: r.label === A.opt.category ? "" : r.label, course: "" })} on={r.label === A.opt.category} icon={Layers} tone={CAT_TONES[i % CAT_TONES.length]}
                  label={newCats.has(r.label) ? `${r.label} · New` : r.label} count={money(r.revenue - r.refunded)}
                  sub={`${n(r.purchases)} orders · ${n(r.buyers)} buyers · ${r.demos ? `${pct(r.purchases, r.demos)}% demo → buy · ` : ""}${n(r.refunds)} refunds`} />
              ))}
            </div>
          )}
          <div className="grid gap-3">
            <Card title={A.opt.category ? `Courses in ${A.opt.category}` : "Courses"} icon={<BookOpen />} pad={false} info={<ul><li>Each course with app activity in the selected dates: demo requests, orders, sales (before refunds) and cancelled payments.</li><li><b>Demo → buy</b>: orders ÷ demo leads for that course.</li><li>Click a course to filter the page to it, or use the menu to see its students.</li></ul>}>
              {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
                <Table head={["Course", "Category", "Demo leads", "Orders", "Sales", "Cancelled", "Demo → buy", ""]}>
                  {s.byCourse.map((r) => (
                    <tr key={r.label}>
                      <td className="max-w-[240px]"><span><Link href={qs({ course: r.label })} className="break-words font-semibold text-ink hover:text-brand" title={r.label}>{r.label}</Link>{isNew(r.label) && <> <NewBadge /></>}</span></td>
                      <td>{r.category}</td><td className="tabular-nums">{n(r.demos)}</td><td className="tabular-nums">{n(r.purchases)}</td><td className="tabular-nums">{money(r.revenue)}</td><td className="tabular-nums">{n(r.cancelled)}</td><td className="tabular-nums">{r.demos ? `${pct(r.purchases, r.demos)}%` : "—"}</td>
                      <td className="text-right"><MoreMenu><Link href={qs({ course: r.label, tab: "overview" })}>Open course overview</Link><Link href={qs({ course: r.label, tab: "students" })}>See its students</Link>{canEdit && <Link href={`${base}/campaigns`}>Email its non-paid batch</Link>}</MoreMenu></td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <div className="grid gap-3 lg:grid-cols-2">
            <CrossSell wsId={ctx.ws.id} slug={slug} canEdit={canEdit} />
            <NotSelling wsId={ctx.ws.id} slug={slug} canEdit={canEdit} tz={tz} />
            </div>
          </div>
        </>
      ) : tab === "students" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat href={`${base}/leads`} icon={<Users />} tone="blue" label="Students reached" value={n(s.funnel.reached)} />
            <Stat href={`${base}/customers?tab=customers`} icon={<ShoppingCart />} tone="green" label="Buyers" value={n(s.buyers.count)} sub={`${n(s.buyers.repeat)} bought again`} />
            <Stat icon={<Timer />} tone="purple" label="Median time to buy" value={s.buyers.daysToBuy == null ? "—" : s.buyers.daysToBuy * 24 < 1 ? "under 1 h" : s.buyers.daysToBuy < 1 ? `${Math.round(s.buyers.daysToBuy * 24)} h` : `${s.buyers.daysToBuy.toFixed(1)} days`} sub="From first touch" />
            <Stat href={`${base}/leads?smart=cancelled_not_bought`} icon={<XCircle />} tone="orange" label="Not recovered" value={n(s.recovery.cancelled - s.recovery.recovered)} sub="Cancelled payments" />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="Funnel" icon={<Users />} info={funnelInfo}>{funnel}</Card>
            <Card title="When students buy" icon={<Timer />} info={<p>Purchases in the selected dates by weekday and hour, in your timezone. Darker squares mean more purchases. Schedule campaigns a little before the dark squares.</p>} sub="Darker means more purchases; schedule campaigns just before">{c("purchase") === 0 ? <Empty title="No purchases yet" /> : heatmap}</Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Students by state or district" icon={<MapPin />} info={<p>Signups plus purchases in the selected dates by the state (or district when no state is sent) on the app event, top 10. The small number is how many of them were purchases.</p>}>{s.byPlace.length === 0 ? <Empty title="No location data yet" /> : <RankBars color="#5a63ea" data={s.byPlace.slice(0, 10).map((r) => ({ key: r.label, label: r.label, value: r.signups + r.purchases, sub: `· ${r.purchases} bought` }))} />}</Card>
            <Card title="Top students by spend" icon={<BadgeIndianRupee />} pad={false} info={<p>The 10 students who paid the most in the selected dates, with their number of orders. Good people to offer the next course or ask for a review.</p>}>{s.topSpenders.length === 0 ? <Empty title="No purchases yet" /> : <Table head={["Student", "Orders", "Net spend"]}>{s.topSpenders.map((r) => <tr key={r.email}><td className="max-w-[180px] break-words">{who(r.email)}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>}</Card>
            <Card title="Lead status on cancelled payments" icon={<XCircle />} info={<p>The lead status Appx sends with each cancelled payment in the selected dates (for example “hot”). Hot students are the ones most worth a call.</p>}>{s.byStatus.length === 0 ? <Empty title="Nothing reported yet" /> : <Donut data={s.byStatus.map((r) => ({ label: r.label, value: r.n }))} />}</Card>
          </div>
          <Card title={`Cancelled payments not yet recovered (${n(s.recovery.cancelled - s.recovery.recovered)})`} icon={<XCircle />} pad={false} actions={s.recovery.open.length > 0 && emailAll("cancelled_not_bought", "Email all")} sub={s.recovery.open.length ? `${n(s.recovery.open.filter((r) => callOf.get(r.email) === "done").length)} called · ${n(s.recovery.open.filter((r) => callOf.get(r.email) === "later").length)} to call later` : undefined} info={<ul><li><b>Call</b>: mark each student Called or Later after you phone them; it is saved on the student and shows in their history.</li><li><b>Email all</b> opens a ready campaign for every student with a cancelled payment who has not bought.</li><li>Cancelled payments in the selected dates where the same student has not bought the same course since.</li><li>Newest first, with the payment link Appx sent so you can share it again.</li><li>Payment recovery emails go out by themselves when that switch is on; a call works best for hot students.</li></ul>} className="mt-3">
            {s.recovery.open.length === 0 ? <Empty title="Every cancelled payment was recovered" /> : (
              <Table head={["When", "Student", "Phone", "Course", "Status", "Call", ""]}>
                {s.recovery.open.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[200px] break-words">{who(r.email, r.name)}</td>
                    <td className="whitespace-nowrap">{r.phone && pii ? <a href={`tel:${r.phone}`} className="text-brand hover:underline">{r.phone}</a> : "—"}</td>
                    <td className="max-w-[220px] break-words" title={r.course}>{r.course || "—"}</td><td className="capitalize">{r.status ? <Badge tone={r.status === "hot" ? "red" : "gray"}>{r.status}</Badge> : "—"}</td>
                    <td className="whitespace-nowrap">{r.email ? callCell(r.email) : "—"}</td>
                    <td className="text-right">{(r.link || (r.phone && pii)) && <MoreMenu>{r.link && <a href={r.link} target="_blank" rel="noreferrer">Open payment link</a>}{r.phone && pii && <a href={`tel:${r.phone}`}>Call student</a>}{r.phone && pii && <a href={`https://wa.me/${r.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp student</a>}</MoreMenu>}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Latest purchases" icon={<ShoppingCart />} pad={false} className="mt-3" info={<p>The newest purchases your app reported in the selected dates, with amount, payment mode and coupon. Click a student to open their record.</p>}>
            {s.recentPurchases.length === 0 ? <Empty title="No purchases yet" /> : <Table head={["When", "Student", "Course", "Amount", "Mode", "Coupon"]}>{s.recentPurchases.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] break-words">{who(r.email, r.name)}</td><td className="max-w-[200px] break-words" title={r.course}>{r.course}</td><td className="tabular-nums font-semibold text-ink">{money(r.amount)}</td><td>{r.mode || "—"}</td><td>{r.coupon || "—"}</td></tr>)}</Table>}
          </Card>
        </>
      ) : tab === "tests" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat href={`${base}/leads?smart=test_takers`} icon={<ClipboardCheck />} tone="teal" label="Tests submitted" value={n(c("test-submitted"))} change={change(c("test-submitted"), c("test-submitted", p))} />
            <Stat href={`${base}/leads?smart=test_takers`} icon={<Users />} tone="blue" label="Test takers" value={n(s.buyers.testTakers)} />
            <Stat href={`${base}/leads?smart=test_takers&bought=yes`} icon={<ShoppingCart />} tone="green" label="Test takers who bought" value={`${pct(s.buyers.testTakersBought, s.buyers.testTakers)}%`} sub={`${n(s.buyers.testTakersBought)} students`} />
            <Stat icon={<BookOpen />} tone="purple" label="Tests uploaded" value={n(c("test-uploaded"))} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
            <Card title="Score distribution" icon={<ClipboardCheck />} info={<p>Test submissions in the selected dates by score (marks ÷ total). Each attempt counts once, so a student who took three tests counts three times.</p>} sub="Low and top scorers each have their own audience in App marketing">{c("test-submitted") === 0 ? <Empty title="No test submissions yet" /> : <Columns color="#5a63ea" data={["0–19%", "20–39%", "40–59%", "60–79%", "80–100%"].map((l, i) => ({ label: l, value: s.scoreBuckets[i] }))} />}</Card>
            <Card title="Tests" icon={<BookOpen />} pad={false} info={<p>Each test with submissions in the selected dates: attempts, average and best score, and attempts under 40%. A low average can mean the test is too hard or the topic needs a class.</p>}>{s.byTest.length === 0 ? <Empty title="No test submissions yet" /> : <Table head={["Test", "Attempts", "Average", "Best", "Under 40%"]}>{s.byTest.map((r) => <tr key={r.label}><td className="max-w-[260px] break-words font-semibold text-ink" title={r.label}>{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{r.avg}%</td><td className="tabular-nums">{r.best}%</td><td className="tabular-nums">{n(r.low)} <span className="text-mute">({pct(r.low, r.n)}%)</span></td></tr>)}</Table>}</Card>
          </div>
          <Card title={`Top scorers who have not bought (${n(topScorers.length)}${s.topScorers.length >= 200 ? "+" : ""})`} icon={<Trophy />} pad={false} className="mt-3" sub="Best score 70% or more in these dates, no course bought: your warmest leads"
            actions={topScorers.length > 0 && emailAll("high_score_not_bought", "Email all")}
            info={<ul><li>Each student&apos;s best test score in the selected dates; only 70% and above, and only students with no active course.</li><li>Call them or press <b>Email all</b> for a ready campaign to every top scorer (70%+) who has not bought.</li><li>The 200 highest scores are listed; “200+” means there are more.</li></ul>}>
            {topScorers.length === 0 ? <Empty title="No unpaid top scorers in these dates" /> : (
              <Table head={["Student", "Best score", "Test", "When", "Call"]}>
                {topScorers.map((r) => <tr key={r.email}><td className="max-w-[200px] break-words">{who(r.email, r.name)}</td><td><Badge tone={r.pct >= 85 ? "green" : "blue"}>{r.pct}%</Badge></td><td className="max-w-[240px] break-words" title={r.test}>{r.test}</td><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="whitespace-nowrap">{callCell(r.email)}</td></tr>)}
              </Table>
            )}
          </Card>
          <Card title="Latest test results" icon={<ClipboardCheck />} pad={false} className="mt-3" info={<p>The newest test submissions your app reported in the selected dates, with marks and percentage. Click a student to open their record.</p>}>
            {s.recentTests.length === 0 ? <Empty title="No test results yet" /> : <Table head={["When", "Student", "Test", "Score", "%"]}>{s.recentTests.map((r, i) => { const sc = Number(r.total) ? Math.round((Number(r.marks) / Number(r.total)) * 100) : null; return <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] break-words">{who(r.email, r.name)}</td><td className="max-w-[220px] break-words" title={r.test}>{r.test}</td><td className="tabular-nums">{r.marks}{r.total ? `/${r.total}` : ""}</td><td>{sc == null ? "—" : <Badge tone={sc < 40 ? "red" : sc < 70 ? "orange" : "green"}>{sc}%</Badge>}</td></tr>; })}</Table>}
          </Card>
        </>
      ) : (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat href={`${base}/ads`} icon={<Megaphone />} tone="pink" label="Ad spend" value={money(A.spendTotal)} change={change(A.spendTotal, A.prevSpend)} />
            <Stat href={qs({ tab: "ads" })} icon={<TrendingUp />} tone="green" label="Return on ad spend" value={A.spendTotal ? `${roas.toFixed(2)}×` : "—"} sub="Net sales ÷ spend" />
            <Stat href={qs({ tab: "ads" })} icon={<UserPlus />} tone="blue" label="Cost per lead" value={A.spendTotal && reachedLeads ? money(Math.round(A.spendTotal / reachedLeads)) : "—"} sub={`${n(reachedLeads)} leads`} />
            <Stat href={`${base}/customers?tab=customers`} icon={<ShoppingCart />} tone="purple" label="Cost per buyer" value={A.spendTotal && s.buyers.count ? money(Math.round(A.spendTotal / s.buyers.count)) : "—"} sub={`${n(s.buyers.count)} buyers`} />
            <Stat href={qs({ tab: "revenue" })} icon={<Wallet />} tone="teal" label="Profit after ads" value={money(s.net - A.spendTotal)} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_1.3fr]">
            <Card title="Spend by channel" icon={<Megaphone />} info={<p>Ad spend dated inside the selected dates, by channel: what you added by hand plus what syncs from connected Meta and Google Ads accounts.</p>}>
              {A.spend.length === 0 ? <Empty title="No ad spend recorded" desc="Add what you spend on Meta, Google, YouTube or Telegram ads to see your real return." /> : <Donut money data={Object.entries(A.spend.reduce<Record<string, number>>((m, r) => ({ ...m, [r.channel]: (m[r.channel] ?? 0) + Number(r.amount) }), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)} />}
            </Card>
            <Card title="Return by course" icon={<BookOpen />} sub="Spend tagged to a course compared with that course's net sales" pad={false} info={<ul><li>Only spend entries with a course picked are counted.</li><li><b>Net sales</b>: that course&apos;s purchases minus refunds in the same dates. <b>ROAS</b>: net sales ÷ spend; 3× or more shows green.</li><li>Move budget to the courses with the best return.</li></ul>}>
              {(() => {
                const byCourse = A.spend.filter((r) => r.course).reduce<Record<string, number>>((m, r) => ({ ...m, [r.course]: (m[r.course] ?? 0) + Number(r.amount) }), {});
                const rows = Object.entries(byCourse).map(([course, spent]) => { const st = s.byCourse.find((x) => x.label === course); const net = st ? st.revenue - st.refunded : 0; return { course, spent, net, orders: st?.purchases ?? 0 }; }).sort((a, b) => b.spent - a.spent);
                return rows.length === 0 ? <Empty title="No spend tagged to a course" desc="Pick a course when adding spend to compare returns per course." /> : (
                  <Table head={["Course", "Spend", "Net sales", "Orders", "ROAS", "Cost per order"]}>{rows.map((r) => <tr key={r.course}><td className="max-w-[220px] break-words font-semibold text-ink">{r.course}</td><td className="tabular-nums">{money(r.spent)}</td><td className="tabular-nums">{money(r.net)}</td><td className="tabular-nums">{n(r.orders)}</td><td><Badge tone={r.net / r.spent >= 3 ? "green" : r.net / r.spent >= 1 ? "orange" : "red"}>{(r.net / r.spent).toFixed(1)}×</Badge></td><td className="tabular-nums">{r.orders ? money(Math.round(r.spent / r.orders)) : "—"}</td></tr>)}</Table>
                );
              })()}
            </Card>
          </div>
          <div className={`mt-3 grid gap-3 ${canEdit ? "lg:grid-cols-[340px_1fr]" : ""}`}>
            {canEdit && (
              <Card title="Add ad spend" icon={<Wallet />} info={<p>Record spend for channels that do not sync by themselves. Pick a course to see its own return, or leave “Whole brand”. Leads is optional and is used for cost per lead.</p>}>
                <ActionForm action={saveAdSpend.bind(null, slug)} reset className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Date" type="date" name="spent_on" required defaultValue={toInput(new Date())} />
                    <Field label="Amount (₹)" type="number" name="amount" required min={1} />
                  </div>
                  <Select label="Channel" name="channel" required options={[...AD_CHANNELS]} />
                  <Select label="Course (optional)" name="course" blank="Whole brand" options={A.courses.map((x) => [x, x] as [string, string])} />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Leads (optional)" type="number" name="leads" min={0} />
                    <Field label="Note" name="note" maxLength={255} placeholder="Campaign name" />
                  </div>
                  <Submit>Add spend</Submit>
                </ActionForm>
              </Card>
            )}
            <Card title="Spend entries" icon={<Receipt />} pad={false} info={<p>Every spend entry dated inside the selected dates, newest first. Delete a wrong entry from its menu.</p>}>
              {A.spend.length === 0 ? <Empty title="No entries in this period" /> : (
                <Table head={["Date", "Channel", "Course", "Amount", "Leads", "Note", ""]}>
                  {A.spend.map((r) => <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.spent_on, "UTC")}</td><td>{r.channel}</td><td className="max-w-[180px] break-words">{r.course || "Whole brand"}</td><td className="tabular-nums font-semibold text-ink">{money(Number(r.amount))}</td><td className="tabular-nums">{r.leads ?? "—"}</td><td className="max-w-[160px] break-words">{r.note ?? ""}</td>
                    <td className="text-right">{canEdit && <MoreMenu><ActionButton action={saveAdSpend.bind(null, slug)} fields={{ intent: "delete", id: r.id }} className="menu-item text-red-700" confirm="Delete this spend entry?"><Trash2 className="h-3.5 w-3.5" />Delete</ActionButton></MoreMenu>}</td></tr>)}
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

/** Which course students buy next, and how many buyers of the first do not own the second yet: a ready cross-sell list. */
async function CrossSell({ wsId, slug, canEdit }: { wsId: number; slug: string; canEdit: boolean }) {
  const pairs = await q(
    `SELECT a.course_id ca, b.course_id cb, ca_.name an, cb_.name bn, COUNT(DISTINCT a.lead_id) n,
       (SELECT COUNT(DISTINCT x.lead_id) FROM enrollments x WHERE x.workspace_id=a.workspace_id AND x.course_id=a.course_id AND x.status='active'
          AND NOT EXISTS (SELECT 1 FROM enrollments y WHERE y.workspace_id=x.workspace_id AND y.lead_id=x.lead_id AND y.course_id=b.course_id AND y.status='active')) open_
     FROM enrollments a JOIN enrollments b ON b.workspace_id=a.workspace_id AND b.lead_id=a.lead_id AND b.course_id<>a.course_id AND b.created_at > a.created_at AND b.status='active'
       JOIN courses ca_ ON ca_.id=a.course_id JOIN courses cb_ ON cb_.id=b.course_id
     WHERE a.workspace_id=? AND a.status='active' GROUP BY a.course_id, b.course_id ORDER BY n DESC LIMIT 6`, [wsId]);
  return (
    <Card title="What buyers take next" icon={<Shuffle />} pad={false} info={<p>Pairs of courses where students who bought the first later bought the second. “Not yet” counts buyers of the first who do not own the second: your easiest next sale. Press Email to open a ready campaign for exactly them.</p>}>
      {pairs.length === 0 ? <Empty title="Not enough repeat purchases yet" desc="Pairs appear once some students buy a second course." /> : (
        <Table numbered={false} head={["Bought", "Then bought", "Students", "Not yet", ""]}>
          {pairs.map((r) => (
            <tr key={`${r.ca}-${r.cb}`}>
              <td className="max-w-[170px] break-words font-semibold text-ink" title={r.an}>{r.an}</td><td className="max-w-[170px] break-words" title={r.bn}>{r.bn}</td>
              <td className="tabular-nums">{n(Number(r.n))}</td><td className="tabular-nums font-semibold text-emerald-700">{n(Number(r.open_))}</td>
              <td className="text-right">{canEdit && Number(r.open_) > 0 && <ActionButton action={draftFor.bind(null, slug)} className="btn-primary btn-sm" fields={{ audience: `cross:${r.ca}:${r.cb}`, name: `Cross-sell ${r.bn}`, subject: `Next step after ${r.an}: ${r.bn}`, body: `Students who finished ${r.an} usually join ${r.bn} next. Here is why it helps, and a special price for you.` }}>Email</ActionButton>}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

/** Courses that get new leads but sold nothing in 30 days: fix the price or offer, or email the interested students. Replaces the Appx catalogue list. */
async function NotSelling({ wsId, slug, canEdit, tz }: { wsId: number; slug: string; canEdit: boolean; tz: string }) {
  const rows = await q(
    `SELECT c.id, c.name,
       (SELECT COUNT(*) FROM leads l WHERE l.workspace_id=c.workspace_id AND l.course_id=c.id AND l.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) fresh,
       (SELECT MAX(e.created_at) FROM enrollments e WHERE e.workspace_id=c.workspace_id AND e.course_id=c.id AND e.status='active') last_sale
     FROM courses c WHERE c.workspace_id=? AND c.active=1
     HAVING fresh > 0 AND (last_sale IS NULL OR last_sale < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY))
     ORDER BY fresh DESC LIMIT 20`, [wsId]);
  return (
    <Card title={`Courses not selling (${n(rows.length)})`} icon={<PackageX />} pad={false} sub="New leads in the last 30 days, but no sale in 30 days"
      info={<ul><li>Switched-on courses that got new leads in the last 30 days but no purchase in that time.</li><li>Check the price, discount and purchase link, or press <b>Email</b> for a ready campaign to the students interested in that course who have not paid.</li><li>Always the last 30 days, whatever dates are picked above.</li></ul>}>
      {rows.length === 0 ? <Empty title="Every course with new leads is selling" /> : (
        <Table numbered={false} head={["Course", "New leads", "Last sale", ""]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="max-w-[220px] break-words font-semibold text-ink" title={r.name}>{r.name}</td><td className="tabular-nums">{n(Number(r.fresh))}</td>
              <td className="whitespace-nowrap">{r.last_sale ? fmtDate(r.last_sale, tz) : <span className="text-mute">Never</span>}</td>
              <td className="text-right">{canEdit && <ActionButton action={draftFor.bind(null, slug)} className="btn-primary btn-sm" fields={{ audience: `course_open:${r.id}`, name: `Offer ${r.name}`, subject: `Still thinking about ${r.name}?`, body: `You showed interest in ${r.name}. Seats are filling up; here is what you get and a special price if you join this week.` }}>Email</ActionButton>}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
