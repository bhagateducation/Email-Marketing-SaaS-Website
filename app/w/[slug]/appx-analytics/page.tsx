import Link from "next/link";
import { BadgeIndianRupee, BookOpen, ClipboardCheck, Download, MousePointerClick, Repeat, RotateCcw, ShoppingCart, Timer, UserPlus, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { appxStats, type EventRow } from "@/lib/appx-map";
import { appxRange, RANGES } from "@/lib/appx-range";
import { fmtDate } from "@/lib/pure";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Appx analytics" };
const n = (v: number) => v.toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Meter({ value, max, tone = "bg-brand" }: { value: number; max: number; tone?: string }) {
  return <span className="block h-2 w-full overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${max && value ? Math.max(2, (value / max) * 100) : 0}%` }} /></span>;
}
/** "+12% vs previous period", or nothing when there is no earlier data to compare with. */
function Delta({ now, before, invert }: { now: number; before: number; invert?: boolean }) {
  if (!before) return null;
  const d = Math.round(((now - before) / before) * 100);
  const good = invert ? d < 0 : d > 0;
  return <span className={d === 0 ? "text-mute" : good ? "text-emerald-700" : "text-red-700"}>{d > 0 ? "+" : ""}{d}% vs previous</span>;
}

export default async function AppxAnalytics({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  const tz = ctx.ws.timezone;
  const range = appxRange(sp, tz);
  const span = +range.to - +range.from;
  const prevFrom = new Date(+range.from - span);
  const course = sp.course || "";
  // shortcut: aggregates in memory over at most 100k events (this range plus the previous one); move to SQL rollups if an institute outgrows that.
  const all = (await q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND created_at >= ? AND created_at < ? ORDER BY id LIMIT 100000", [ctx.ws.id, prevFrom, range.to])) as EventRow[];
  const cur = all.filter((r) => new Date(r.created_at) >= range.from), prev = all.filter((r) => new Date(r.created_at) < range.from);
  const s = appxStats(cur, { course, tz }), p = appxStats(prev, { course, tz });
  const c = (e: string, x = s) => x.count[e] ?? 0;
  const courses = (await q("SELECT name FROM courses WHERE workspace_id=? ORDER BY name", [ctx.ws.id])).map((r) => r.name as string);
  const emails = [...new Set([...s.recovery.open, ...s.recentPurchases, ...s.recentTests, ...s.topSpenders].map((r) => r.email).filter(Boolean))];
  const leadId = new Map<string, number>(emails.length ? (await q("SELECT email, id FROM leads WHERE workspace_id=? AND email IN (?)", [ctx.ws.id, emails])).map((r) => [r.email, r.id]) : []);
  // Student contact details need leads.view; report-only roles see the numbers without the people.
  const pii = ctx.can("leads.view");
  const who = (email: string, name = "") => !pii ? "Student" : leadId.has(email) ? <Link href={`/w/${slug}/leads/${leadId.get(email)}`} className="text-brand hover:underline">{name || email}</Link> : (name || email || "—");
  const maxRev = Math.max(1, ...s.series.map((d) => d.revenue)), maxSign = Math.max(1, ...s.series.map((d) => d.signups));
  const maxCourse = Math.max(1, ...s.byCourse.map((r) => r.revenue));
  const maxHeat = Math.max(1, ...s.heat.flat());
  const maxScore = Math.max(1, ...s.scoreBuckets);
  const qs = (extra: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ days: range.custom ? "" : String(range.days), from: range.custom ? sp.from ?? "" : "", to: range.custom ? sp.to ?? "" : "", course, ...extra }).filter(([, v]) => v)).toString();
  const toInput = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

  return (
    <>
      <PageHeader title="Appx analytics" desc="Everything your Appx app reports through its webhooks: signups, demos, sales, cancelled payments, refunds and test results.">
        <a href={`/w/${slug}/appx-analytics/export${qs({})}`} className="btn btn-sm"><Download className="h-3.5 w-3.5" />Export CSV</a>
      </PageHeader>

      <Card className="mb-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="inline-flex rounded-full border border-line bg-white p-0.5" role="group" aria-label="Date range">
            {RANGES.map(([d, l]) => <a key={d} href={qs({ days: d, from: "", to: "" })} aria-current={!range.custom && Number(d) === range.days ? "true" : undefined} className={`rounded-full px-3 py-1 text-[12px] font-semibold ${!range.custom && Number(d) === range.days ? "bg-ink text-white" : "text-copy"}`}>{l}</a>)}
          </div>
          <form className="flex flex-wrap items-end gap-2" role="search">
            <label><span className="label">From</span><input type="date" name="from" defaultValue={toInput(range.from)} className="input w-auto" /></label>
            <label><span className="label">To</span><input type="date" name="to" defaultValue={toInput(new Date(+range.to - 1))} className="input w-auto" /></label>
            <label><span className="label">Course</span>
              <select name="course" defaultValue={course} className="input w-auto max-w-[240px]"><option value="">All courses and events</option>{courses.map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </label>
            <button className="btn">Apply</button>
            {(range.custom || course) && <Link href={`/w/${slug}/appx-analytics`} className="btn">Reset</Link>}
          </form>
        </div>
        <p className="hint mt-1.5">Showing {fmtDate(range.from, tz)} to {fmtDate(new Date(+range.to - 1), tz)}{course ? `, course “${course}” (signups, contacts and tests are hidden while a course is selected)` : ""}. Comparisons use the same length of time just before.</p>
      </Card>

      {cur.length === 0 ? (
        <Card><Empty title="No Appx events in this period" desc="Once your app sends webhooks, sales, signups and test results appear here."><Link href={`/w/${slug}/integrations`} className="btn btn-sm">Open Appx integration</Link></Empty></Card>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
            <Stat icon={<BadgeIndianRupee />} tone="green" label="Net sales" value={money(s.net)} sub={<Delta now={s.net} before={p.net} />} />
            <Stat icon={<ShoppingCart />} tone="purple" label="Purchases" value={n(c("purchase"))} sub={<>{n(s.buyers.count)} buyers · avg {money(c("purchase") ? Math.round(s.gross / c("purchase")) : 0)} <Delta now={c("purchase")} before={c("purchase", p)} /></>} />
            <Stat icon={<UserPlus />} tone="blue" label="App signups" value={n(c("signup"))} sub={<Delta now={c("signup")} before={c("signup", p)} />} />
            <Stat icon={<MousePointerClick />} tone="teal" label="Demo leads · contact forms" value={`${n(c("demo-lead"))} · ${n(c("contact"))}`} sub={<Delta now={c("demo-lead")} before={c("demo-lead", p)} />} />
            <Stat icon={<XCircle />} tone="orange" label="Cancelled payments" value={n(s.recovery.cancelled)} sub={`${n(s.recovery.recovered)} recovered (${pct(s.recovery.recovered, s.recovery.cancelled)}%)`} />
            <Stat icon={<RotateCcw />} tone="pink" label="Refunds" value={n(c("refund"))} sub={`${money(s.refundAmt)} · ${pct(c("refund"), c("purchase"))}% of purchases`} />
            <Stat icon={<ClipboardCheck />} tone="teal" label="Tests submitted" value={n(c("test-submitted"))} sub={`${n(s.buyers.testTakers)} students · ${n(c("test-uploaded"))} tests uploaded`} />
            <Stat icon={<BookOpen />} tone="blue" label="Courses published" value={n(c("course-published"))} />
            <Stat icon={<Timer />} tone="purple" label="Median time to first purchase" value={s.buyers.daysToBuy == null ? "—" : s.buyers.daysToBuy * 24 < 1 ? "under 1 h" : s.buyers.daysToBuy < 1 ? `${Math.round(s.buyers.daysToBuy * 24)} h` : `${s.buyers.daysToBuy.toFixed(1)} days`} sub="From first signup, demo, contact or cancelled payment" />
            <Stat icon={<Repeat />} tone="green" label="Repeat buyers" value={n(s.buyers.repeat)} sub={`${money(s.buyers.perBuyer)} net per buyer`} />
            <Stat icon={<ClipboardCheck />} tone="orange" label="Test takers who bought" value={`${pct(s.buyers.testTakersBought, s.buyers.testTakers)}%`} sub={`${n(s.buyers.testTakersBought)} of ${n(s.buyers.testTakers)}`} />
            <Stat icon={<UserPlus />} tone="pink" label="Signup → purchase" value={`${pct(s.funnel.bought, s.funnel.reached)}%`} sub={`${n(s.funnel.bought)} of ${n(s.funnel.reached)} students`} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="Funnel">
              <div className="space-y-2 text-[12.5px]">
                {([["Reached you (signup, demo or contact)", s.funnel.reached], ["Took a demo", s.funnel.demo], ["Bought a course", s.funnel.bought]] as [string, number][]).map(([l, v]) => (
                  <div key={l}><div className="mb-0.5 flex justify-between"><span className="text-ink">{l}</span><span className="tabular-nums">{n(v)} <span className="text-mute">({pct(v, s.funnel.reached)}%)</span></span></div><Meter value={v} max={s.funnel.reached} /></div>
                ))}
              </div>
              <p className="hint mt-2">Counted by student email within the selected period.</p>
            </Card>

            <Card title="Daily sales and signups">
              {s.series.length === 0 ? <Empty title="No sales or signups yet" /> : (
                <div className="space-y-1">
                  {s.series.slice(-31).map((d) => (
                    <div key={d.label} className="grid grid-cols-[52px_1fr_1fr_auto] items-center gap-2 text-[11.5px]">
                      <span className="text-mute">{fmtDate(new Date(d.label + "T12:00:00Z"), tz).replace(/,? \d{4}$/, "")}</span>
                      <Meter value={d.revenue} max={maxRev} tone="bg-emerald-500" />
                      <Meter value={d.signups} max={maxSign} tone="bg-indigo-300" />
                      <span className="w-[170px] text-right tabular-nums" title={`${d.purchases} purchases, ${d.signups} signups, ${d.cancelled} cancelled`}>{money(d.revenue)} <span className="text-mute">· {d.purchases} sold · {d.signups} new{d.cancelled ? ` · ${d.cancelled} cancelled` : ""}</span></span>
                    </div>
                  ))}
                  <p className="hint pt-1">Green: sales. Light: signups. Latest 31 days with activity.</p>
                </div>
              )}
            </Card>
          </div>

          <Card title="Courses" pad={false} className="mt-3">
            {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
              <Table head={["Course", "Demo leads", "Purchases", "Sales", "", "Cancelled", "Demo → buy", "Refunds"]}>
                {s.byCourse.map((r) => (
                  <tr key={r.label}>
                    <td className="max-w-[260px] truncate"><Link href={qs({ course: r.label })} className="text-brand hover:underline" title={`Filter to ${r.label}`}>{r.label}</Link></td>
                    <td className="tabular-nums">{n(r.demos)}</td>
                    <td className="tabular-nums">{n(r.purchases)}</td>
                    <td className="tabular-nums">{money(r.revenue)}</td>
                    <td className="w-[18%] min-w-[90px]"><Meter value={r.revenue} max={maxCourse} tone="bg-emerald-500" /></td>
                    <td className="tabular-nums">{n(r.cancelled)}</td>
                    <td className="tabular-nums">{r.demos ? `${pct(r.purchases, r.demos)}%` : "—"}</td>
                    <td className="tabular-nums">{n(r.refunds)}{r.refunded ? ` · ${money(r.refunded)}` : ""}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card title="When students buy">
              {c("purchase") === 0 ? <Empty title="No purchases yet" /> : (
                <div className="overflow-x-auto">
                  <table className="text-[10.5px]" aria-label="Purchases by weekday and hour">
                    <thead><tr><th />{Array.from({ length: 24 }, (_, h) => <th key={h} scope="col" className="w-[18px] font-normal text-mute">{h % 3 === 0 ? h : ""}</th>)}</tr></thead>
                    <tbody>
                      {s.heat.map((row, i) => (
                        <tr key={i}><th scope="row" className="pr-1.5 text-left font-normal text-mute">{WD[i]}</th>
                          {row.map((v, h) => <td key={h} title={`${WD[i]} ${h}:00 · ${v} purchases`} className="p-[1px]"><span className="block h-[16px] w-[16px] rounded-[3px]" style={{ background: v ? `rgba(16,185,129,${0.15 + 0.85 * (v / maxHeat)})` : "#f3f4f6" }} /></td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="hint mt-1.5">Darker means more purchases. Schedule campaigns just before your busiest hours.</p>
                </div>
              )}
            </Card>
            <Card title="Test score distribution">
              {c("test-submitted") === 0 ? <Empty title="No test submissions yet" /> : (
                <div className="space-y-1.5 text-[12px]">
                  {["0–19%", "20–39%", "40–59%", "60–79%", "80–100%"].map((l, i) => (
                    <div key={l} className="grid grid-cols-[64px_1fr_40px] items-center gap-2"><span className="text-ink">{l}</span><Meter value={s.scoreBuckets[i]} max={maxScore} tone={i < 2 ? "bg-red-400" : i < 3 ? "bg-amber-400" : "bg-emerald-500"} /><span className="text-right tabular-nums">{n(s.scoreBuckets[i])}</span></div>
                  ))}
                  <p className="hint pt-1">Low scorers and top scorers each have their own audience and automation in App marketing.</p>
                </div>
              )}
            </Card>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {([["Payment modes", s.byMode], ["Coupons used", s.byCoupon], ["Product types", s.byProduct]] as const).map(([title, list]) => (
              <Card key={title} title={title} pad={false}>
                {list.length === 0 ? <Empty title="Nothing reported yet" /> : (
                  <Table head={["", "Purchases", "Sales"]}>{list.map((r) => <tr key={r.label}><td className="text-ink">{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>
                )}
              </Card>
            ))}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Card title="Students by state or district" pad={false}>
              {s.byPlace.length === 0 ? <Empty title="No location data yet" desc="Appx sends state with purchases and district with signups." /> : (
                <Table head={["Place", "Signups", "Purchases"]}>{s.byPlace.map((r) => <tr key={r.label}><td className="text-ink">{r.label}</td><td className="tabular-nums">{n(r.signups)}</td><td className="tabular-nums">{n(r.purchases)}</td></tr>)}</Table>
              )}
            </Card>
            <Card title="Top students by spend" pad={false}>
              {s.topSpenders.length === 0 ? <Empty title="No purchases yet" /> : (
                <Table head={["Student", "Purchases", "Net spend"]}>{s.topSpenders.map((r) => <tr key={r.email}><td className="max-w-[180px] truncate">{who(r.email)}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>
              )}
            </Card>
            <Card title="Lead status on cancelled payments" pad={false}>
              {s.byStatus.length === 0 ? <Empty title="Nothing reported yet" desc="Appx sends a status such as Hot with cancelled payments." /> : (
                <Table head={["Status", "Cancelled payments"]}>{s.byStatus.map((r) => <tr key={r.label}><td className="capitalize text-ink">{r.label}</td><td className="tabular-nums">{n(r.n)}</td></tr>)}</Table>
              )}
            </Card>
          </div>

          <Card title="Tests" pad={false} className="mt-3">
            {s.byTest.length === 0 ? <Empty title="No test submissions yet" /> : (
              <Table head={["Test", "Attempts", "Average", "Best", "Under 40%"]}>{s.byTest.map((r) => <tr key={r.label}><td className="max-w-[260px] truncate text-ink" title={r.label}>{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{r.avg}%</td><td className="tabular-nums">{r.best}%</td><td className="tabular-nums">{n(r.low)} <span className="text-mute">({pct(r.low, r.n)}%)</span></td></tr>)}</Table>
            )}
          </Card>

          <Card title={`Cancelled payments not yet recovered (${n(s.recovery.cancelled - s.recovery.recovered)})`} pad={false} className="mt-3">
            {s.recovery.open.length === 0 ? <Empty title="Every cancelled payment was recovered" /> : (
              <Table head={["When", "Student", "Phone", "Course", "Status", "Payment link"]}>
                {s.recovery.open.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td>
                    <td className="max-w-[200px] truncate">{who(r.email, r.name)}</td>
                    <td className="whitespace-nowrap">{r.phone && pii ? <a href={`tel:${r.phone}`} className="text-brand hover:underline">{r.phone}</a> : "—"}</td>
                    <td className="max-w-[220px] truncate" title={r.course}>{r.course || "—"}</td>
                    <td className="capitalize">{r.status || "—"}</td>
                    <td>{r.link ? <a href={r.link} target="_blank" rel="noreferrer" className="text-brand hover:underline">Open</a> : "—"}</td>
                  </tr>
                ))}
              </Table>
            )}
            <p className="hint px-3 pb-2.5">These students started paying and stopped. The “Payment recovery” automation emails them; call the ones with high-value courses.</p>
          </Card>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card title="Latest purchases" pad={false}>
              {s.recentPurchases.length === 0 ? <Empty title="No purchases yet" /> : (
                <Table head={["When", "Student", "Course", "Amount", "Mode"]}>
                  {s.recentPurchases.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[160px] truncate" title={r.course}>{r.course}</td><td className="tabular-nums">{money(r.amount)}</td><td>{r.mode || "—"}{r.coupon ? ` · ${r.coupon}` : ""}</td></tr>)}
                </Table>
              )}
            </Card>
            <Card title="Latest test results" pad={false}>
              {s.recentTests.length === 0 ? <Empty title="No test results yet" /> : (
                <Table head={["When", "Student", "Test", "Score"]}>
                  {s.recentTests.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[180px] truncate" title={r.test}>{r.test}</td><td className="tabular-nums">{r.marks}{r.total ? `/${r.total}` : ""}</td></tr>)}
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
