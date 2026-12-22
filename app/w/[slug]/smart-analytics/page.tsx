import { Suspense } from "react";
import Link from "@/components/panel-link";
import { BadgeIndianRupee, ChartNoAxesCombined, ChartPie, GraduationCap, MonitorPlay, ReceiptIndianRupee, ShoppingBag, TrendingDown, Trophy } from "@/components/ico";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/ui";
import { DateRange } from "@/components/date-range";
import { RankBars } from "@/components/charts";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { coursePerformance, type CourseRevenue } from "@/lib/course-performance";
import { spanOf, spanParams } from "@/lib/range";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Smart analytics" };
const num = (n: number) => n.toLocaleString("en-IN");
const pct = (part: number, total: number) => total ? `${Math.round(part / total * 1000) / 10}%` : "—";

function Ranking({ courses, by }: { courses: CourseRevenue[]; by: "revenue" | "sales" }) {
  return (
    <Card title={by === "revenue" ? "Top courses by revenue" : "Top courses by sales"} icon={by === "revenue" ? <Trophy /> : <ShoppingBag />} pad={false}>
      {!courses.length ? <Empty title="No paid enrollments" desc="Choose a longer period to include earlier sales." /> : (
        <Table head={["Course", "Sales", "Revenue", "Avg. price"]}>
          {courses.map((c) => (
            <tr key={c.id}>
              <td className="min-w-[110px] font-semibold text-ink">
                {c.name}
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                  <div className={by === "sales" ? "h-full bg-brand" : "h-full bg-emerald-500"} style={{ width: `${100 * c[by] / courses[0][by]}%` }} />
                </div>
              </td>
              <td className="tabular-nums">{num(c.sales)}</td>
              <td className="font-semibold tabular-nums">{money(c.revenue)}</td>
              <td className="tabular-nums">{money(c.revenue / c.sales)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

export default async function SmartAnalytics({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const [{ slug }, sp, scope] = await Promise.all([params, searchParams, readScope()]);
  const { ws } = await wsPage(slug, "reports.view");
  const span = spanOf(sp, ws.timezone, "7"), top = sp.top === "10" ? 10 : 5, base = `/${slug}/smart-analytics`;
  return (
    <>
      <PageHeader title="Smart analytics" icon={<ChartNoAxesCombined />} desc="See which courses earn the most and which demos lead to purchases."
        info={<p>Sales count active enrollments with a positive payment. Free access and refunded orders are excluded. Each student counts once toward the paid share, even if they bought several courses.</p>}>
        <DateRange href={base} span={span} all presets={[["7", "Last 7 days"], ["30", "Last 30 days"]]} keep={{ top: String(top) }} />
      </PageHeader>
      <Suspense key={JSON.stringify([span, scope, top])} fallback={<Card title="Course analytics"><p role="status" className="text-sm text-mute">Loading analytics…</p></Card>}>
        <SmartResults base={base} id={ws.id} scope={scope} span={span} top={top} />
      </Suspense>
    </>
  );
}

async function SmartResults({ base, id, scope, span, top }: { base: string; id: number; scope: Awaited<ReturnType<typeof readScope>>; span: ReturnType<typeof spanOf>; top: number }) {
  const { courses, demos, students, buyers, sales, revenue } = await coursePerformance(id, scope, span);
  const bySales = [...courses].sort((a, b) => b.sales - a.sales || b.revenue - a.revenue);
  const low = demos.filter((d) => d.demos >= 20).sort((a, b) => a.buyers / a.demos - b.buyers / b.demos);
  const share = pct(buyers, students);
  return (
    <>
      <div className="metric-grid">
        <Stat label="Revenue" value={money(revenue)} sub={span?.label ?? "All time"} icon={<BadgeIndianRupee />} tone="green" />
        <Stat label="Average price" value={sales ? money(revenue / sales) : "—"} sub={`${num(sales)} paid orders`} icon={<ReceiptIndianRupee />} />
        <Stat label="Students who bought" value={num(buyers)} sub="Unique buyers" icon={<GraduationCap />} tone="purple" />
        <Stat label="Paid students" value={share} sub={`Of ${num(students)} students on file`} icon={<ChartPie />} tone="teal"
          spark={students > 0 ? <svg viewBox="0 0 40 40" className="h-8 w-8 shrink-0 -rotate-90" aria-hidden>
            <circle cx="20" cy="20" r="16" fill="none" stroke="var(--chart-grid)" strokeWidth="6" />
            <circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" className="text-brand" pathLength="100" strokeDasharray={`${Math.min(100, 100 * buyers / students)} 100`} strokeWidth="6" />
          </svg> : undefined} />
      </div>
      <div className="insight-section-title">
        <h2 className="font-semibold text-ink">Course rankings</h2>
        <nav aria-label="Number of courses" className="flex gap-1">
          {[5, 10].map((n) => <Link key={n} aria-current={n === top ? "page" : undefined} className={n === top ? "btn-primary btn-sm" : "btn btn-sm"}
            href={`${base}?${new URLSearchParams({ ...spanParams(span), top: String(n) })}`} scroll={false}>Top {n}</Link>)}
        </nav>
      </div>
      <div className="insight-grid">
        <Ranking courses={courses.slice(0, top)} by="revenue" />
        <Ranking courses={bySales.slice(0, top)} by="sales" />
        <Card title="Most demo leads" icon={<MonitorPlay />} sub="Unique students per course">
          {demos.length ? <RankBars data={demos.slice(0, top).map((d) => ({ label: d.name, value: d.demos }))} color="var(--primary)" /> :
            <Empty title="No demos recorded" desc="Demo lead events from the app appear here." />}
        </Card>
        <Card title="Many demos, few buyers" icon={<TrendingDown />} sub="Lowest conversion among courses with at least 20 demo students" pad={false}>
          {!low.length ? <Empty title="No course reached 20 demo students" desc="Try a longer period to compare conversion rates." /> : (
            <Table head={["Course", "Demos", "Buyers", "Converted"]}>{low.slice(0, top).map((d) => (
              <tr key={d.name}><td className="font-semibold text-ink">{d.name}</td><td>{num(d.demos)}</td><td>{num(d.buyers)}</td><td>{pct(d.buyers, d.demos)}</td></tr>
            ))}</Table>
          )}
        </Card>
      </div>
      <p className="my-3 text-xs text-mute">Demo history covers the last 90 days. Conversion counts students who paid for a course after their demo of that course within the selected period.</p>
      <Card title="Student payment split" icon={<ChartPie />} sub="Students on file by the end of the period">
        {students ? <RankBars share data={[{ label: "Bought during this period", value: buyers }, { label: "No purchase during this period", value: Math.max(0, students - buyers) }]} /> :
          <Empty title="No students in this selection" desc="Check the dates and the product filter." />}
      </Card>
    </>
  );
}
