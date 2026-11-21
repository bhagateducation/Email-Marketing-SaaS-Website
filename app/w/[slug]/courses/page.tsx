import Link from "next/link";
import { BookOpen, FileText, ClipboardCheck, Link2Off, Layers, Package, Plus } from "lucide-react";
import { HELP } from "@/components/help";
import { BookOpen as BookOpenIcon } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { money } from "@/lib/billing";
import { courseKind, fmtDate, KINDS, toLocalInput } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { Area, Badge, Card, Check, Empty, Field, PageHeader, Select, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { saveBatch, saveCourse } from "@/app/actions/content";

export const metadata = { title: "Courses & batches" };

export default async function Courses({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ type?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "courses.manage");
  const id = ctx.ws.id, tz = ctx.ws.timezone;
  const courses = await q("SELECT c.*, (SELECT COUNT(*) FROM leads l WHERE l.course_id=c.id) leads, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=c.id) enrolled FROM courses c WHERE c.workspace_id=? ORDER BY c.active DESC, c.name", [id]);
  const batches = await q("SELECT b.*, c.name course, (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id=b.id) enrolled FROM batches b JOIN courses c ON c.id=b.course_id WHERE b.workspace_id=? ORDER BY b.start_date IS NULL, b.start_date", [id]);
  // Tiles on top: each product type with its count, students and sales; click one to manage just those.
  const TYPES: [string, string, typeof BookOpen, string][] = [["all", "All products", Layers, "indigo"], ["course", "Courses & batches", BookOpen, "emerald"], ["test", "Test series", ClipboardCheck, "violet"], ["digital", "Digital products", FileText, "amber"], ["other", "Other", Package, "sky"], ["nolink", "Need purchase link", Link2Off, "rose"]];
  const inType = (c: Row, t: string) => t === "all" ? true : t === "nolink" ? !c.purchase_url && !!c.active : courseKind(String(c.name), c.kind) === t;
  const scope = await readScope();
  const type = TYPES.some(([k]) => k === sp.type) ? String(sp.type) : scope || "all";
  const shown = courses.filter((c) => inType(c, type));
  const shownIds = new Set(shown.map((c) => c.id));
  const shownBatches = batches.filter((b) => shownIds.has(b.course_id));
  const courseOpts = courses.filter((c) => c.active).map((c) => [c.id, c.name] as [number, string]);

  const CourseForm = ({ c }: { c?: Row }) => (
    <ActionForm action={saveCourse.bind(null, slug)} reset={!c} className="space-y-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Course name" name="name" required defaultValue={c?.name} maxLength={160} />
      <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={c?.fee ?? 0} hint="Shown on landing pages and used for offer pricing." />
      <Field label="Purchase link in your app" name="purchase_url" type="url" defaultValue={c?.purchase_url ?? ""} placeholder="https://" hint="Where students buy this course (your Appx course link). Used by landing pages and the {{purchase_link}} email field." />
      <Select label="Product type" name="kind" defaultValue={c?.kind ?? ""} blank="Automatic (from the name)" options={KINDS} hint="Decides which tile and which automations this belongs to." />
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
      <PageHeader info={HELP.courses} icon={<BookOpenIcon />} tone="orange" title="Courses & batches" desc="Courses are what leads are interested in. Batches are dated intakes of a course.">
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add batch</>} title="Add batch" className="btn">{courseOpts.length ? <BatchForm /> : <p className="text-[13px]">Add a course first.</p>}</Modal>
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add course</>} title="Add course" className="btn-primary"><CourseForm /></Modal>
      </PageHeader>
      <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-6" role="tablist" aria-label="Product type">
        {TYPES.map(([k, label, Icon, tone]) => {
          const list = courses.filter((c) => inType(c, k)), on = type === k;
          const enrolled = list.reduce((a, c) => a + Number(c.enrolled), 0), leads = list.reduce((a, c) => a + Number(c.leads), 0);
          return (
            <Link key={k} href={k === "all" ? `/${slug}/courses` : `/${slug}/courses?type=${k}`} role="tab" aria-selected={on}
              className={`block rounded-2xl border bg-white p-3 transition hover:shadow-md ${on ? "border-brand ring-2 ring-brand/25" : "border-line"}`}>
              <span className={`flex items-center gap-2 text-[12.5px] font-semibold text-ink`}><span className={`flex h-7 w-7 items-center justify-center rounded-lg ${{ sky: "bg-sky-50 text-sky-600", indigo: "bg-indigo-50 text-indigo-600", emerald: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600", violet: "bg-violet-50 text-violet-600", rose: "bg-rose-50 text-rose-600" }[tone]}`}><Icon className="h-4 w-4" /></span>{label}</span>
              <span className="mt-2 block text-[22px] font-bold leading-none text-ink">{list.length}</span>
              <span className="mt-1 block text-[11.5px] text-mute">{k === "nolink" ? "buyers cannot reach checkout" : `${leads.toLocaleString("en-IN")} leads · ${enrolled.toLocaleString("en-IN")} enrolled`}</span>
            </Link>
          );
        })}
      </div>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Card title={TYPES.find(([k]) => k === type)![1]} pad={false}>
          {shown.length === 0 ? <Empty title={courses.length ? "Nothing in this group" : "No courses yet"} desc={courses.length ? "Pick another tile above." : "Add the courses your institute offers to track interest and enrollments."} /> : (
            <Table head={["Course", "Fee", "Leads", "Enrolled", ""]}>
              {shown.map((c) => (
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
          {shownBatches.length === 0 ? <Empty title="No batches yet" desc="Create a batch with a start date to run launch announcements and reminders." /> : (
            <Table head={["Batch", "Starts", "Seats", "Mode", ""]}>
              {shownBatches.map((b) => (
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
