import { BookOpen, FileText, ClipboardCheck, Link2Off, Layers, Package, Plus, RefreshCw } from "lucide-react";
import { HELP } from "@/components/help";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { money } from "@/lib/billing";
import { courseKind, KINDS } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { RankBars, Donut } from "@/components/charts";
import { Area, Badge, Card, Check, Empty, Field, PageHeader, Select, Table, Tile } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit, FilterMenu, SwitchToggle } from "@/components/client";
import { refreshCourses, saveCourse, setCourseActive } from "@/app/actions/content";
import { DateRange } from "@/components/date-range";
import { spanOf, spanParams } from "@/lib/range";

export const metadata = { title: "Courses" };

export default async function Courses({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "courses.manage");
  const id = ctx.ws.id;
  // Leads, purchases and sales of each course in the picked period (all time when none). Refunded enrolments are not students any more, so only active ones count.
  const span = spanOf(sp, ctx.ws.timezone, null);
  const inSpan = (col: string) => (span ? ` AND ${col} >= ? AND ${col} < ?` : ""), sv = span ? [span.from, span.to] : [];
  const courses = await q(`SELECT c.*, (SELECT COUNT(*) FROM leads l WHERE l.workspace_id=c.workspace_id AND l.course_id=c.id${inSpan("l.created_at")}) leads,
    (SELECT COUNT(*) FROM enrollments e WHERE e.workspace_id=c.workspace_id AND e.course_id=c.id AND e.status='active'${inSpan("e.created_at")}) enrolled,
    (SELECT COALESCE(SUM(e.amount),0) FROM enrollments e WHERE e.workspace_id=c.workspace_id AND e.course_id=c.id AND e.status='active'${inSpan("e.created_at")}) sales,
    (SELECT COUNT(*) FROM enrollments e WHERE e.workspace_id=c.workspace_id AND e.course_id=c.id AND e.status='refunded'${inSpan("e.created_at")}) refunds
    FROM courses c WHERE c.workspace_id=? ORDER BY c.active DESC, c.name`, [...sv, ...sv, ...sv, ...sv, id]);
  const keep = spanParams(span), link = (x: Record<string, string>) => `/${slug}/courses?${new URLSearchParams({ ...keep, ...x })}`;
  // Tiles on top: each product type with its count, students and sales; click one to manage just those.
  const TYPES: [string, string, typeof BookOpen, string][] = [["all", "All products", Layers, "indigo"], ["course", "Courses", BookOpen, "emerald"], ["test", "Test series", ClipboardCheck, "sky"], ["digital", "Digital products", FileText, "amber"], ["other", "Other", Package, "slate"], ["nolink", "Need purchase link", Link2Off, "rose"]];
  const inType = (c: Row, t: string) => t === "all" ? true : t === "nolink" ? !c.purchase_url && !!c.active : courseKind(String(c.name), c.kind) === t;
  const scope = await readScope();
  const type = TYPES.some(([k]) => k === sp.type) ? String(sp.type) : scope || "all";
  const shown = courses.filter((c) => inType(c, type));
  const [, current, CurrentIcon] = TYPES.find(([k]) => k === type)!;

  const CourseForm = ({ c }: { c?: Row }) => (
    <ActionForm action={saveCourse.bind(null, slug)} reset={!c} className="space-y-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Course name" name="name" required defaultValue={c?.name} maxLength={160} />
      <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={c?.fee ?? 0} hint="Shown on landing pages and used for offer pricing." />
      <Field label="Purchase link in your app" name="purchase_url" type="url" defaultValue={c?.purchase_url ?? ""} placeholder="https://" hint="Where students buy this course (your Appx course link). Used by landing pages and the {{purchase_link}} email field." />
      <Select label="Product type" name="kind" defaultValue={c?.kind ?? ""} blank="Automatic (from the name)" options={KINDS} hint="Decides which tile and which automations this belongs to." />
      <Field label="Category" name="category" defaultValue={String(c?.description ?? "").match(/^Category:\s*(.+)$/m)?.[1] ?? ""} maxLength={80} placeholder="For example Science, Commerce, Foundation" hint="Groups this course in Analytics. Leave empty to group it automatically from its name." />
      <Area label="Description" name="description" defaultValue={String(c?.description ?? "").replace(/^Category:.*\n?/m, "")} rows={3} />
      {c && <Check toggle name="active" defaultChecked={!!c.active} label="Active (shown in forms and filters, gets automatic emails)" />}
      <Submit>{c ? "Save course" : "Add course"}</Submit>
    </ActionForm>
  );
  return (
    <>
      <PageHeader info={HELP.courses} icon={<BookOpen />} tone="orange" title="Courses" desc="The courses, test series and digital products you sell, with the leads and students of each.">
        <ActionButton action={refreshCourses.bind(null, slug)} className="btn" title="Take the newest purchase links and prices from the app and webhook events already received"><RefreshCw className="h-3.5 w-3.5" />Refresh from app</ActionButton>
        <DateRange href={`/${slug}/courses`} span={span} keep={{ type: sp.type }} all />
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add course</>} title="Add course" className="btn-primary"><CourseForm /></Modal>
              <FilterMenu bare />
      </PageHeader>
      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" role="tablist" aria-label="Product type">
        {TYPES.map(([k, label, Icon, tone]) => {
          const list = courses.filter((c) => inType(c, k)), on = type === k;
          const enrolled = list.reduce((a, c) => a + Number(c.enrolled), 0), leads = list.reduce((a, c) => a + Number(c.leads), 0), sales = list.reduce((a, c) => a + Number(c.sales), 0);
          return (
            <Tile key={k} href={k === "all" ? link({}) : link({ type: k })} label={label} icon={Icon} tone={tone} on={on} count={list.length} sub={k === "nolink" ? "buyers cannot reach checkout" : `${leads.toLocaleString("en-IN")} leads · ${enrolled.toLocaleString("en-IN")} enrolled${sales ? ` · ${money(sales)}` : ""}`} />
          );
        })}
      </div>
      {shown.some((c) => Number(c.leads) || Number(c.enrolled)) && (
        <div className="mb-3 grid gap-3 lg:grid-cols-2">
          <Card title="Students by course" icon={<CurrentIcon />} sub={`Enrolled, with how many of the interested leads that is · ${span ? span.label : "All time"}`} info={<ul><li>Enrollments per course that were not refunded, in the period picked at the top (All time, Today, Yesterday…), top 8.</li><li>The percentage beside it is those enrollments ÷ leads that have this course on their record. A low number means interest that is not turning into sales.</li><li>Use the tiles above to show one product type.</li></ul>}>
            <RankBars share color="#10b981" data={[...shown].sort((a, b) => Number(b.enrolled) - Number(a.enrolled)).slice(0, 8).map((c) => ({ key: String(c.id), label: String(c.name), value: Number(c.enrolled), sub: `· of ${Number(c.leads).toLocaleString("en-IN")} leads${Number(c.leads) ? ` (${((Number(c.enrolled) / Number(c.leads)) * 100).toFixed(Number(c.enrolled) / Number(c.leads) < 0.1 ? 1 : 0)}% convert)` : ""}` }))} />
          </Card>
          <Card title="Where the interest is" icon={<CurrentIcon />} sub={`Leads by course · ${span ? span.label : "All time"}`} info={<p>Leads that came in during the period picked at the top, with each course on their record (the course they asked about or came in for), for the products shown. Compare it with Students by course to see which courses get interest but few sales.</p>}>
            <Donut sub="leads" data={[...shown].filter((c) => Number(c.leads) > 0).map((c) => ({ label: String(c.name), value: Number(c.leads) }))} />
          </Card>
        </div>
      )}
      <Card title={current} icon={<CurrentIcon />} sub={`${shown.length} ${shown.length === 1 ? "product" : "products"} · ${span ? span.label : "All time"}`} pad={false}>
          {shown.length === 0 ? <Empty title={courses.length ? "Nothing in this group" : "No courses yet"} desc={courses.length ? "Pick another tile above." : "Add the courses your business offers to track interest and enrollments."} /> : (
            <Table head={["Course", "Fee", "Leads", "Enrolled", "Sales", "Active", ""]}>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td className="max-w-[220px]"><span className="block truncate font-semibold text-ink" title={c.name}>{c.name}</span>{!c.active && <Badge tone="gray">inactive</Badge>}{c.purchase_url ? <a href={c.purchase_url} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-brand">{c.purchase_url}</a> : <span className="block text-[11px] text-amber-700">No purchase link</span>}</td>
                  <td className="whitespace-nowrap">{money(c.fee)}</td><td>{c.leads}</td><td>{c.enrolled}{Number(c.refunds) > 0 && <span className="ml-1 text-[11px] text-red-700" title="Refunded in this period">({c.refunds} refunded)</span>}</td><td className="whitespace-nowrap">{money(c.sales)}</td>
                  <td><SwitchToggle action={setCourseActive.bind(null, slug)} fields={{ id: c.id }} on={!!c.active} label={`${c.name}: ${c.active ? "active" : "inactive"}`} confirmOff={`"${c.name}" बंद करें? इस course की कोई automatic email नहीं जाएगी (जो line में हैं वो भी रुक जाएँगी)।`} /></td>
                  <td className="text-right"><Modal label="Edit" title="Edit course"><CourseForm c={c} /></Modal></td>
                </tr>
              ))}
            </Table>
          )}
      </Card>
    </>
  );
}
