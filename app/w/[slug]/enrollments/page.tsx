import Link from "next/link";
import { HELP } from "@/components/help";
import { GraduationCap as GraduationCapIcon } from "lucide-react";
import { Plus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { recordEnrollment } from "@/app/actions/leads";
import { DateRange } from "@/components/date-range";
import { spanOf } from "@/lib/range";

export const metadata = { title: "Enrollments" };

export default async function Enrollments({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "enrollments.manage");
  const id = ctx.ws.id;
  const span = spanOf(await searchParams, ctx.ws.timezone); // none = all time
  const rows = await q(
    `SELECT e.*, l.name, l.email, c.name course, b.name batch, o.name offer, cp.name campaign FROM enrollments e JOIN leads l ON l.id=e.lead_id JOIN courses c ON c.id=e.course_id
     LEFT JOIN batches b ON b.id=e.batch_id LEFT JOIN offers o ON o.id=e.offer_id LEFT JOIN campaigns cp ON cp.id=e.campaign_id WHERE e.workspace_id=?${span ? " AND e.created_at >= ? AND e.created_at < ?" : ""} ORDER BY e.id DESC LIMIT 300`, span ? [id, span.from, span.to] : [id]);
  const opt = async (sql: string) => (await q(sql, [id])).map((r) => [r.id, r.name] as [number, string]);
  const courses = await opt("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name");
  const batches = await opt("SELECT id, name FROM batches WHERE workspace_id=? ORDER BY start_date DESC");
  const offers = await opt("SELECT id, name FROM offers WHERE workspace_id=? ORDER BY name");
  const total = rows.filter((r) => r.status !== "refunded").reduce((a, r) => a + Number(r.amount), 0);

  return (
    <>
      <PageHeader info={HELP.enrollments} icon={<GraduationCapIcon />} tone="teal" title="Enrollments" desc={`${rows.length} recorded · ${money(total)} collected${span ? ` · ${span.label}` : ""}`}>
        <Modal label={<><Plus className="h-3.5 w-3.5" />Record enrollment</>} title="Record enrollment" className="btn-primary">
          {courses.length === 0 ? <p className="text-[13px]">Add a course first under Courses & batches.</p> : (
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
      <div className="mb-3"><DateRange href={`/${slug}/enrollments`} span={span} all /></div>
      <Card pad={false}>
        {rows.length === 0 ? <Empty title={span ? "No enrollments in this period" : "No enrollments yet"} desc="Purchases in your Appx app appear here automatically once the Successful Purchase webhook is connected. You can also record one by hand." /> : (
          <Table head={["Student", "Course", "Amount", "Recorded by", "Offer", "Campaign", "Date"]}>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="max-w-[220px]"><Link href={`/${slug}/leads/${e.lead_id}`} className="block truncate font-semibold text-ink hover:text-brand">{e.name || e.email}</Link><span className="block truncate text-[11px] text-mute">{e.email}</span></td>
                <td className="max-w-[200px]"><span className="block truncate">{e.course}</span>{e.batch && <span className="block truncate text-[11px] text-mute">{e.batch}</span>}</td>
                <td className="whitespace-nowrap">{money(e.amount)}</td>
                <td>{e.status === "refunded" ? <Badge tone="red">refunded</Badge> : <Badge tone={e.source === "manual" ? "blue" : "green"}>{e.source === "appx" ? "Appx purchase" : e.source === "checkout" ? "verified checkout" : "manual"}</Badge>}</td>
                <td className="max-w-[140px] truncate">{e.offer ?? "—"}</td><td className="max-w-[160px] truncate">{e.campaign ?? "—"}</td>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
