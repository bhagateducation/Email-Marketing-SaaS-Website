import Link from "@/components/panel-link";
import Form from "next/form";
import { Banknote, BookmarkPlus, Download, Phone, Search, Ticket, UserRound, UsersRound, Wallet } from "lucide-react";
import { CopyButton, Modal } from "@/components/client";
import { RecordForm } from "@/components/record-editor";
import { Badge, Card, Check, Empty, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ACTIONS, actionNames, audienceQuery, audienceRule } from "@/lib/audience";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { fmtDate, kindSql } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { waNumber } from "@/lib/hot-leads";
import { saveAudience } from "./actions";
import { AudiencePeriod } from "./period";

export const metadata = { title: "Audience" };
const PER = 50;
const activities = Object.entries(ACTIONS);
const yesNo: [string, string][] = [["yes", "Yes"], ["no", "No"]];
const minimums = Array.from({ length: 10 }, (_, i) => [i + 1, i === 0 ? "Once" : `${i + 1} times`] as [number, string]);

export default async function Audience({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>>;
}) {
  const { slug } = await params;
  const [ctx, sp, scope] = await Promise.all([wsPage(slug, "leads.view"), searchParams, readScope()]);
  const base = `/${slug}/audience`, id = ctx.ws.id, tz = ctx.ws.timezone;
  const rule = audienceRule(sp, scope, tz);
  if (!rule) return <Card><Empty title="Check the filters" desc="Choose a valid date range and activity."><Link href={base} className="btn">Reset filters</Link></Empty></Card>;
  const now = new Date(), f = rule.filters, query = audienceQuery(id, rule, now);
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  const offset = (page - 1) * PER;
  const [courses, matching] = await Promise.all([
    q(`SELECT id,name FROM courses c WHERE workspace_id=?${scope ? ` AND ${kindSql("c")}=?` : ""} ORDER BY name`, scope ? [id, scope] : [id]),
    q(query.page + " LIMIT ? OFFSET ?", [...query.params, PER, offset]),
  ]);
  // An out-of-range page has no row from which to read the window totals.
  const summary = matching[0] ?? (offset ? (await q(query.stats, query.params))[0] : { total: 0, paid: 0, unclaimed: 0 });
  const details = audienceQuery(id, rule, now, matching.map((r) => r.id));
  const rows = matching.length ? await q(details.list, details.params) : [];
  const total = Number(summary.total), paid = Number(summary.paid ?? 0), pages = Math.ceil(total / PER);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const pageLink = (n: number) => `${base}?${qs}&page=${n}`;
  const json = JSON.stringify(rule, null, 2);
  const filters = <Form key={qs} action={base} aria-label="Filter students by activity" className="grid grid-cols-2 items-end gap-3 lg:grid-cols-4 [&>*]:min-w-0">
    <Select label="Course" name="course" blank="All courses" defaultValue={f.course} options={courses.map((c) => [c.id, c.name] as [number, string])} wrap="max-sm:col-span-2" />
    <Select label="Did what" name="did" blank="Any activity" defaultValue={f.did} options={activities} />
    <Select label="But did not" name="without" blank="No exclusion" defaultValue={f.without} options={activities} />
    <Select label="At least" name="min" defaultValue={f.min} options={minimums} />
    <AudiencePeriod range={f.range} from={f.from} to={f.to} />
    <Select label="Joined in range" name="joined" blank="Either" defaultValue={f.joined} options={yesNo} hint="When the student was added to this workspace." />
    <Select label="Offer claimed" name="claim" blank="Either" defaultValue={f.claim} options={yesNo} hint="Any previous claim for the selected course, including offers open to all courses." />
    <Select label="Answered call" name="answered" blank="Either" defaultValue={f.answered} options={yesNo} hint="A recorded call with a response in this period." />
    <Field label="Student" name="q" placeholder="Name, phone or email" maxLength={120} defaultValue={f.q} wrap="max-sm:col-span-2" />
    <div className="col-span-2 flex min-h-10 items-center">
      <Check toggle name="owners" value="1" label="Include owners of the selected course" defaultChecked={!!f.owners} />
    </div>
    <div className="flex items-center justify-end gap-2 max-sm:col-span-2">
      <Link className="btn max-sm:flex-1" href={base}>Reset</Link>
      <button type="submit" className="btn-primary max-sm:flex-1"><Search className="size-4" aria-hidden />Show</button>
    </div>
  </Form>;

  return <>
    <PageHeader title="Audience" icon={<UsersRound />} desc="Find students by what they did in your app." info={<ul>
      <li>Demo requests, cancelled checkouts, tests and contacts use the last 90 days of retained app signals. Each type counts once per course per UTC day. High test scores count as a separate test type.</li>
      <li>Videos count distinct lessons last viewed in the period. Purchases are active enrollments, including free ones. Signups use the student’s current course interest.</li>
      <li>Choosing a course excludes its owners unless you include them or filter for purchases. Paid means any active enrollment above ₹0.</li>
    </ul>}>
      {ctx.can("leads.export") && <a href={`${base}/export?${qs}`} className="btn"><Download className="size-4" aria-hidden />Download CSV{total > 50000 ? " (first 50,000)" : ""}</a>}
      {ctx.can("leads.edit") && <Modal resetOnClose className="btn-primary" title="Save audience" label={<><BookmarkPlus className="size-4" aria-hidden />Save segment</>}>
        <RecordForm action={saveAudience.bind(null, slug)} submit="Save segment">
          <input type="hidden" name="rule" value={json} />
          <Field label="Segment name" required name="name" maxLength={120} wrap="sm:col-span-2" />
          <p className="text-mute sm:col-span-2">This saves the applied filters. Membership updates when you use this segment in Leads or Campaigns. Sending still requires email consent.</p>
          <details className="sm:col-span-2"><summary className="cursor-pointer font-semibold text-ink">View rule</summary>
            <textarea aria-label="Audience rule" readOnly className="input my-2 font-mono text-xs" value={json} rows={7} />
            <CopyButton label="Copy JSON" text={json} />
          </details>
        </RecordForm>
      </Modal>}
    </PageHeader>
    <div className="space-y-3">
      <Card>{filters}</Card>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Students" value={total} icon={<UsersRound />} />
        <Stat label="Unpaid" value={total-paid} icon={<Wallet />} tone="amber" />
        <Stat label="Paid" value={paid} icon={<Banknote />} tone="green" />
        <Stat label="No offer claimed" value={Number(summary.unclaimed ?? 0)} icon={<Ticket />} tone="violet" />
      </div>
      <Card title="Matching students" sub={rows.length ? `${offset + 1}–${offset + rows.length} of ${total.toLocaleString("en-IN")}` : undefined} pad={false}>
        {!rows.length ? <Empty title={total ? "This page is empty" : "No matching students"} desc="Try a longer period or remove a filter."><Link className="btn btn-sm" href={total ? pageLink(1) : base}>{total ? "First page" : "Reset filters"}</Link></Empty> :
          <Table start={offset} canExport={ctx.can("leads.export")} head={["Student", "Phone", "Latest course", "Activity", "Times", "Last active", "Claim / call", ""]}>
            {rows.map((r) => {
              const detail = `/${slug}/leads/${r.id}`;
              return <tr key={r.id}>
                <td className="max-w-[240px]"><div className="min-w-0 break-words"><Link className="font-semibold text-ink hover:text-brand" href={detail}>{r.name || r.email}</Link>{r.name && <span className="block text-[11.5px] text-mute">{r.email}</span>}</div></td>
                <td>{r.phone ? <span className="inline-flex flex-wrap items-center gap-1.5">
                  <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-brand"><Phone className="size-3" aria-hidden />{r.phone}</a>
                  <a className="text-xs text-emerald-700" href={`https://wa.me/${waNumber(String(r.phone))}`} target="_blank" rel="noreferrer">WhatsApp</a>
                </span> : "—"}</td>
                <td className="max-w-[210px] break-words">{r.course || "—"}</td>
                <td className="max-w-[210px] break-words">{actionNames(r.actions)}</td>
                <td>{r.hits}</td>
                <td>{fmtDate(r.last_seen, tz, true)}</td>
                <td><div className="flex flex-wrap gap-1">{!!r.claimed && <Badge tone="violet">Claimed</Badge>}{!!r.answered && <Badge tone="green">Answered</Badge>}{!r.claimed && !r.answered && "—"}</div></td>
                <td><Link href={detail} aria-label={`Detail for ${r.name || r.email}`} className="btn btn-sm max-sm:size-9 max-sm:p-0"><UserRound className="size-3.5" aria-hidden /><span className="max-sm:hidden">Detail</span></Link></td>
              </tr>;
            })}
          </Table>}
        {pages > 1 && <nav className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs" aria-label="Audience pages">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={pageLink(page-1)} className="btn btn-sm">Previous</Link>}
            {page < pages && <Link href={pageLink(page+1)} className="btn btn-sm">Next</Link>}
          </div>
        </nav>}
      </Card>
    </div>
  </>;
}
