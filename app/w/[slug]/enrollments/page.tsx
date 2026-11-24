import Link from "next/link";
import { HELP } from "@/components/help";
import { GraduationCap as GraduationCapIcon } from "lucide-react";
import { BadgeIndianRupee, Plus, Receipt, XCircle } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { recordEnrollment } from "@/app/actions/leads";
import { DateRange } from "@/components/date-range";
import { spanOf, spanParams } from "@/lib/range";
import { readScope } from "@/lib/scope";
import { kindSql } from "@/lib/pure";

export const metadata = { title: "Enrollments" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

export default async function Enrollments({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "enrollments.manage");
  const id = ctx.ws.id;
  const sp = await searchParams, PER = 50, page = Math.max(1, Number(sp.page) || 1);
  const span = spanOf(sp, ctx.ws.timezone); // none = all time
  const scope = await readScope();
  const where = `e.workspace_id=?${scope ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scope}')` : ""}${span ? " AND e.created_at >= ? AND e.created_at < ?" : ""}`, wp = span ? [id, span.from, span.to] : [id];
  // Totals cover the whole period, not just the page on screen.
  const sum = (await q(`SELECT COUNT(*) n, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)), 0) collected, COALESCE(SUM(e.status='refunded'), 0) refunds,
    COALESCE(SUM(IF(e.status='refunded', e.amount, 0)), 0) refunded, COUNT(DISTINCT IF(e.status='refunded', NULL, e.lead_id)) students FROM enrollments e WHERE ${where}`, wp))[0];
  const kept = Number(sum.n) - Number(sum.refunds);
  const pages = Math.max(1, Math.ceil(Number(sum.n) / PER));
  const rows = await q(
    `SELECT e.*, l.name, l.email, c.name course, b.name batch, o.name offer, cp.name campaign FROM enrollments e JOIN leads l ON l.id=e.lead_id JOIN courses c ON c.id=e.course_id
     LEFT JOIN batches b ON b.id=e.batch_id LEFT JOIN offers o ON o.id=e.offer_id LEFT JOIN campaigns cp ON cp.id=e.campaign_id WHERE ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`, [...wp, PER, (page - 1) * PER]);
  const opt = async (sql: string) => (await q(sql, [id])).map((r) => [r.id, r.name] as [number, string]);
  const courses = await opt("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name");
  const batches = await opt("SELECT id, name FROM batches WHERE workspace_id=? ORDER BY start_date DESC");
  const offers = await opt("SELECT id, name FROM offers WHERE workspace_id=? AND status='active' ORDER BY name");
  const total = Number(sum.collected);
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ ...spanParams(span), ...x }).filter(([, v]) => v)).toString();

  return (
    <>
      <PageHeader info={HELP.enrollments} icon={<GraduationCapIcon />} tone="teal" title="Enrollments" desc={`${Number(sum.n).toLocaleString("en-IN")} recorded · ${money(total)} collected${span ? ` · ${span.label}` : ""}`}>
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
      </PageHeader>
      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={<GraduationCapIcon />} tone="teal" label="Enrollments" value={n(sum.n)} sub={`${n(sum.students)} paying students`} />
        <Stat icon={<BadgeIndianRupee />} tone="green" label="Collected" value={money(total)} sub="After refunds" />
        <Stat icon={<Receipt />} tone="blue" label="Average order" value={money(kept ? Math.round(total / kept) : 0)} sub={`${n(kept)} kept orders`} />
        <Stat icon={<XCircle />} tone="red" label="Refunded" value={money(Number(sum.refunded))} sub={`${n(sum.refunds)} ${Number(sum.refunds) === 1 ? "refund" : "refunds"}`} />
      </div>
      <Card pad={false}>
        <div className="border-b border-line/80 p-3"><DateRange href={`/${slug}/enrollments`} span={span} all /></div>
        {rows.length === 0 ? <Empty title={span ? "No enrollments in this period" : "No enrollments yet"} desc="Purchases in your Appx app appear here automatically once the Successful Purchase webhook is connected. You can also record one by hand." /> : (
          <Table start={(page - 1) * PER} head={["Student", "Course", "Amount", "Recorded by", "Offer", "Campaign", "Date"]}>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="max-w-[220px]"><Link href={`/${slug}/leads/${e.lead_id}`} className="block truncate font-semibold text-ink hover:text-brand">{e.name || e.email}</Link><span className="block truncate text-[11px] text-mute">{e.email}</span></td>
                <td className="max-w-[200px]"><span className="block truncate">{e.course}</span>{e.batch && <span className="block truncate text-[11px] text-mute">{e.batch}</span>}</td>
                <td className="whitespace-nowrap tabular-nums font-semibold text-ink"><span className="inline-flex items-center gap-1.5">{e.status === "refunded" ? <s className="font-normal text-mute">{money(e.amount)}</s> : money(e.amount)}{e.status === "refunded" && <Badge tone="red">refunded</Badge>}</span></td>
                <td><Badge tone={e.source === "manual" ? "blue" : "green"}>{e.source === "appx" ? "Appx purchase" : e.source === "checkout" ? "verified checkout" : "manual"}</Badge></td>
                <td className="max-w-[140px] truncate">{e.offer ?? "—"}</td><td className="max-w-[160px] truncate">{e.campaign ?? "—"}</td>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone)}</td>
              </tr>
            ))}
          </Table>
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
