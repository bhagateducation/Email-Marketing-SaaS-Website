import Link from "next/link";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { BadgeIndianRupee, BookOpen, ChartPie, ClipboardCheck, Download, Layers, Lightbulb, Megaphone, MousePointerClick, Package, Percent, Receipt, Repeat, RotateCcw, ShoppingCart, Target, Timer, Trash2, TrendingUp, UserPlus, Users, Wallet, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { readScope } from "@/lib/scope";
import { loadAnalytics } from "@/lib/analytics";
import { RANGES } from "@/lib/appx-range";
import { AD_CHANNELS, growthInsights } from "@/lib/insights";
import { fmtDate, hour12 } from "@/lib/pure";
import { Badge, Card, change, Empty, NewBadge, PageHeader, Stat, Table } from "@/components/ui";
import { AreaChart, Columns, Donut, IndiaMap, RankBars, Ring, Spark } from "@/components/charts";
import { ActionButton, ActionForm, CustomDates, LinkSpinner, MoreMenu, Submit, FilterMenu } from "@/components/client";
import { saveAdSpend, saveGoal } from "@/app/actions/growth";
import { draftFor } from "@/app/actions/email";
import { CalendarClock, ListChecks, MapPin, Shuffle } from "lucide-react";
import { AllMetrics } from "./metrics";

export const metadata = { title: "Analytics" };
const n = (v: number) => v.toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TABS = [["overview", "Overview", ChartPie], ["metrics", "All metrics", ListChecks], ["revenue", "Revenue", Wallet], ["products", "Products & categories", Package], ["students", "Students & funnel", Users], ["tests", "Tests", ClipboardCheck], ["ads", "Ads & ROI", Megaphone]] as const;
const NEW_DAYS = 14;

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
  const emails = [...new Set([...s.recovery.open, ...s.recentPurchases, ...s.recentTests, ...s.topSpenders].map((r) => r.email).filter(Boolean))];
  const leadId = new Map<string, number>(emails.length ? (await q("SELECT email, id FROM leads WHERE workspace_id=? AND email IN (?)", [ctx.ws.id, emails])).map((r) => [r.email, r.id]) : []);
  // Student contact details need leads.view; report-only roles see the numbers without the people.
  const pii = ctx.can("leads.view");
  const who = (email: string, name = "") => !pii ? "Student" : leadId.has(email) ? <Link href={`${base}/leads/${leadId.get(email)}`} className="text-brand hover:underline">{name || email}</Link> : (name || email || "—");
  const keep = { days: range.custom ? "" : String(range.days), from: range.custom ? sp.from ?? "" : "", to: range.custom ? sp.to ?? "" : "", course: A.opt.course, category: A.opt.category, tab };
  const qs = (extra: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ ...keep, ...extra }).filter(([, v]) => v)).toString();
  const toInput = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const short = (day: string) => fmtDate(new Date(day + "T12:00:00Z"), tz).replace(/,? \d{4}$/, "");
  const series = s.series.slice(-60);
  const aov = c("purchase") ? Math.round(s.gross / c("purchase")) : 0, aovP = c("purchase", p) ? Math.round(p.gross / c("purchase", p)) : 0;
  const isNew = (title: string) => s.published.some((x) => x.title === title && Date.now() - +x.at < NEW_DAYS * 864e5);
  const newCats = new Set(s.published.filter((x) => +new Date() - +x.at < NEW_DAYS * 864e5).map((x) => x.category));
  const insights = growthInsights(s, { spend: A.spendTotal, goal: A.goals.monthly, monthNet: A.month.net, dayOfMonth: A.month.dayOfMonth, daysInMonth: A.month.daysInMonth });
  const roas = A.spendTotal ? s.net / A.spendTotal : 0;
  const reachedLeads = A.spend.reduce((a, r) => a + Number(r.leads ?? 0), 0) || c("signup") + c("demo-lead") + c("contact");

  const heatmap = (
    <div className="overflow-x-auto">
      <table className="text-[10.5px]" aria-label="Purchases by weekday and hour">
        <thead><tr><th />{Array.from({ length: 24 }, (_, h) => <th key={h} scope="col" className="w-[18px] font-normal text-mute">{h % 3 === 0 ? h : ""}</th>)}</tr></thead>
        <tbody>{s.heat.map((row, i) => <tr key={i}><th scope="row" className="pr-1.5 text-left font-normal text-mute">{WD[i]}</th>{row.map((v, h) => <td key={h} title={`${WD[i]} ${hour12(h)} · ${v} purchases`} className="p-[1px]"><span className="block h-[16px] w-[16px] rounded-[4px] transition hover:scale-125" style={{ background: v ? `rgba(79,70,229,${0.15 + 0.85 * (v / Math.max(1, ...s.heat.flat()))})` : "#f1f3f9" }} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
  const funnel = (
    <div className="space-y-3">
      {([["Reached you", s.funnel.reached, "Signup, demo or contact form", "#6366f1", UserPlus], ["Took a demo", s.funnel.demo, "Of those reached", "#8b5cf6", MousePointerClick], ["Bought a course", s.funnel.bought, "Of those reached", "#10b981", ShoppingCart]] as const).map(([l, v, h, col, Ic], i) => (
        <div key={l}>
          <div className="mb-1 flex items-baseline justify-between text-[12.5px]"><span className="flex items-center gap-1.5 font-semibold text-ink"><span className="flex h-5 w-5 items-center justify-center rounded-md text-white" style={{ background: col }}><Ic className="h-3 w-3" /></span>{l} <span className="font-normal text-mute">· {h}</span></span><span className="tabular-nums font-semibold text-ink">{n(v)} <span className="font-normal text-mute">({pct(v, s.funnel.reached)}%)</span></span></div>
          <div className="h-7 overflow-hidden rounded-lg bg-gray-50"><div className="chart-bar flex h-full items-center rounded-lg px-2 text-[11px] font-semibold text-white" style={{ width: `${Math.max(4, pct(v, s.funnel.reached))}%`, background: col, animationDelay: `${i * 80}ms` }} /></div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader info={HELP.analytics} title="Analytics" icon={<ChartPie />} tone="purple" desc="Live from your Appx webhooks: sales, products, students, tests and ad returns.">
        <Link href={`${base}/growth${qs({ tab: "" })}`} className="btn btn-sm"><Lightbulb className="h-3.5 w-3.5 text-amber-500" />Growth plan</Link>
        <a href={`${base}/appx-analytics/export${qs({ tab: "" })}`} className="btn btn-sm"><Download className="h-3.5 w-3.5" />Export CSV</a>
      </PageHeader>

      <Card className="mb-3">
        <div className="filters">
          <div className="inline-flex rounded-full border border-line bg-gray-50 p-0.5" role="group" aria-label="Date range">
            {([["Today", 0], ["Yesterday", 1]] as const).map(([l, back]) => { const d = toInput(new Date(Date.now() - back * 864e5)), on = range.custom && sp.from === d && sp.to === d; return <Link key={l} href={qs({ days: "", from: d, to: d })} aria-current={on ? "true" : undefined} className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${on ? "bg-ink text-white shadow-sm" : "text-copy hover:text-ink"}`}>{l}</Link>; })}
            {RANGES.map(([d, l]) => { const on = !range.custom && Number(d) === range.days; return <Link key={d} href={qs({ days: d, from: "", to: "" })} aria-current={on ? "true" : undefined} className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${on ? "bg-ink text-white shadow-sm" : "text-copy hover:text-ink"}`}>{l}</Link>; })}
          </div>
          <form className="filters" role="search">
            <input type="hidden" name="tab" value={tab} />
            <FilterMenu count={[range.custom, A.opt.course, A.opt.category].filter(Boolean).length} clearHref={`${base}/appx-analytics?tab=${tab}`}>
              <div><span className="label"><LabelIcon text="Date" />Dates</span><div className="flex flex-wrap items-center gap-1.5"><CustomDates from={toInput(range.from)} to={toInput(new Date(+range.to - 1))} on={range.custom} days={range.custom ? undefined : String(range.days)} /></div></div>
              {A.categories.length > 0 && <label className="block"><span className="label"><LabelIcon text="Category" />Category</span><select name="category" defaultValue={A.opt.category} className="input"><option value="">All categories</option>{A.categories.map((x) => <option key={x}>{x}</option>)}</select></label>}
              <label className="block"><span className="label"><LabelIcon text="Course" />Course</span><select name="course" defaultValue={A.opt.course} className="input"><option value="">All courses</option>{A.courses.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
            </FilterMenu>
          </form>
        </div>
        <p className="hint mt-1.5">{fmtDate(range.from, tz)} to {fmtDate(new Date(+range.to - 1), tz)}{A.opt.category ? ` · category “${A.opt.category}”` : ""}{A.opt.course ? ` · course “${A.opt.course}”` : ""}</p>
      </Card>

      <nav className="seg-tabs" aria-label="Analytics sections">
        {TABS.map(([k, l, Icon]) => <Link key={k} href={qs({ tab: k })} aria-current={tab === k ? "page" : undefined} className="seg-tab"><Icon />{l}<LinkSpinner /></Link>)}
      </nav>

      {A.cur.length === 0 && tab !== "ads" ? (
        <Card><Empty title="No Appx events in this period" desc="Once your app sends webhooks, sales, products, signups and test results appear here."><Link href={`${base}/integrations`} className="btn btn-sm">Open Appx integration</Link></Empty></Card>
      ) : tab === "overview" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat href={qs({ tab: "revenue" })} icon={<BadgeIndianRupee />} tone="green" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} spark={<Spark values={series.map((d) => d.revenue)} color="#10b981" />} />
            <Stat href={`${base}/enrollments`} icon={<ShoppingCart />} tone="purple" label="Purchases" value={n(c("purchase"))} change={change(c("purchase"), c("purchase", p))} sub={`${n(s.buyers.count)} buyers`} spark={<Spark values={series.map((d) => d.purchases)} color="#8b5cf6" />} />
            <Stat href={`${base}/leads?source=appx_signup`} icon={<UserPlus />} tone="blue" label="App signups" value={n(c("signup"))} change={change(c("signup"), c("signup", p))} spark={<Spark values={series.map((d) => d.signups)} color="#3b82f6" />} />
            <Stat href={qs({ tab: "students" })} icon={<Percent />} tone="pink" label="Signup → purchase" value={`${pct(s.funnel.bought, s.funnel.reached)}%`} sub={`${n(s.funnel.bought)} of ${n(s.funnel.reached)}`} />
            <Stat href={qs({ tab: "revenue" })} icon={<Receipt />} tone="teal" label="Average order" value={money(aov)} change={change(aov, aovP)} />
            <Stat href={`${base}/leads?smart=demo_not_bought`} icon={<MousePointerClick />} tone="orange" label="Demo leads" value={n(c("demo-lead"))} change={change(c("demo-lead"), c("demo-lead", p))} sub={`${n(c("contact"))} contact forms`} />
            <Stat href={`${base}/leads?smart=cancelled_not_bought`} icon={<XCircle />} tone="red" label="Cancelled payments" value={n(s.recovery.cancelled)} sub={`${pct(s.recovery.recovered, s.recovery.cancelled)}% recovered`} />
            <Stat href={`${base}/meta-ads`} icon={<Megaphone />} tone="gray" label="Ad return (ROAS)" value={A.spendTotal ? `${roas.toFixed(1)}×` : "—"} sub={A.spendTotal ? `${money(A.spendTotal)} spent` : "Add ad spend on Ads & ROI"} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <Card title="Sales and signups" icon={<TrendingUp />} sub="Each line has its own scale; hover a day for numbers">
              {series.length === 0 ? <Empty title="No sales or signups yet" /> : <AreaChart independent labels={series.map((d) => short(d.label))} series={[{ name: "Sales (₹)", color: "#10b981", values: series.map((d) => d.revenue), money: true }, { name: "Signups", color: "#6366f1", values: series.map((d) => d.signups) }, { name: "Cancelled", color: "#f59e0b", values: series.map((d) => d.cancelled) }]} />}
            </Card>
            <Card title="Sales by category" icon={<Layers />} actions={<Link href={qs({ tab: "products" })} className="btn btn-sm">Details</Link>}>
              {s.byCategory.length === 0 ? <Empty title="No sales yet" /> : <Donut money data={s.byCategory.map((r) => ({ label: r.label, value: r.revenue }))} />}
            </Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Top courses" icon={<BookOpen />}>{s.byCourse.length === 0 ? <Empty title="No course sales yet" /> : <RankBars money data={s.byCourse.filter((r) => r.revenue).slice(0, 7).map((r) => ({ key: r.label, label: <Link href={qs({ course: r.label })} className="hover:text-brand">{r.label}{isNew(r.label) && <> <NewBadge /></>}</Link>, value: r.revenue, sub: `· ${r.purchases}` }))} />}</Card>
            <Card title="Funnel" icon={<Users />}>{funnel}</Card>
            <Card title="Top suggestions" icon={<Lightbulb />} actions={<Link href={`${base}/growth${qs({ tab: "" })}`} className="btn btn-sm">All</Link>}>
              {insights.length === 0 ? <Empty title="Nothing urgent" desc="Suggestions appear as data arrives." /> : (
                <ul className="space-y-2">{insights.slice(0, 4).map((x) => <li key={x.title} className="rounded-xl border border-line/80 bg-gray-50/60 px-3 py-2"><div className="flex items-center gap-1.5 text-[11px] font-semibold text-mute"><Badge tone={x.tone}>{x.area}</Badge></div><div className="mt-0.5 text-[12.5px] font-semibold text-ink">{x.title}</div></li>)}</ul>
              )}
            </Card>
          </div>
          <Card title="Buyers across India" icon={<MapPin />} className="mt-3" sub="Purchases by the student's state · hover a state for sales and signups"
            actions={<Link href={qs({ tab: "students" })} className="btn btn-sm">Students</Link>}>
            <IndiaMap data={s.byState} money={money} />
          </Card>
        </>
      ) : tab === "metrics" ? (
        <AllMetrics A={A} wsId={ctx.ws.id} base={base} />
      ) : tab === "revenue" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat href={`${base}/enrollments`} icon={<BadgeIndianRupee />} tone="blue" label="Gross sales" value={money(s.gross)} change={change(s.gross, p.gross)} />
            <Stat href={`${base}/leads?smart=refunded`} icon={<RotateCcw />} tone="red" label="Refunds" value={money(s.refundAmt)} sub={`${n(c("refund"))} · ${pct(c("refund"), c("purchase"))}% of orders`} />
            <Stat icon={<Wallet />} tone="green" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} />
            <Stat icon={<Receipt />} tone="teal" label="Average order" value={money(aov)} change={change(aov, aovP)} />
            <Stat href={`${base}/customers?tab=customers`} icon={<Users />} tone="purple" label="Net per buyer" value={money(s.buyers.perBuyer)} sub={`${n(s.buyers.count)} buyers`} />
            <Stat href={`${base}/customers?tab=customers&sort=orders`} icon={<Repeat />} tone="orange" label="Repeat buyers" value={n(s.buyers.repeat)} sub={`${pct(s.buyers.repeat, s.buyers.count)}% of buyers`} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <Card title="Net sales by month" icon={<TrendingUp />} sub={A.goals.monthly ? "Dashed line: your monthly goal" : "Set a monthly goal to see the target line"}>
              {s.months.length === 0 ? <Empty title="No sales yet" /> : <Columns money target={A.goals.monthly || undefined} color="#10b981" data={s.months.map((m) => ({ label: fmtDate(new Date(m.label + "-15T12:00:00Z"), tz).replace(/^\d+ /, ""), value: m.net, hint: `${m.purchases} orders, ₹${n(m.refunded)} refunded` }))} />}
            </Card>
            <Card title="This month's goal" icon={<Target />}>
              <div className="flex flex-wrap items-center gap-4">
                <Ring pct={A.goals.monthly ? pct(A.month.net, A.goals.monthly) : 0} label={A.goals.monthly ? undefined : "—"} />
                <div className="min-w-[150px] flex-1 space-y-1 text-[12.5px]">
                  <div><LabelIcon text="Sales" /><span className="text-mute">So far:</span> <b className="text-ink">{money(A.month.net)}</b></div>
                  {A.goals.monthly ? <><div><LabelIcon text="Goal" /><span className="text-mute">Goal:</span> <b className="text-ink">{money(A.goals.monthly)}</b></div><div><LabelIcon text="Trend" /><span className="text-mute">Projected:</span> <b className="text-ink">{money(Math.round((A.month.net / A.month.dayOfMonth) * A.month.daysInMonth))}</b></div></> : <p className="text-mute">No goal set yet.</p>}
                </div>
              </div>
              {canEdit && <ActionForm action={saveGoal.bind(null, slug)} className="mt-3 flex items-end gap-2"><label className="flex-1"><span className="label"><LabelIcon text="Monthly net sales goal (₹)" />Monthly net sales goal (₹)</span><input name="monthly" type="number" min={0} step={1000} defaultValue={A.goals.monthly || ""} className="input" /></label><Submit className="btn">Save</Submit></ActionForm>}
            </Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Payment modes" icon={<Wallet />}>{s.byMode.length === 0 ? <Empty title="Nothing reported yet" /> : <Donut money data={s.byMode.map((r) => ({ label: r.label, value: r.amt }))} />}</Card>
            <Card title="Product types" icon={<Package />}>{s.byProduct.length === 0 ? <Empty title="Nothing reported yet" desc="Appx sends productType with purchases." /> : <Donut money data={s.byProduct.map((r) => ({ label: r.label, value: r.amt }))} />}</Card>
            <Card title="Coupons" icon={<Percent />} pad={false}>{s.byCoupon.length === 0 ? <Empty title="No coupons used" /> : <Table head={["Coupon", "Orders", "Sales"]}>{s.byCoupon.map((r) => <tr key={r.label}><td className="font-semibold text-ink">{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>}</Card>
          </div>
          <Card title={`Renewals due in 30 days (${n(A.renewals.length)})`} icon={<CalendarClock />} className="mt-3" pad={false}
            sub={A.renewals.length ? `${money(A.renewals.reduce((a, r) => a + r.amount, 0))} at last price · the “Renewal reminder” automation emails them before expiry` : undefined}
            info={<p>Students whose course access ends in the next 30 days, from the expiry date Appx sends with each purchase. Renewals are the cheapest sale you can make: remind them before access ends and call the high-value ones.</p>}>
            {A.renewals.length === 0 ? <Empty title="No access ends in the next 30 days" desc="Appx must send the expiry date with purchases for renewals to appear here." /> : (
              <Table head={["Student", "Course", "Access ends", "Last paid", ""]}>
                {A.renewals.slice(0, 100).map((r, i) => (
                  <tr key={i}>
                    <td className="max-w-[200px] truncate">{who(r.email, r.name)}</td><td className="max-w-[240px] truncate" title={r.course}>{r.course || "—"}</td>
                    <td className="whitespace-nowrap"><Badge tone={+r.expires - Date.now() < 7 * 864e5 ? "red" : "orange"}>{fmtDate(r.expires, tz)}</Badge></td>
                    <td className="tabular-nums font-semibold text-ink">{money(r.amount)}</td>
                    <td className="text-right">{pii && r.phone ? <MoreMenu><a href={`tel:${r.phone}`}>Call student</a><a href={`https://wa.me/${r.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp student</a></MoreMenu> : null}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Revenue by course" icon={<BookOpen />} pad={false} className="mt-3">
            {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
              <Table head={["Course", "Category", "Orders", "Buyers", "Gross", "Refunded", "Net", "Average order", "Refund rate"]}>
                {s.byCourse.map((r) => <tr key={r.label}><td className="max-w-[240px] truncate font-semibold text-ink" title={r.label}>{r.label}</td><td>{r.category}</td><td className="tabular-nums">{n(r.purchases)}</td><td className="tabular-nums">{n(r.buyers)}</td><td className="tabular-nums">{money(r.revenue)}</td><td className="tabular-nums">{money(r.refunded)}</td><td className="tabular-nums font-semibold text-ink">{money(r.revenue - r.refunded)}</td><td className="tabular-nums">{money(r.purchases ? Math.round(r.revenue / r.purchases) : 0)}</td><td className="tabular-nums">{pct(r.refunds, r.purchases)}%</td></tr>)}
              </Table>
            )}
          </Card>
        </>
      ) : tab === "products" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat href={qs({ tab: "revenue" })} icon={<Layers />} tone="purple" label="Categories" value={n(s.byCategory.length)} sub={s.byCategory[0] ? `Top: ${s.byCategory[0].label}` : undefined} />
            <Stat href={`${base}/courses`} icon={<BookOpen />} tone="blue" label="Courses sold" value={n(s.byCourse.filter((r) => r.purchases).length)} sub={`of ${n(s.byCourse.length)} with activity`} />
            <Stat href={`${base}/enrollments`} icon={<ShoppingCart />} tone="green" label="Orders" value={n(c("purchase"))} change={change(c("purchase"), c("purchase", p))} />
            <Stat icon={<BadgeIndianRupee />} tone="teal" label="Net sales" value={money(s.net)} change={change(s.net, p.net)} />
            <Stat href={`${base}/leads?smart=refunded`} icon={<RotateCcw />} tone="red" label="Refunds" value={n(c("refund"))} sub={`${pct(c("refund"), c("purchase"))}% of orders`} invert change={change(c("refund"), c("refund", p))} />
          </div>
          {s.byCategory.length === 0 ? <Card><Empty title="No product activity yet" /></Card> : (
            <div className="stagger mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {s.byCategory.map((r, i) => (
                <Link key={r.label} href={qs({ category: r.label === A.opt.category ? "" : r.label, course: "" })} className={`card lift block p-4 ${r.label === A.opt.category ? "ring-2 ring-brand" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="flex items-center gap-1.5 truncate text-[13.5px] font-bold text-ink">{r.label}{newCats.has(r.label) && <NewBadge />}</div><div className="text-[11.5px] text-mute">{n(r.courses)} courses · {n(r.buyers)} buyers</div></div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: ["#4f46e5", "#10b981", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6"][i % 6] }}><Layers className="h-4 w-4" /></span>
                  </div>
                  <div className="mt-3 text-[20px] font-bold tabular-nums text-ink">{money(r.revenue - r.refunded)}</div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11.5px]">
                    <div><div className="text-mute"><LabelIcon text="Orders" />Orders</div><div className="font-semibold text-ink tabular-nums">{n(r.purchases)}</div></div>
                    <div><div className="text-mute"><LabelIcon text="Demo leads" />Demo → buy</div><div className="font-semibold text-ink tabular-nums">{r.demos ? `${pct(r.purchases, r.demos)}%` : "—"}</div></div>
                    <div><div className="text-mute"><LabelIcon text="Refunds" />Refunds</div><div className="font-semibold text-ink tabular-nums">{n(r.refunds)}</div></div>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <div className="grid gap-3">
            <Card title={A.opt.category ? `Courses in ${A.opt.category}` : "Courses"} icon={<BookOpen />} pad={false}>
              {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
                <Table head={["Course", "Category", "Demo leads", "Orders", "Sales", "Cancelled", "Demo → buy", ""]}>
                  {s.byCourse.map((r) => (
                    <tr key={r.label}>
                      <td className="max-w-[240px]"><span className="flex items-center gap-1.5"><Link href={qs({ course: r.label })} className="truncate font-semibold text-ink hover:text-brand" title={r.label}>{r.label}</Link>{isNew(r.label) && <NewBadge />}</span></td>
                      <td>{r.category}</td><td className="tabular-nums">{n(r.demos)}</td><td className="tabular-nums">{n(r.purchases)}</td><td className="tabular-nums">{money(r.revenue)}</td><td className="tabular-nums">{n(r.cancelled)}</td><td className="tabular-nums">{r.demos ? `${pct(r.purchases, r.demos)}%` : "—"}</td>
                      <td className="text-right"><MoreMenu><Link href={qs({ course: r.label, tab: "overview" })}>Open course overview</Link><Link href={qs({ course: r.label, tab: "students" })}>See its students</Link>{canEdit && <Link href={`${base}/campaigns`}>Email its non-paid batch</Link>}</MoreMenu></td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <div className="grid gap-3 lg:grid-cols-2">
            <CrossSell wsId={ctx.ws.id} slug={slug} canEdit={canEdit} />
            <Card title="Catalogue from Appx" icon={<Package />} sub={`Courses published in this period · NEW = last ${NEW_DAYS} days`} pad={false}>
              {s.published.length === 0 ? <Empty title="No courses published in this period" desc="New courses you publish in Appx appear here with price and category." /> : (
                <Table head={["Course", "Category", "Price", "MRP", "Off"]}>
                  {s.published.slice(0, 40).map((x, i) => <tr key={i}><td className="max-w-[200px]"><span className="flex items-center gap-1.5"><span className="truncate font-semibold text-ink" title={x.title}>{x.title}</span>{+new Date() - +x.at < NEW_DAYS * 864e5 && <NewBadge />}</span></td><td>{x.category || "—"}</td><td className="tabular-nums">{money(x.price)}</td><td className="tabular-nums">{x.mrp ? money(x.mrp) : "—"}</td><td className="tabular-nums">{x.mrp > x.price ? `${pct(x.mrp - x.price, x.mrp)}%` : "—"}</td></tr>)}
                </Table>
              )}
            </Card>
            </div>
          </div>
        </>
      ) : tab === "students" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat href={`${base}/leads`} icon={<Users />} tone="blue" label="Students reached" value={n(s.funnel.reached)} />
            <Stat href={`${base}/customers?tab=customers`} icon={<ShoppingCart />} tone="green" label="Buyers" value={n(s.buyers.count)} sub={`${n(s.buyers.repeat)} bought again`} />
            <Stat icon={<Timer />} tone="purple" label="Median time to buy" value={s.buyers.daysToBuy == null ? "—" : s.buyers.daysToBuy * 24 < 1 ? "under 1 h" : s.buyers.daysToBuy < 1 ? `${Math.round(s.buyers.daysToBuy * 24)} h` : `${s.buyers.daysToBuy.toFixed(1)} days`} sub="From first touch" />
            <Stat href={`${base}/leads?smart=cancelled_not_bought`} icon={<XCircle />} tone="orange" label="Not recovered" value={n(s.recovery.cancelled - s.recovery.recovered)} sub="Cancelled payments" />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="Funnel" icon={<Users />}>{funnel}</Card>
            <Card title="When students buy" icon={<Timer />} sub="Darker means more purchases; schedule campaigns just before">{c("purchase") === 0 ? <Empty title="No purchases yet" /> : heatmap}</Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Students by state or district" icon={<Users />}>{s.byPlace.length === 0 ? <Empty title="No location data yet" /> : <RankBars color="#6366f1" data={s.byPlace.slice(0, 10).map((r) => ({ key: r.label, label: r.label, value: r.signups + r.purchases, sub: `· ${r.purchases} bought` }))} />}</Card>
            <Card title="Top students by spend" icon={<BadgeIndianRupee />} pad={false}>{s.topSpenders.length === 0 ? <Empty title="No purchases yet" /> : <Table head={["Student", "Orders", "Net spend"]}>{s.topSpenders.map((r) => <tr key={r.email}><td className="max-w-[180px] truncate">{who(r.email)}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>}</Card>
            <Card title="Lead status on cancelled payments" icon={<XCircle />}>{s.byStatus.length === 0 ? <Empty title="Nothing reported yet" /> : <Donut data={s.byStatus.map((r) => ({ label: r.label, value: r.n }))} />}</Card>
          </div>
          <Card title={`Cancelled payments not yet recovered (${n(s.recovery.cancelled - s.recovery.recovered)})`} icon={<XCircle />} pad={false} className="mt-3">
            {s.recovery.open.length === 0 ? <Empty title="Every cancelled payment was recovered" /> : (
              <Table head={["When", "Student", "Phone", "Course", "Status", ""]}>
                {s.recovery.open.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[200px] truncate">{who(r.email, r.name)}</td>
                    <td className="whitespace-nowrap">{r.phone && pii ? <a href={`tel:${r.phone}`} className="text-brand hover:underline">{r.phone}</a> : "—"}</td>
                    <td className="max-w-[220px] truncate" title={r.course}>{r.course || "—"}</td><td className="capitalize">{r.status ? <Badge tone={r.status === "hot" ? "red" : "gray"}>{r.status}</Badge> : "—"}</td>
                    <td className="text-right">{(r.link || (r.phone && pii)) && <MoreMenu>{r.link && <a href={r.link} target="_blank" rel="noreferrer">Open payment link</a>}{r.phone && pii && <a href={`tel:${r.phone}`}>Call student</a>}{r.phone && pii && <a href={`https://wa.me/${r.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp student</a>}</MoreMenu>}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Latest purchases" icon={<ShoppingCart />} pad={false} className="mt-3">
            {s.recentPurchases.length === 0 ? <Empty title="No purchases yet" /> : <Table head={["When", "Student", "Course", "Amount", "Mode", "Coupon"]}>{s.recentPurchases.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[200px] truncate" title={r.course}>{r.course}</td><td className="tabular-nums font-semibold text-ink">{money(r.amount)}</td><td>{r.mode || "—"}</td><td>{r.coupon || "—"}</td></tr>)}</Table>}
          </Card>
        </>
      ) : tab === "tests" ? (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat href={`${base}/leads?smart=test_takers`} icon={<ClipboardCheck />} tone="teal" label="Tests submitted" value={n(c("test-submitted"))} change={change(c("test-submitted"), c("test-submitted", p))} />
            <Stat href={`${base}/leads?smart=test_takers`} icon={<Users />} tone="blue" label="Test takers" value={n(s.buyers.testTakers)} />
            <Stat href={`${base}/leads?smart=test_takers&bought=yes`} icon={<ShoppingCart />} tone="green" label="Test takers who bought" value={`${pct(s.buyers.testTakersBought, s.buyers.testTakers)}%`} sub={`${n(s.buyers.testTakersBought)} students`} />
            <Stat icon={<BookOpen />} tone="purple" label="Tests uploaded" value={n(c("test-uploaded"))} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
            <Card title="Score distribution" icon={<ClipboardCheck />} sub="Low and top scorers each have their own audience in App marketing">{c("test-submitted") === 0 ? <Empty title="No test submissions yet" /> : <Columns color="#6366f1" data={["0–19%", "20–39%", "40–59%", "60–79%", "80–100%"].map((l, i) => ({ label: l, value: s.scoreBuckets[i] }))} />}</Card>
            <Card title="Tests" icon={<BookOpen />} pad={false}>{s.byTest.length === 0 ? <Empty title="No test submissions yet" /> : <Table head={["Test", "Attempts", "Average", "Best", "Under 40%"]}>{s.byTest.map((r) => <tr key={r.label}><td className="max-w-[260px] truncate font-semibold text-ink" title={r.label}>{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{r.avg}%</td><td className="tabular-nums">{r.best}%</td><td className="tabular-nums">{n(r.low)} <span className="text-mute">({pct(r.low, r.n)}%)</span></td></tr>)}</Table>}</Card>
          </div>
          <Card title="Latest test results" icon={<ClipboardCheck />} pad={false} className="mt-3">
            {s.recentTests.length === 0 ? <Empty title="No test results yet" /> : <Table head={["When", "Student", "Test", "Score", "%"]}>{s.recentTests.map((r, i) => { const sc = Number(r.total) ? Math.round((Number(r.marks) / Number(r.total)) * 100) : null; return <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[220px] truncate" title={r.test}>{r.test}</td><td className="tabular-nums">{r.marks}{r.total ? `/${r.total}` : ""}</td><td>{sc == null ? "—" : <Badge tone={sc < 40 ? "red" : sc < 70 ? "orange" : "green"}>{sc}%</Badge>}</td></tr>; })}</Table>}
          </Card>
        </>
      ) : (
        <>
          <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat href={`${base}/ads`} icon={<Megaphone />} tone="pink" label="Ad spend" value={money(A.spendTotal)} change={change(A.spendTotal, A.prevSpend)} />
            <Stat href={`${base}/meta-ads`} icon={<TrendingUp />} tone="green" label="Return on ad spend" value={A.spendTotal ? `${roas.toFixed(2)}×` : "—"} sub="Net sales ÷ spend" />
            <Stat href={`${base}/meta-ads`} icon={<UserPlus />} tone="blue" label="Cost per lead" value={A.spendTotal && reachedLeads ? money(Math.round(A.spendTotal / reachedLeads)) : "—"} sub={`${n(reachedLeads)} leads`} />
            <Stat href={`${base}/customers?tab=customers`} icon={<ShoppingCart />} tone="purple" label="Cost per buyer" value={A.spendTotal && s.buyers.count ? money(Math.round(A.spendTotal / s.buyers.count)) : "—"} sub={`${n(s.buyers.count)} buyers`} />
            <Stat href={qs({ tab: "revenue" })} icon={<Wallet />} tone="teal" label="Profit after ads" value={money(s.net - A.spendTotal)} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_1.3fr]">
            <Card title="Spend by channel" icon={<Megaphone />}>
              {A.spend.length === 0 ? <Empty title="No ad spend recorded" desc="Add what you spend on Meta, Google, YouTube or Telegram ads to see your real return." /> : <Donut money data={Object.entries(A.spend.reduce<Record<string, number>>((m, r) => ({ ...m, [r.channel]: (m[r.channel] ?? 0) + Number(r.amount) }), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)} />}
            </Card>
            <Card title="Return by course" icon={<BookOpen />} sub="Spend tagged to a course compared with that course's net sales" pad={false}>
              {(() => {
                const byCourse = A.spend.filter((r) => r.course).reduce<Record<string, number>>((m, r) => ({ ...m, [r.course]: (m[r.course] ?? 0) + Number(r.amount) }), {});
                const rows = Object.entries(byCourse).map(([course, spent]) => { const st = s.byCourse.find((x) => x.label === course); const net = st ? st.revenue - st.refunded : 0; return { course, spent, net, orders: st?.purchases ?? 0 }; }).sort((a, b) => b.spent - a.spent);
                return rows.length === 0 ? <Empty title="No spend tagged to a course" desc="Pick a course when adding spend to compare returns per course." /> : (
                  <Table head={["Course", "Spend", "Net sales", "Orders", "ROAS", "Cost per order"]}>{rows.map((r) => <tr key={r.course}><td className="max-w-[220px] truncate font-semibold text-ink">{r.course}</td><td className="tabular-nums">{money(r.spent)}</td><td className="tabular-nums">{money(r.net)}</td><td className="tabular-nums">{n(r.orders)}</td><td><Badge tone={r.net / r.spent >= 3 ? "green" : r.net / r.spent >= 1 ? "orange" : "red"}>{(r.net / r.spent).toFixed(1)}×</Badge></td><td className="tabular-nums">{r.orders ? money(Math.round(r.spent / r.orders)) : "—"}</td></tr>)}</Table>
                );
              })()}
            </Card>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-[340px_1fr]">
            {canEdit && (
              <Card title="Add ad spend" icon={<Wallet />}>
                <ActionForm action={saveAdSpend.bind(null, slug)} reset className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="label"><LabelIcon text="Date" />Date</span><input type="date" name="spent_on" required defaultValue={toInput(new Date())} className="input" /></label>
                    <label><span className="label"><LabelIcon text="Amount (₹)" />Amount (₹)</span><input type="number" name="amount" required min={1} className="input" /></label>
                  </div>
                  <label className="block"><span className="label"><LabelIcon text="Channel" />Channel</span><select name="channel" className="input">{AD_CHANNELS.map((x) => <option key={x}>{x}</option>)}</select></label>
                  <label className="block"><span className="label"><LabelIcon text="Course (optional)" />Course (optional)</span><select name="course" className="input"><option value="">Whole brand</option>{A.courses.map((x) => <option key={x}>{x}</option>)}</select></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="label"><LabelIcon text="Leads (optional)" />Leads (optional)</span><input type="number" name="leads" min={0} className="input" /></label>
                    <label><span className="label"><LabelIcon text="Note" />Note</span><input name="note" maxLength={255} className="input" placeholder="Campaign name" /></label>
                  </div>
                  <Submit>Add spend</Submit>
                </ActionForm>
              </Card>
            )}
            <Card title="Spend entries" icon={<Receipt />} pad={false}>
              {A.spend.length === 0 ? <Empty title="No entries in this period" /> : (
                <Table head={["Date", "Channel", "Course", "Amount", "Leads", "Note", ""]}>
                  {A.spend.map((r) => <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.spent_on, "UTC")}</td><td>{r.channel}</td><td className="max-w-[180px] truncate">{r.course || "Whole brand"}</td><td className="tabular-nums font-semibold text-ink">{money(Number(r.amount))}</td><td className="tabular-nums">{r.leads ?? "—"}</td><td className="max-w-[160px] truncate">{r.note ?? ""}</td>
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
              <td className="max-w-[170px] truncate font-semibold text-ink" title={r.an}>{r.an}</td><td className="max-w-[170px] truncate" title={r.bn}>{r.bn}</td>
              <td className="tabular-nums">{n(Number(r.n))}</td><td className="tabular-nums font-semibold text-emerald-700">{n(Number(r.open_))}</td>
              <td className="text-right">{canEdit && Number(r.open_) > 0 && <ActionButton action={draftFor.bind(null, slug)} className="btn-primary btn-sm" fields={{ audience: `cross:${r.ca}:${r.cb}`, name: `Cross-sell ${r.bn}`, subject: `Next step after ${r.an}: ${r.bn}`, body: `Students who finished ${r.an} usually join ${r.bn} next. Here is why it helps, and a special price for you.` }}>Email</ActionButton>}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
