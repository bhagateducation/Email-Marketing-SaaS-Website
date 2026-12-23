import Link from "@/components/panel-link";
import { Suspense } from "react";
import { ChartNoAxesCombined, List, BookOpen, FileText, ClipboardCheck, Link2Off, Layers, Package, RefreshCw } from "@/components/ico";
import { HELP } from "@/components/help";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { memo, memoTime } from "@/lib/memo";
import { money } from "@/lib/billing";
import { courseKind } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { RankBars, Donut } from "@/components/charts";
import { Badge, Card, Empty, PageHeader, Table, Tile } from "@/components/ui";
import { ActionButton, FilterMenu, SwitchToggle } from "@/components/client";
import { RecordEditor } from "@/components/record-editor";
import { CourseForm } from "@/components/course-form";
import { bulkCourses, refreshCourses, setCourseActive } from "@/app/actions/content";
import { DateRange } from "@/components/date-range";
import { spanOf, spanParams } from "@/lib/range";

export const metadata = { title: "Courses" };

export default async function Courses({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "courses.manage");
  const id = ctx.ws.id;
  const span = spanOf(sp, ctx.ws.timezone, null);
  return <>
      <PageHeader info={HELP.courses} icon={<BookOpen />} tone="orange" title="Courses" desc="The courses, test series and digital products you sell, with the leads and students of each.">
        <ActionButton action={refreshCourses.bind(null, slug)} className="btn" title="Take the newest purchase links and prices from the app and webhook events already received"><RefreshCw className="h-3.5 w-3.5" />Refresh from app</ActionButton>
        <DateRange href={`/${slug}/courses`} span={span} keep={{ type: sp.type }} all />
        <RecordEditor title="Add course"><CourseForm slug={slug} /></RecordEditor>
        <FilterMenu bare />
      </PageHeader>
    <Suspense fallback={<Card title="Course catalog"><p role="status" className="text-sm text-mute">Loading courses…</p></Card>}>
      {sp.tab === "insights"
        ? <CourseCatalog slug={slug} sp={sp} ctx={ctx} span={span} />
        : <FastCatalog slug={slug} sp={sp} ctx={ctx} span={span} />}
    </Suspense>
  </>;
}

type CatalogProps = { slug: string; sp: Record<string, string | undefined>; ctx: Awaited<ReturnType<typeof wsPage>>; span: ReturnType<typeof spanOf> };

function courseTotals(id: number, span: ReturnType<typeof spanOf>) {
  const inSpan = (col: string) => span ? ` AND ${col} >= ? AND ${col} < ?` : "";
  const sv = span ? [span.from, span.to] : [];
  return memo(`course-performance|${id}|tiles|${sv.map(memoTime).join("|")}`, 15_000, () => Promise.all([
    q(`SELECT course_id,COUNT(*) leads FROM leads WHERE workspace_id=?${inSpan("created_at")} GROUP BY course_id`, [id, ...sv]),
    q(`SELECT course_id,SUM(status='active') enrolled,SUM(IF(status='active',amount,0)) sales,SUM(status='refunded') refunds
       FROM enrollments WHERE workspace_id=?${inSpan("created_at")} GROUP BY course_id`, [id, ...sv]),
  ]));
}

async function FastCatalog({ slug, sp, ctx, span }: CatalogProps) {
  const id = ctx.ws.id;
  const totals = courseTotals(id, span);
  const [courses, scope] = await Promise.all([
    q("SELECT * FROM courses WHERE workspace_id=? ORDER BY active DESC, name", [id]), readScope(),
  ]);
  const types: [string, string, typeof BookOpen, string][] = [["all", "All products", Layers, "indigo"], ["course", "Courses", BookOpen, "emerald"], ["test", "Test series", ClipboardCheck, "sky"], ["digital", "Digital products", FileText, "amber"], ["other", "Other", Package, "slate"], ["nolink", "Need purchase link", Link2Off, "rose"]];
  const matches = (c: Row, t: string) => t === "all" || (t === "nolink" ? !c.purchase_url && !!c.active : courseKind(String(c.name), c.kind) === t);
  const type = types.some(([k]) => k === sp.type) ? String(sp.type) : scope || "all";
  const [, current, CurrentIcon] = types.find(([k]) => k === type)!;
  const shown = courses.filter(c => matches(c, type));
  const size = 25, requested = Number(sp.page ?? 1);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
  const link = (extra: Record<string, string>) => `/${slug}/courses?${new URLSearchParams({ ...spanParams(span), type, ...extra })}`;
  return <>
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="tablist" aria-label="Product type">
      {types.map(([k, label, Icon, tone]) => {
        const products = courses.filter(c => matches(c, k));
        const props = { href: link({ type: k }), label, icon: Icon, tone, on: type === k, count: products.length };
        return <Suspense key={k} fallback={<Tile {...props} sub={k === "nolink" ? "buyers cannot reach checkout" : "Loading totals…"} />}>
          <CourseTile {...props} products={products} totals={totals} missingLink={k === "nolink"} />
        </Suspense>;
      })}
    </div>
    <nav aria-label="Course views" className="seg-tabs">
      <Link href={link({})} aria-current="page" className="seg-tab"><List className="size-4" aria-hidden />Catalog</Link>
      <Link href={link({ tab: "insights" })} className="seg-tab"><ChartNoAxesCombined className="size-4" aria-hidden />Insights</Link>
    </nav>
    <Card title={current} icon={<CurrentIcon />} sub={`${shown.length} products · ${span ? span.label : "All time"}`} pad={false}>
      {!shown.length ? <Empty title={courses.length ? "Nothing in this group" : "No courses yet"} desc="Choose another product type or add a course." /> :
        <Table bulk={ctx.can("courses.manage") ? { action: bulkCourses.bind(null, slug), noun: "courses", options: [["on", "Switch on"], ["off", "Switch off (stops their emails)"]] } : undefined}
          head={["Course", "Fee", "Leads", "Enrolled", "Sales", "Active", ""]} start={(page - 1) * size}>
          {shown.slice((page - 1) * size, page * size).map(c => <tr key={c.id} data-id={c.id}>
            <td className="max-w-[220px]"><span className="block break-words font-semibold text-ink">{c.name}</span>{!c.active && <Badge tone="gray">inactive</Badge>}
              {c.purchase_url ? <a href={c.purchase_url} target="_blank" rel="noreferrer" className="block break-words text-[11px] text-brand">{c.purchase_url}</a> : <span className="text-[11px] text-amber-700">No purchase link</span>}</td>
            <td className="whitespace-nowrap">{money(c.fee)}</td>
            {/* Each number streams inside its own cell: a placeholder between <tr> and <td> is not valid HTML and made the browser redraw the page. */}
            {(["leads", "enrolled", "sales"] as const).map((k) => <td key={k} className="whitespace-nowrap"><Suspense fallback="…"><CourseNumber id={c.id} totals={totals} of={k} /></Suspense></td>)}
            <td><SwitchToggle action={setCourseActive.bind(null, slug)} fields={{ id: c.id }} on={!!c.active} label={`${c.name}: ${c.active ? "active" : "inactive"}`} confirmOff={`"${c.name}" बंद करें? इस course की कोई automatic email नहीं जाएगी (जो line में हैं वो भी रुक जाएँगी)।`} /></td>
            <td className="text-right"><RecordEditor title="Edit course" record={c.name}><CourseForm slug={slug} c={{ id: c.id, name: c.name, fee: c.fee, purchase_url: c.purchase_url, kind: c.kind, description: c.description, active: !!c.active }} /></RecordEditor></td>
          </tr>)}
        </Table>}
      {pages > 1 && <nav aria-label="Course pages" className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-mute">
        <span>Page {page} of {pages}</span><span className="flex gap-2">
          {page > 1 && <Link className="btn btn-sm" href={link({ page: String(page - 1) })}>Previous</Link>}
          {page < pages && <Link className="btn btn-sm" href={link({ page: String(page + 1) })}>Next</Link>}
        </span>
      </nav>}
    </Card>
  </>;
}

async function CourseNumber({ id, totals, of }: { id: number; totals: Promise<[Row[], Row[]]>; of: "leads" | "enrolled" | "sales" }) {
  const [leads, orders] = await totals, o = orders.find(r => r.course_id === id);
  if (of === "leads") return leads.find(r => r.course_id === id)?.leads ?? 0;
  if (of === "sales") return money(o?.sales ?? 0);
  return <>{o?.enrolled ?? 0}{Number(o?.refunds) > 0 && <span className="ml-1 text-[11px] text-red-700">({o?.refunds} refunded)</span>}</>;
}

async function CourseTile({ products, totals, missingLink, ...props }: {
  products: Row[]; totals: Promise<[Row[], Row[]]>; missingLink: boolean;
  href: string; label: string; icon: typeof BookOpen; tone: string; on: boolean; count: number;
}) {
  const [leads, orders] = await totals;
  const ids = new Set(products.map(c => c.id));
  const l = leads.reduce((sum, r) => sum + (ids.has(r.course_id) ? Number(r.leads) : 0), 0);
  const e = orders.reduce((sum, r) => sum + (ids.has(r.course_id) ? Number(r.enrolled) : 0), 0);
  const s = orders.reduce((sum, r) => sum + (ids.has(r.course_id) ? Number(r.sales) : 0), 0);
  return <Tile {...props} sub={missingLink ? "buyers cannot reach checkout" :
    l.toLocaleString("en-IN") + " leads · " + e.toLocaleString("en-IN") + " enrolled" + (s ? " · " + money(s) : "")} />;
}

async function CourseCatalog({ slug, sp, ctx, span }: CatalogProps) {
  const id = ctx.ws.id;
  // Course edits are visible immediately. Only the aggregate counts are shared
  // between product tabs, never names, purchase links or editable settings.
  const [catalog, totals, scope] = await Promise.all([
    q("SELECT * FROM courses WHERE workspace_id=? ORDER BY active DESC, name", [id]),
    courseTotals(id, span),
    readScope(),
  ]);
  const leads = new Map(totals[0].map(r => [r.course_id,r.leads]));
  const orders = new Map(totals[1].map(r => [r.course_id,r]));
  const courses: Row[] = catalog.map(c => {
    const e = orders.get(c.id);
    return { ...c, leads: leads.get(c.id) ?? 0, enrolled: e?.enrolled ?? 0, sales: e?.sales ?? 0, refunds: e?.refunds ?? 0 };
  });
  const keep = spanParams(span), link = (x: Record<string, string>) => `/${slug}/courses?${new URLSearchParams({ ...keep, ...x })}`;
  // Tiles on top: each product type with its count, students and sales; click one to manage just those.
  const TYPES: [string, string, typeof BookOpen, string][] = [["all", "All products", Layers, "indigo"], ["course", "Courses", BookOpen, "emerald"], ["test", "Test series", ClipboardCheck, "sky"], ["digital", "Digital products", FileText, "amber"], ["other", "Other", Package, "slate"], ["nolink", "Need purchase link", Link2Off, "rose"]];
  const inType = (c: Row, t: string) => t === "all" ? true : t === "nolink" ? !c.purchase_url && !!c.active : courseKind(String(c.name), c.kind) === t;
  const type = TYPES.some(([k]) => k === sp.type) ? String(sp.type) : scope || "all";
  const shown = courses.filter((c) => inType(c, type));
  const [, current, CurrentIcon] = TYPES.find(([k]) => k === type)!;

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="tablist" aria-label="Product type">
        {TYPES.map(([k, label, Icon, tone]) => {
          const list = courses.filter((c) => inType(c, k)), on = type === k;
          const enrolled = list.reduce((a, c) => a + Number(c.enrolled), 0), leads = list.reduce((a, c) => a + Number(c.leads), 0), sales = list.reduce((a, c) => a + Number(c.sales), 0);
          return (
            <Tile key={k} href={link({ type: k })} label={label} icon={Icon} tone={tone} on={on} count={list.length} sub={k === "nolink" ? "buyers cannot reach checkout" : `${leads.toLocaleString("en-IN")} leads · ${enrolled.toLocaleString("en-IN")} enrolled${sales ? ` · ${money(sales)}` : ""}`} />
          );
        })}
      </div>
      <nav aria-label="Course views" className="seg-tabs">
        <Link href={link({ type })} aria-current={sp.tab !== "insights" ? "page" : undefined} className="seg-tab"><List className="size-4" aria-hidden />Catalog</Link>
        <Link href={link({ type, tab: "insights" })} aria-current={sp.tab === "insights" ? "page" : undefined} className="seg-tab"><ChartNoAxesCombined className="size-4" aria-hidden />Insights</Link>
      </nav>
      {sp.tab === "insights" && shown.some((c) => Number(c.leads) || Number(c.enrolled)) && (
        <div className="mb-3 grid gap-2.5 lg:grid-cols-2">
          <Card title="Students by course" icon={<CurrentIcon />} sub={`Enrolled, with how many of the interested leads that is · ${span ? span.label : "All time"}`} info={<ul><li>Enrollments per course that were not refunded, in the period picked at the top (All time, Today, Yesterday…), top 8.</li><li>The percentage beside it is those enrollments ÷ leads that have this course on their record. A low number means interest that is not turning into sales.</li><li>Use the tiles above to show one product type.</li></ul>}>
            <RankBars share color="#0f8a4b" data={[...shown].sort((a, b) => Number(b.enrolled) - Number(a.enrolled)).slice(0, 8).map((c) => ({ key: String(c.id), label: String(c.name), value: Number(c.enrolled), sub: `· of ${Number(c.leads).toLocaleString("en-IN")} leads${Number(c.leads) ? ` (${((Number(c.enrolled) / Number(c.leads)) * 100).toFixed(Number(c.enrolled) / Number(c.leads) < 0.1 ? 1 : 0)}% convert)` : ""}` }))} />
          </Card>
          <Card title="Where the interest is" icon={<CurrentIcon />} sub={`Leads by course · ${span ? span.label : "All time"}`} info={<p>Leads that came in during the period picked at the top, with each course on their record (the course they asked about or came in for), for the products shown. Compare it with Students by course to see which courses get interest but few sales.</p>}>
            <Donut sub="leads" data={[...shown].filter((c) => Number(c.leads) > 0).map((c) => ({ label: String(c.name), value: Number(c.leads) }))} />
          </Card>
        </div>
      )}
      <Card title={current} icon={<CurrentIcon />} sub={`${shown.length} ${shown.length === 1 ? "product" : "products"} · ${span ? span.label : "All time"}`} pad={false}>
          {shown.length === 0 ? <Empty title={courses.length ? "Nothing in this group" : "No courses yet"} desc={courses.length ? "Pick another tile above." : "Add the courses your business offers to track interest and enrollments."} /> : (
            <Table bulk={ctx.can("courses.manage") ? { action: bulkCourses.bind(null, slug), noun: "courses", options: [["on", "Switch on"], ["off", "Switch off (stops their emails)"]] } : undefined} head={["Course", "Fee", "Leads", "Enrolled", "Sales", "Active", ""]}>
              {shown.map((c) => (
                <tr key={c.id} data-id={c.id}>
                  <td className="max-w-[220px]"><span className="block break-words font-semibold text-ink" title={c.name}>{c.name}</span>{!c.active && <Badge tone="gray">inactive</Badge>}{c.purchase_url ? <a href={c.purchase_url} target="_blank" rel="noreferrer" className="block break-words text-[11px] text-brand">{c.purchase_url}</a> : <span className="block text-[11px] text-amber-700">No purchase link</span>}</td>
                  <td className="whitespace-nowrap">{money(c.fee)}</td><td>{c.leads}</td><td>{c.enrolled}{Number(c.refunds) > 0 && <span className="ml-1 text-[11px] text-red-700" title="Refunded in this period">({c.refunds} refunded)</span>}</td><td className="whitespace-nowrap">{money(c.sales)}</td>
                  <td><SwitchToggle action={setCourseActive.bind(null, slug)} fields={{ id: c.id }} on={!!c.active} label={`${c.name}: ${c.active ? "active" : "inactive"}`} confirmOff={`"${c.name}" बंद करें? इस course की कोई automatic email नहीं जाएगी (जो line में हैं वो भी रुक जाएँगी)।`} /></td>
                  <td className="text-right"><RecordEditor title="Edit course" record={c.name}><CourseForm slug={slug} c={{ id: c.id, name: c.name, fee: c.fee, purchase_url: c.purchase_url, kind: c.kind, description: c.description, active: !!c.active }} /></RecordEditor></td>
                </tr>
              ))}
            </Table>
          )}
      </Card>
    </>
  );
}
