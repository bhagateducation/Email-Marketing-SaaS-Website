import { Plus } from "lucide-react";
import { HELP } from "@/components/help";
import { BookOpen as BookOpenIcon } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate, toLocalInput } from "@/lib/pure";
import { Area, Badge, Card, Check, Empty, Field, PageHeader, Select, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { saveBatch, saveCourse } from "@/app/actions/content";

export const metadata = { title: "Courses & Batches" };

export default async function Courses({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "courses.manage");
  const id = ctx.ws.id, tz = ctx.ws.timezone;
  const courses = await q("SELECT c.*, (SELECT COUNT(*) FROM leads l WHERE l.course_id=c.id) leads, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=c.id) enrolled FROM courses c WHERE c.workspace_id=? ORDER BY c.active DESC, c.name", [id]);
  const batches = await q("SELECT b.*, c.name course, (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id=b.id) enrolled FROM batches b JOIN courses c ON c.id=b.course_id WHERE b.workspace_id=? ORDER BY b.start_date IS NULL, b.start_date", [id]);
  const courseOpts = courses.filter((c) => c.active).map((c) => [c.id, c.name] as [number, string]);

  const CourseForm = ({ c }: { c?: Row }) => (
    <ActionForm action={saveCourse.bind(null, slug)} reset={!c} className="space-y-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Course name" name="name" required defaultValue={c?.name} maxLength={160} />
      <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={c?.fee ?? 0} hint="Shown on landing pages and used for offer pricing." />
      <Field label="Purchase link in your app" name="purchase_url" type="url" defaultValue={c?.purchase_url ?? ""} placeholder="https://" hint="Where students buy this course (your Appx course link). Used by landing pages and the {{purchase_link}} email field." />
      <Field label="Category" name="category" defaultValue={String(c?.description ?? "").match(/^Category:\s*(.+)$/m)?.[1] ?? ""} maxLength={80} placeholder="For example Army, Navy, Police" hint="Groups this course in Analytics. Leave empty to group it automatically from its name." />
      <Area label="Description" name="description" defaultValue={String(c?.description ?? "").replace(/^Category:.*\n?/m, "")} rows={3} />
      {c && <Check toggle name="active" defaultChecked={!!c.active} label="Active (shown in forms and filters)" />}
      <Submit>{c ? "Save course" : "Add course"}</Submit>
    </ActionForm>
  );
  const BatchForm = ({ b }: { b?: Row }) => (
    <ActionForm action={saveBatch.bind(null, slug)} reset={!b} className="grid gap-3 sm:grid-cols-2">
      {b && <input type="hidden" name="id" value={b.id} />}
      <Field label="Batch name" name="name" required defaultValue={b?.name} wrap="sm:col-span-2" maxLength={160} />
      <Select label="Course" name="course_id" required defaultValue={b?.course_id} options={courseOpts} />
      <Select label="Mode" name="mode" defaultValue={b?.mode ?? "online"} options={["online", "offline", "hybrid"]} />
      <Field label={`Starts (${tz})`} name="start_date" type="datetime-local" defaultValue={toLocalInput(b?.start_date, tz)} wrap="sm:col-span-2" hint="Batch launch automations use this date." />
      <Field label="Seats" name="seats" type="number" min={1} defaultValue={b?.seats ?? ""} />
      <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={b?.fee ?? ""} />
      <div className="sm:col-span-2"><Submit>{b ? "Save batch" : "Add batch"}</Submit></div>
    </ActionForm>
  );

  return (
    <>
      <PageHeader info={HELP.courses} icon={<BookOpenIcon />} tone="orange" title="Courses & Batches" desc="Courses are what leads are interested in. Batches are dated intakes of a course.">
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add batch</>} title="Add batch" className="btn">{courseOpts.length ? <BatchForm /> : <p className="text-[13px]">Add a course first.</p>}</Modal>
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add course</>} title="Add course" className="btn-primary"><CourseForm /></Modal>
      </PageHeader>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Card title="Courses" pad={false}>
          {courses.length === 0 ? <Empty title="No courses yet" desc="Add the courses your institute offers to track interest and enrollments." /> : (
            <Table head={["Course", "Fee", "Leads", "Enrolled", ""]}>
              {courses.map((c) => (
                <tr key={c.id}>
                  <td className="max-w-[220px]"><span className="block truncate font-semibold text-ink" title={c.name}>{c.name}</span>{!c.active && <Badge tone="gray">inactive</Badge>}{c.purchase_url ? <a href={c.purchase_url} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-brand">{c.purchase_url}</a> : <span className="block text-[11px] text-amber-700">No purchase link</span>}</td>
                  <td className="whitespace-nowrap">{money(c.fee)}</td><td>{c.leads}</td><td>{c.enrolled}</td>
                  <td className="text-right"><Modal label="Edit" title="Edit course"><CourseForm c={c} /></Modal></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Batches" pad={false}>
          {batches.length === 0 ? <Empty title="No batches yet" desc="Create a batch with a start date to run launch announcements and reminders." /> : (
            <Table head={["Batch", "Starts", "Seats", "Mode", ""]}>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className="max-w-[220px]"><span className="block truncate font-semibold text-ink" title={b.name}>{b.name}</span><span className="block truncate text-[11px] text-mute">{b.course}</span></td>
                  <td className="whitespace-nowrap">{fmtDate(b.start_date, tz, true)}</td>
                  <td className="whitespace-nowrap">{b.enrolled}{b.seats ? ` / ${b.seats}` : ""}</td><td>{b.mode}</td>
                  <td className="text-right"><Modal label="Edit" title="Edit batch"><BatchForm b={b} /></Modal></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
