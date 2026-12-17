import Link from "next/link";
import { BadgeIndianRupee, Eye, Sparkles, Tag, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { money } from "@/lib/billing";
import { spanOf } from "@/lib/range";
import { manyLookFewBuy, topCourses } from "@/lib/insights";
import { Card, cx, Empty, PageHeader, Stat } from "@/components/ui";
import { PeriodPills } from "@/components/client";
import { Ring } from "@/components/charts";

export const metadata = { title: "Smart analytics" };
/** "Many look, few buy" lists courses where at least this many students opened the demo in the period (as in the reference panel). */
const MIN_DEMO = 20;
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0);
const PERIODS: [string, string][] = [["7", "Last 7 days"], ["30", "Last 30 days"], ["all", "All time"]];

type CourseRow = { id: number; name: string; sales: number; revenue: number; avg: number };

function Bar({ v, color }: { v: number; color: string }) {
  return <span className="block h-1.5 w-full min-w-12 overflow-hidden rounded-full bg-[var(--line)]"><span className="block h-full rounded-full" style={{ width: `${Math.max(v, 3)}%`, background: color }} /></span>;
}

function CourseTable({ rows, color, slug }: { rows: (CourseRow & { bar: number })[]; color: string; slug: string }) {
  if (!rows.length) return <Empty title="No sales in this period" desc="Purchases from your app show here by course." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs font-semibold uppercase tracking-wide text-mute"><th className="w-6 py-1.5">#</th><th>Course</th><th className="text-right">Sales</th><th className="text-right">Revenue</th><th className="text-right max-sm:hidden">Avg price</th><th className="w-24 max-sm:hidden" /></tr></thead>
        <tbody className="divide-y divide-line/70">
          {rows.map((r, i) => (
            <tr key={r.id}>
              <td className="py-2 text-xs text-mute">{i + 1}</td>
              <td className="max-w-[260px] pr-2"><Link href={`/${slug}/courses`} className="line-clamp-2 font-semibold text-ink hover:text-brand">{r.name}</Link></td>
              <td className="text-right tabular-nums">{n(r.sales)}</td>
              <td className="text-right font-semibold tabular-nums">{money(r.revenue)}</td>
              <td className="text-right tabular-nums text-mute max-sm:hidden">{money(r.avg)}</td>
              <td className="pl-3 max-sm:hidden"><Bar v={r.bar} color={color} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function SmartAnalytics({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/smart-analytics`;
  const range = PERIODS.some(([k]) => k === sp.range) ? sp.range : "30";
  const top = sp.top === "10" ? 10 : 5;
  const span = spanOf({ range }, tz, "30"); // null = all time
  const from = span?.from ?? new Date(0), to = span?.to ?? new Date();
  const m = (d: Date) => Math.floor(+d / 60_000);
  const key = `${id}|${m(from)}|${m(to)}`;
  const [courses, buyers, demos, all, signups] = await Promise.all([
    memo(`sa-c|${key}`, 60_000, () => q<{ id: number; name: string; sales: number; revenue: number }>(
      `SELECT c.id, c.name, COUNT(*) sales, COALESCE(SUM(e.amount),0) revenue FROM enrollments e JOIN courses c ON c.id = e.course_id AND c.workspace_id = e.workspace_id
       WHERE e.workspace_id = ? AND e.status = 'active' AND e.created_at >= ? AND e.created_at < ? GROUP BY c.id, c.name`, [id, from, to])),
    memo(`sa-b|${key}`, 60_000, () => one("SELECT COUNT(DISTINCT lead_id) n FROM enrollments WHERE workspace_id = ? AND status = 'active' AND created_at >= ? AND created_at < ?", [id, from, to])),
    // Students who opened a course's demo in the period (each once per course), and how many of them bought that course in the period.
    memo(`sa-d|${key}`, 60_000, () => q<{ id: number; name: string; demo: number; bought: number }>(
      `SELECT c.id, c.name, COUNT(DISTINCT s.lead_id) demo,
              COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id = s.workspace_id AND e.lead_id = s.lead_id AND e.course_id = s.course_id
                AND e.status = 'active' AND e.created_at >= ? AND e.created_at < ?) THEN s.lead_id END) bought
       FROM intent_signals s JOIN courses c ON c.id = s.course_id AND c.workspace_id = s.workspace_id
       WHERE s.workspace_id = ? AND s.kind = 'demo' AND s.created_at >= ? AND s.created_at < ? GROUP BY c.id, c.name`, [from, to, id, from, to])),
    memo(`sa-a|${id}|${m(to)}`, 60_000, () => one("SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id = ?) students, (SELECT COUNT(DISTINCT lead_id) FROM enrollments WHERE workspace_id = ? AND status = 'active') paid", [id, id])),
    // New signups = signup EVENTS in the period (R11), not students first seen in it.
    memo(`sa-s|${key}`, 60_000, () => one("SELECT COUNT(*) n FROM inbound_events WHERE workspace_id = ? AND event = 'signup' AND status IN ('processed','logged') AND created_at >= ? AND created_at < ?", [id, from, to])),
  ]);
  const rows: CourseRow[] = courses.map((c) => ({ id: Number(c.id), name: String(c.name), sales: Number(c.sales), revenue: Number(c.revenue), avg: Number(c.sales) ? Number(c.revenue) / Number(c.sales) : 0 }));
  const revenue = rows.reduce((a, r) => a + r.revenue, 0), sales = rows.reduce((a, r) => a + r.sales, 0);
  const students = Number(all?.students ?? 0), paid = Number(all?.paid ?? 0), unpaid = students - paid;
  const demoRows = demos.map((d) => ({ id: Number(d.id), name: String(d.name), demo: Number(d.demo), bought: Number(d.bought) }));
  const mostDemo = topCourses(demoRows, "demo", top);
  const fewBuy = manyLookFewBuy(demoRows, MIN_DEMO).slice(0, top);
  const label = span ? `${span.label} · ${span.fromDay.split("-").reverse().join("/")} – ${span.toDay.split("-").reverse().join("/")}` : "All time";
  const href = (o: Record<string, string>) => `${base}?${new URLSearchParams({ range, top: String(top), ...o })}`;

  return (
    <>
      <PageHeader icon={<Sparkles />} tone="violet" title="Smart analytics" desc={`${label} · which courses sell, which ones people look at`}>
        <div className="flex flex-wrap rounded-full border border-line bg-[var(--card)] p-1"><PeriodPills items={PERIODS.map(([k, l]) => ({ label: l, href: href({ range: k }), on: k === range }))} /></div>
      </PageHeader>
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 sm:col-span-1"><Stat label="Revenue" value={money(revenue)} sub={`${n(sales)} sale${sales === 1 ? "" : "s"}`} icon={<BadgeIndianRupee />} tone="green" /></div>
        <div className="col-span-2 sm:col-span-1"><Stat label="Average price" value={money(sales ? revenue / sales : 0)} sub="revenue ÷ sales" icon={<Tag />} tone="blue" /></div>
        <Stat label="Students who bought" value={n(Number(buyers?.n ?? 0))} sub={`in this period · ${n(Number(signups?.n ?? 0))} new signups`} icon={<Users />} tone="orange" />
        <Stat label="Paid students" value={`${pct(paid, students)}%`} sub={`${n(paid)} paid · ${n(unpaid)} unpaid (all students)`} icon={<Users />} spark={<span className="max-sm:hidden"><Ring pct={pct(paid, students)} size={40} label="" /></span>} tone="purple" />
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className="text-mute">Show</span>
        <div className="flex rounded-full border border-line bg-[var(--card)] p-1"><PeriodPills items={[5, 10].map((t) => ({ label: `Top ${t}`, href: href({ top: String(t) }), on: t === top }))} /></div>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Top courses by revenue" icon={<BadgeIndianRupee />}><CourseTable rows={topCourses(rows, "revenue", top)} color="#10b981" slug={slug} /></Card>
        <Card title="Top courses by sales (enrolments)" icon={<Users />}><CourseTable rows={topCourses(rows, "sales", top)} color="#2563eb" slug={slug} /></Card>
        <Card title="Most demo leads" icon={<Eye />} sub="A student who opens the demo of a course several times counts once.">
          {mostDemo.length === 0 ? <Empty title="No demo leads in this period" desc="Demo leads from your app show here by course." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs font-semibold uppercase tracking-wide text-mute"><th className="w-6 py-1.5">#</th><th>Course</th><th className="text-right">Students who opened the demo</th><th className="w-24 max-sm:hidden" /></tr></thead>
              <tbody className="divide-y divide-line/70">{mostDemo.map((r, i) => (
                <tr key={r.id}><td className="py-2 text-xs text-mute">{i + 1}</td><td className="max-w-[260px] pr-2"><span className="line-clamp-2 font-semibold text-ink">{r.name}</span></td><td className="text-right font-semibold tabular-nums">{n(r.demo)}</td><td className="pl-3 max-sm:hidden"><Bar v={r.bar} color="#7c3aed" /></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
        <Card title="Many look, few buy" icon={<Eye />} className="border-amber-200" sub={`Courses where at least ${MIN_DEMO} students opened the demo in this period, and how many of them bought that course. Lowest rate first.`}>
          {fewBuy.length === 0 ? <Empty title={`No course has ${MIN_DEMO}+ demo students in this period`} desc="Pick a longer period, or wait for more demo leads." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs font-semibold uppercase tracking-wide text-mute"><th className="py-1.5">Course</th><th className="text-right">Opened the demo</th><th className="text-right">Bought it</th><th className="text-right">Rate</th></tr></thead>
              <tbody className="divide-y divide-line/70">{fewBuy.map((r) => (
                <tr key={r.id}><td className="max-w-[260px] py-2 pr-2"><span className="line-clamp-2 font-semibold text-ink">{r.name}</span></td><td className="text-right tabular-nums">{n(r.demo)}</td><td className="text-right tabular-nums">{n(r.bought)}</td>
                  <td className="text-right"><span className={cx("chip px-2 py-0.5", r.rate < 5 ? "tone-red" : r.rate < 15 ? "tone-amber" : "tone-green")}>{r.rate}%</span></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      </div>
      <Card className="mt-3" title="Paid and unpaid students" icon={<Users />} sub="All students, at any time">
        {students === 0 ? <Empty title="No students yet" desc="Students from your app, landing pages and imports show here." /> : (
          <div className="space-y-2">
            <div className="flex h-3 overflow-hidden rounded-full bg-[var(--line)]" role="img" aria-label={`${pct(paid, students)}% paid`}>
              <span className="h-full bg-emerald-500" style={{ width: `${(paid / students) * 100}%` }} /><span className="h-full bg-amber-400" style={{ width: `${(unpaid / students) * 100}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />Paid <b className="tabular-nums">{n(paid)}</b> ({pct(paid, students)}%)</span>
              <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Unpaid <b className="tabular-nums">{n(unpaid)}</b> ({pct(unpaid, students)}%)</span>
              {ctx.can("leads.view") && <Link href={`/${slug}/audience?paid=unpaid&days=30`} className="text-brand hover:underline">See unpaid students with recent activity</Link>}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
