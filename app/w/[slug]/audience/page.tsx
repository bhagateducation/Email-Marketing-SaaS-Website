import Link from "@/components/panel-link";
import { Suspense } from "react";
import Form from "next/form";
import { BookmarkPlus, Download, Search, UsersRound } from "@/components/ico";
import { CopyButton, Modal } from "@/components/client";
import { RecordForm } from "@/components/record-editor";
import { Card, Check, Empty, Field, PageHeader, Select } from "@/components/ui";
import { ACTIONS, audienceRule } from "@/lib/audience";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { kindSql } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { saveAudience } from "./actions";
import { AudiencePeriod } from "./period";
import { AudienceResults } from "./results";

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
  const f = rule.filters;
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  const courses = await q(`SELECT id,name FROM courses c WHERE workspace_id=?${scope ? ` AND ${kindSql("c")}=?` : ""} ORDER BY name`, scope ? [id, scope] : [id]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const json = JSON.stringify(rule, null, 2);
  const filters = <Form key={qs} action={base} aria-label="Filter students by activity" className="grid grid-cols-2 items-end gap-2.5 lg:grid-cols-4 [&>*]:min-w-0">
    <Select label="Course" name="course" blank="All courses" defaultValue={f.course} options={courses.map((c) => [c.id, c.name] as [number, string])} wrap="max-sm:col-span-2" />
    <Select label="Did what" name="did" blank="Any activity" defaultValue={f.did} options={activities} />
    <Select label="But did not" name="without" blank="No exclusion" defaultValue={f.without} options={activities} />
    <Select label="At least" name="min" defaultValue={f.min} options={minimums} />
    <AudiencePeriod range={f.range} from={f.from} to={f.to} />
    <details className="col-span-full rounded-lg border border-line bg-page px-3 py-2" open={!!(f.joined || f.claim || f.answered || f.q || f.owners)}>
      <summary className="cursor-pointer text-[12px] font-semibold text-copy">Additional filters</summary>
      <div className="mt-2 grid grid-cols-2 items-end gap-2.5 lg:grid-cols-4 [&>*]:min-w-0">
    <Select label="Joined in range" name="joined" blank="Either" defaultValue={f.joined} options={yesNo} hint="When the student was added to this workspace." />
    <Select label="Offer claimed" name="claim" blank="Either" defaultValue={f.claim} options={yesNo} hint="Any previous claim for the selected course, including offers open to all courses." />
    <Select label="Answered call" name="answered" blank="Either" defaultValue={f.answered} options={yesNo} hint="A recorded call with a response in this period." />
    <Field label="Student" name="q" placeholder="Name, phone or email" maxLength={120} defaultValue={f.q} wrap="max-sm:col-span-2" />
    <div className="col-span-2 flex min-h-10 items-center">
      <Check toggle name="owners" value="1" label="Include owners of the selected course" defaultChecked={!!f.owners} />
    </div>
      </div>
    </details>
    <div className="col-span-full flex items-center justify-end gap-2">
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
      {ctx.can("leads.export") && <a href={`${base}/export?${qs}`} className="btn" title="Downloads up to 50,000 students"><Download className="size-4" aria-hidden />Download CSV</a>}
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
      <Card title="Activity filters" sub="Choose activity and time period to find students.">{filters}</Card>
      <Suspense key={`${qs}|${page}`} fallback={<Card title="Matching students"><p role="status" className="text-sm text-mute">Finding matching students…</p></Card>}>
        <AudienceResults id={id} slug={slug} rule={rule} page={page} qs={qs} tz={tz} canExport={ctx.can("leads.export")} />
      </Suspense>
    </div>
  </>;
}
