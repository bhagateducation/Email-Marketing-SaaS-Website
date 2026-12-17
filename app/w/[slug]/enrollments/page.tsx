import Link from "@/components/panel-link";
import { EnrollmentTable } from "@/components/enrollment-table";
import { HELP } from "@/components/help";
import { GraduationCap as GraduationCapIcon } from "lucide-react";
import { BadgeIndianRupee, Plus, Receipt, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate, zoneOffsetSql } from "@/lib/pure";
import { Chart, RankBars } from "@/components/charts";
import { TrendingUp, BookOpen } from "lucide-react";
import { Card, Empty, Field, PageHeader, Select, Stat } from "@/components/ui";
import { ActionForm, Modal, Submit, FilterMenu } from "@/components/client";
import { recordEnrollment } from "@/app/actions/leads";
import { DateRange } from "@/components/date-range";
import { bucketsOf, listDefault, spanOf, spanParams } from "@/lib/range";
import { readScope } from "@/lib/scope";
import { kindSql } from "@/lib/pure";
import { memo, chartKey } from "@/lib/memo";

export const metadata = { title: "Enrollments" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

export default async function Enrollments({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "enrollments.manage");
  const id = ctx.ws.id;
  const sp = await searchParams, PER = 50, page = Math.max(1, Number(sp.page) || 1);
  const span = spanOf(sp, ctx.ws.timezone, listDefault(sp)); // none = all time
  const scope = await readScope();
  const where = `e.workspace_id=?${scope ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scope}')` : ""}${span ? " AND e.created_at >= ? AND e.created_at < ?" : ""}`, wp = span ? [id, span.from, span.to] : [id];
  const opt = async (sql: string) => (await q(sql, [id])).map((r) => [r.id, r.name] as [number, string]);
  // Charts: revenue and orders per day for the picked period (last 30 days when showing all time), and sales by course for everything in the table.
  const tz = ctx.ws.timezone, cTo = span?.to ?? new Date(), cFrom = span?.from ?? new Date(+cTo - 30 * 864e5), bk = bucketsOf(cFrom, cTo, tz), cDays = bk.keys; // one day: hour by hour
  const sc = scope ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scope}')` : "";
  const [[sum], rows, courses, batches, offers, [daily, byCourse]] = await Promise.all([
    // Totals cover the whole period, not just the page on screen.
    q(`SELECT COUNT(*) n, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)), 0) collected, COALESCE(SUM(e.status='refunded'), 0) refunds,
    COALESCE(SUM(IF(e.status='refunded', e.amount, 0)), 0) refunded, COUNT(DISTINCT IF(e.status='refunded', NULL, e.lead_id)) students FROM enrollments e WHERE ${where}`, wp),
    q(
    `SELECT e.id, e.lead_id, e.status, e.amount, e.source, e.created_at, l.name, l.email, c.name course, b.name batch, o.name offer, cp.name campaign FROM enrollments e JOIN leads l ON l.id=e.lead_id JOIN courses c ON c.id=e.course_id
     LEFT JOIN batches b ON b.id=e.batch_id LEFT JOIN offers o ON o.id=e.offer_id LEFT JOIN campaigns cp ON cp.id=e.campaign_id WHERE ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`, [...wp, PER, (page - 1) * PER]),
    opt("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name"),
    opt("SELECT id, name FROM batches WHERE workspace_id=? ORDER BY start_date DESC"),
    opt("SELECT id, name FROM offers WHERE workspace_id=? AND status='active' ORDER BY name"),
    memo(chartKey("ec", id, tz, where, wp, cFrom, cTo), 60_000, () => Promise.all([
      q(`SELECT DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', ${zoneOffsetSql(tz, "e.created_at", cFrom, cTo)}), '${bk.fmt}') d, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)),0) rev, COALESCE(SUM(e.status<>'refunded'),0) orders, COALESCE(SUM(e.status='refunded'),0) refunds
       FROM enrollments e WHERE e.workspace_id=? AND e.created_at >= ? AND e.created_at < ?${sc} GROUP BY d`, [id, cFrom, cTo]),
      q(`SELECT c.name label, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)),0) rev, COALESCE(SUM(e.status<>'refunded'),0) orders FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE ${where} GROUP BY c.id, c.name ORDER BY rev DESC, orders DESC LIMIT 8`, wp),
    ])),
  ]);
  const kept = Number(sum.n) - Number(sum.refunds);
  const pages = Math.max(1, Math.ceil(Number(sum.n) / PER));
  const total = Number(sum.collected);
  const dm = new Map(daily.map((r) => [String(r.d), r]));
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ ...spanParams(span), ...x }).filter(([, v]) => v)).toString();

  return (
    <>
      <PageHeader info={HELP.enrollments} icon={<GraduationCapIcon />} tone="teal" title="Enrollments" desc={`${Number(sum.n).toLocaleString("en-IN")} recorded · ${money(total)} collected${span ? ` · ${span.label}` : ""}`}>
        <DateRange href={`/${slug}/enrollments`} span={span} all />
        <Modal label={<><Plus className="h-3.5 w-3.5" />Record enrollment</>} title="Record enrollment" className="btn-primary">
          {courses.length === 0 ? <p className="text-[13px]">Add a course first under Courses.</p> : (
            <ActionForm action={recordEnrollment.bind(null, slug)} reset className="grid gap-3 sm:grid-cols-2">
              <Field label="Student email" name="email" type="email" required wrap="sm:col-span-2" hint="An existing lead is matched by email; otherwise a new lead is created." />
              <Field label="Name" name="name" maxLength={120} wrap="sm:col-span-2" />
              <Select label="Course" name="course_id" required options={courses} wrap="sm:col-span-2" />
              <Select label="Batch" name="batch_id" blank="None" options={batches} />
              <Select label="Offer applied" name="offer_id" blank="None" options={offers} />
              <Field label="Amount paid (₹)" name="amount" type="number" min={0} defaultValue={0} />
              <div className="sm:col-span-2"><Submit>Record enrollment</Submit></div>
            </ActionForm>
          )}
        </Modal>
        <FilterMenu bare />
      </PageHeader>
      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat href={`/${slug}/customers${qs({ tab: "customers" })}`} icon={<GraduationCapIcon />} tone="teal" label="Enrollments" value={n(sum.n)} sub={`${n(sum.students)} paying students`} />
        <Stat icon={<BadgeIndianRupee />} tone="green" label="Collected" value={money(total)} sub="After refunds" />
        <Stat icon={<Receipt />} tone="blue" label="Average order" value={money(kept ? Math.round(total / kept) : 0)} sub={`${n(kept)} kept orders`} />
        <Stat icon={<XCircle />} tone="red" label="Refunded" value={money(Number(sum.refunded))} sub={`${n(sum.refunds)} ${Number(sum.refunds) === 1 ? "refund" : "refunds"}`} />
      </div>
      {(daily.length > 0 || byCourse.length > 0) && (
        <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
          <Card title="Sales per day" icon={<TrendingUp />} sub={span ? span.label : "Last 30 days"} info={<ul><li>Top chart: money from enrollments recorded that day, in your timezone. Refunded orders are left out.</li><li>Bottom chart: orders kept and orders refunded that day, on the same dates.</li><li>With no dates picked it shows the last 30 days.</li></ul>}>
            <Chart kind="bars" per={bk.per} labels={bk.labels} series={[
              { name: "Collected", color: "#10b981", values: cDays.map((d) => Number(dm.get(d)?.rev ?? 0)), money: true },
              { name: "Orders", color: "#2f56d6", type: "line", axis: "right", values: cDays.map((d) => Number(dm.get(d)?.orders ?? 0)) },
              { name: "Refunds", color: "#ef4444", type: "line", axis: "right", values: cDays.map((d) => Number(dm.get(d)?.refunds ?? 0)) },
            ]} />
          </Card>
          <Card title="Sales by course" icon={<BookOpen />} sub="Everything in the table below" info={<p>Money collected per course (refunds left out) for the same dates as the table, top 8 courses. The share shows each course&apos;s part of the total, so you can see which courses carry your sales.</p>}>
            {byCourse.length === 0 ? <Empty title="No sales yet" /> : <RankBars money share color="#10b981" data={byCourse.map((r) => ({ key: String(r.label), label: String(r.label), value: Number(r.rev), sub: `· ${n(r.orders)} orders` }))} />}
          </Card>
        </div>
      )}
      <Card title="Enrollment history" sub={span?.label ?? "All time"} pad={false}>
        {rows.length === 0 ? <Empty title={span ? "No enrollments in this period" : "No enrollments yet"} desc="Purchases in your AppX app appear here automatically once the Successful Purchase webhook is connected. You can also record one by hand." /> : (
          <EnrollmentTable start={(page - 1) * PER} slug={slug} canExport={ctx.can("leads.export")}
            rows={rows.map((r) => ({
              id: r.id, lead_id: r.lead_id, name: r.name, email: r.email, course: r.course, batch: r.batch,
              status: r.status, amount: money(r.amount), source: r.source, offer: r.offer, campaign: r.campaign,
              date: fmtDate(r.created_at, tz),
            }))} />
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line/80 px-3 py-2 text-[12px]">
            <span className="text-mute">Page {page} of {pages}</span>
            <div className="flex gap-1.5">{page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}{page < pages && <Link href={qs({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}</div>
          </div>
        )}
      </Card>
    </>
  );
}
