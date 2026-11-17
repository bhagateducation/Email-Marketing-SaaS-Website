import Link from "next/link";
import { BadgeIndianRupee, BookOpen, ClipboardCheck, MousePointerClick, RotateCcw, ShoppingCart, UserPlus, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { appxStats, type EventRow } from "@/lib/appx-map";
import { fmtDate } from "@/lib/pure";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Appx analytics" };
const RANGES: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "12 months"]];
const n = (v: number) => v.toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Meter({ value, max, tone = "bg-brand" }: { value: number; max: number; tone?: string }) {
  return <span className="block h-2 w-full overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} /></span>;
}

export default async function AppxAnalytics({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ days?: string }> }) {
  const { slug } = await params;
  const want = (await searchParams).days;
  const days = RANGES.some(([d]) => d === want) ? Number(want) : 30;
  const ctx = await wsPage(slug, "reports.view");
  const tz = ctx.ws.timezone;
  const since = new Date(Date.now() - days * 864e5);
  // shortcut: aggregates in memory over at most 50k events per range; move to SQL rollups if an institute outgrows that.
  const rows = (await q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND created_at >= ? ORDER BY id LIMIT 50000", [ctx.ws.id, since])) as EventRow[];
  const s = appxStats(rows);
  const c = (e: string) => s.count[e] ?? 0;
  const emails = [...new Set([...s.recovery.open, ...s.recentPurchases, ...s.recentTests].map((r) => r.email).filter(Boolean))];
  const leadId = new Map<string, number>(emails.length ? (await q("SELECT email, id FROM leads WHERE workspace_id=? AND email IN (?)", [ctx.ws.id, emails])).map((r) => [r.email, r.id]) : []);
  const who = (email: string, name: string) => leadId.has(email) ? <Link href={`/w/${slug}/leads/${leadId.get(email)}`} className="text-brand hover:underline">{name || email}</Link> : (name || email || "—");
  const maxRev = Math.max(1, ...s.series.map((d) => d.revenue)), maxSign = Math.max(1, ...s.series.map((d) => d.signups));
  const maxCourse = Math.max(1, ...s.byCourse.map((r) => r.revenue));

  return (
    <>
      <PageHeader title="Appx analytics" desc="Everything your Appx app reports through its webhooks: signups, demos, sales, cancelled payments, refunds and test results.">
        <div className="inline-flex rounded-full border border-line bg-white p-0.5" role="group" aria-label="Date range">
          {RANGES.map(([d, l]) => <a key={d} href={`?days=${d}`} aria-current={Number(d) === days ? "true" : undefined} className={`rounded-full px-3 py-1 text-[12px] font-semibold ${Number(d) === days ? "bg-ink text-white" : "text-copy"}`}>{l}</a>)}
        </div>
      </PageHeader>

      {rows.length === 0 ? (
        <Card><Empty title="No Appx events in this period" desc="Once your app sends webhooks, sales, signups and test results appear here."><Link href={`/w/${slug}/integrations`} className="btn btn-sm">Open Appx integration</Link></Empty></Card>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <Stat icon={<BadgeIndianRupee />} tone="green" label="Net sales" value={money(s.net)} sub={`${money(s.gross)} gross · ${money(s.refundAmt)} refunded`} />
            <Stat icon={<ShoppingCart />} tone="purple" label="Purchases" value={n(c("purchase"))} sub={`${n(s.funnel.buyers)} unique buyers · avg ${money(c("purchase") ? Math.round(s.gross / c("purchase")) : 0)}`} />
            <Stat icon={<UserPlus />} tone="blue" label="App signups" value={n(c("signup"))} sub={`${n(c("demo-lead"))} demo leads · ${n(c("contact"))} contact forms`} />
            <Stat icon={<XCircle />} tone="orange" label="Cancelled payments" value={n(s.recovery.cancelled)} sub={`${n(s.recovery.recovered)} recovered (${pct(s.recovery.recovered, s.recovery.cancelled)}%)`} />
            <Stat icon={<RotateCcw />} tone="pink" label="Refunds" value={n(c("refund"))} sub={money(s.refundAmt)} />
            <Stat icon={<ClipboardCheck />} tone="teal" label="Tests submitted" value={n(c("test-submitted"))} sub={`${n(c("test-uploaded"))} tests uploaded`} />
            <Stat icon={<BookOpen />} tone="blue" label="Courses published" value={n(c("course-published"))} />
            <Stat icon={<MousePointerClick />} tone="green" label="Signup → purchase" value={`${pct(s.funnel.bought, s.funnel.reached)}%`} sub={`${n(s.funnel.bought)} of ${n(s.funnel.reached)} students`} />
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
                      <span className="w-[150px] text-right tabular-nums" title={`${d.purchases} purchases, ${d.signups} signups`}>{money(d.revenue)} <span className="text-mute">· {d.purchases} sold · {d.signups} new</span></span>
                    </div>
                  ))}
                  <p className="hint pt-1">Green: sales. Light: signups. Latest 31 days of the period with activity.</p>
                </div>
              )}
            </Card>
          </div>

          <Card title="Courses" pad={false} className="mt-3">
            {s.byCourse.length === 0 ? <Empty title="No course activity yet" /> : (
              <Table head={["Course", "Demo leads", "Purchases", "Sales", "", "Cancelled", "Refunds"]}>
                {s.byCourse.map((r) => (
                  <tr key={r.label}>
                    <td className="max-w-[240px] truncate text-ink" title={r.label}>{r.label}</td>
                    <td className="tabular-nums">{n(r.demos)}</td>
                    <td className="tabular-nums">{n(r.purchases)}</td>
                    <td className="tabular-nums">{money(r.revenue)}</td>
                    <td className="w-[22%] min-w-[90px]"><Meter value={r.revenue} max={maxCourse} tone="bg-emerald-500" /></td>
                    <td className="tabular-nums">{n(r.cancelled)}</td>
                    <td className="tabular-nums">{n(r.refunds)}{r.refunded ? ` · ${money(r.refunded)}` : ""}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {([["Payment modes", s.byMode], ["Coupons used", s.byCoupon], ["Product types", s.byProduct]] as const).map(([title, list]) => (
              <Card key={title} title={title} pad={false}>
                {list.length === 0 ? <Empty title="Nothing reported yet" /> : (
                  <Table head={["", "Purchases", "Sales"]}>{list.map((r) => <tr key={r.label}><td className="text-ink">{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{money(r.amt)}</td></tr>)}</Table>
                )}
              </Card>
            ))}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card title="Students by state or district" pad={false}>
              {s.byPlace.length === 0 ? <Empty title="No location data yet" desc="Appx sends state with purchases and district with signups." /> : (
                <Table head={["Place", "Signups", "Purchases"]}>{s.byPlace.map((r) => <tr key={r.label}><td className="text-ink">{r.label}</td><td className="tabular-nums">{n(r.signups)}</td><td className="tabular-nums">{n(r.purchases)}</td></tr>)}</Table>
              )}
            </Card>
            <Card title="Tests" pad={false}>
              {s.byTest.length === 0 ? <Empty title="No test submissions yet" /> : (
                <Table head={["Test", "Attempts", "Average", "Best"]}>{s.byTest.map((r) => <tr key={r.label}><td className="max-w-[220px] truncate text-ink" title={r.label}>{r.label}</td><td className="tabular-nums">{n(r.n)}</td><td className="tabular-nums">{r.avg}%</td><td className="tabular-nums">{r.best}%</td></tr>)}</Table>
              )}
            </Card>
          </div>

          <Card title={`Cancelled payments not yet recovered (${s.recovery.cancelled - s.recovery.recovered})`} pad={false} className="mt-3">
            {s.recovery.open.length === 0 ? <Empty title="Every cancelled payment was recovered" /> : (
              <Table head={["When", "Student", "Phone", "Course", "Purchase link"]}>
                {s.recovery.open.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td>
                    <td className="max-w-[200px] truncate">{who(r.email, r.name)}</td>
                    <td className="whitespace-nowrap">{r.phone ? <a href={`tel:${r.phone}`} className="text-brand hover:underline">{r.phone}</a> : "—"}</td>
                    <td className="max-w-[200px] truncate">{r.course || "—"}</td>
                    <td className="max-w-[160px] truncate">{r.link ? <a href={r.link} target="_blank" rel="noreferrer" className="text-brand hover:underline">Open</a> : "—"}</td>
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
                  {s.recentPurchases.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[160px] truncate">{r.course}</td><td className="tabular-nums">{money(r.amount)}</td><td>{r.mode || "—"}{r.coupon ? ` · ${r.coupon}` : ""}</td></tr>)}
                </Table>
              )}
            </Card>
            <Card title="Latest test results" pad={false}>
              {s.recentTests.length === 0 ? <Empty title="No test results yet" /> : (
                <Table head={["When", "Student", "Test", "Score"]}>
                  {s.recentTests.map((r, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(r.at, tz, true)}</td><td className="max-w-[160px] truncate">{who(r.email, r.name)}</td><td className="max-w-[180px] truncate">{r.test}</td><td className="tabular-nums">{r.marks}{r.total ? `/${r.total}` : ""}</td></tr>)}
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
