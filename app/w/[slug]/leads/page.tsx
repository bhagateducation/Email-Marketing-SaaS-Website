import { Suspense } from "react";
import Link from "@/components/panel-link";
import { LeadTable } from "@/components/lead-table";
import { StudentTabs } from "@/components/student-tabs";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Users as UsersIcon } from "lucide-react";
import { Download, Layers, Search, Upload } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q, pj } from "@/lib/db";
import { LEAD_STATUSES, leadWhere, type LeadFilter } from "@/lib/domain";
import { fmtDate, zoneOffsetSql } from "@/lib/pure";
import { AreaChart, Donut, RankBars } from "@/components/charts";
import { ChartNoAxesCombined, List, TrendingUp } from "lucide-react";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { LeadForm } from "@/components/lead-form";
import { RecordEditor } from "@/components/record-editor";
import { ActionButton, ActionForm, Modal, Submit, FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { readScope } from "@/lib/scope";
import { bucketsOf, daysOf, listDefault, spanOf, spanParams } from "@/lib/range";
import { deleteSegment, saveSegment, bulkLeads } from "@/app/actions/leads";
import { SegmentChips, SegmentOptions } from "@/components/segments";
import { sentence } from "@/lib/fmt";
import { money } from "@/lib/billing";
import { memo, chartKey } from "@/lib/memo";

export const metadata = { title: "Leads" };
const PER = 50;

export default async function Leads({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const id = ctx.ws.id, base = `/${slug}/leads`;
  const [segments, scope] = await Promise.all([q("SELECT id, name, filter FROM segments WHERE workspace_id=? ORDER BY name", [id]), readScope()]);
  const seg = sp.segment ? segments.find((x) => String(x.id) === sp.segment) : null;
  const f: LeadFilter = seg ? pj<LeadFilter>(seg.filter, {}) : { q: sp.q, status: sp.status, source: sp.source, course_id: sp.course_id, tag: sp.tag, consent: sp.consent, smart: sp.smart, bought: sp.bought, bought_course: sp.bought_course, kind: scope || undefined };
  const span = spanOf(sp, ctx.ws.timezone, listDefault(sp)); // Today / Yesterday / 7 days / 1 month / Custom; none = all time
  const { where, params: p } = leadWhere(id, { ...f, created_from: span?.from.toISOString(), created_to: span?.to.toISOString() });
  const page = Math.max(1, Number(sp.page) || 1);
  const tz = ctx.ws.timezone;
  const [totalRow, rows, courses, sourceRows] = await Promise.all([
    one(`SELECT COUNT(*) n FROM leads l WHERE ${where}`, p),
    // Each lead's emails (latest status, how many delivered / opened / clicked) and purchases (bought, spent, refunded).
    q(`SELECT l.id, l.name, l.email, l.phone, l.course_id, l.status, l.tags, l.source, l.created_at,
      l.bounced_at, l.unsubscribed_at, l.consent, c.name course,
      (SELECT CASE WHEN m.status='sent' AND m.clicked_at IS NOT NULL THEN 'clicked' WHEN m.status='sent' AND m.opened_at IS NOT NULL THEN 'opened' ELSE m.status END FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id ORDER BY m.id DESC LIMIT 1) last_mail,
      (SELECT CONCAT_WS('|', SUM(m.status='sent'), SUM(m.opened_at IS NOT NULL)) FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id) mail_counts,
      (SELECT CONCAT_WS('|', SUM(e.status='active'), COALESCE(SUM(IF(e.status='active', e.amount, 0)), 0), SUM(e.status='refunded')) FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id) buys
      FROM (SELECT l.id FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?) page
      JOIN leads l ON l.id=page.id LEFT JOIN courses c ON c.id=l.course_id AND c.workspace_id=l.workspace_id ORDER BY l.id DESC`, [...p, PER, (page - 1) * PER]),
    q("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name", [id]),
    q("SELECT DISTINCT source FROM leads WHERE workspace_id=? ORDER BY source", [id]),

  ]);
  const total = Number(totalRow!.n), sources = sourceRows.map((r) => r.source as string);
  // The product-type scope comes from the top bar, not this page's filters, so it does not count as one.
  const active = Object.entries(f).filter(([k, v]) => v && k !== "kind") as [string, string][];
  const qs = (extra: Record<string, string | number>) => "?" + new URLSearchParams({ ...(seg ? { segment: String(seg.id) } : Object.fromEntries(active)), ...spanParams(span), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });
  const canEdit = ctx.can("leads.edit");
  const courseOptions = courses.map((c) => [c.id, c.name] as [number, string]);

  return (
    <>
      <PageHeader info={HELP.leads} icon={<UsersIcon />} tone="blue" title="Leads & follow-up" desc={`${total.toLocaleString("en-IN")} ${active.length || span ? "matching" : "total"}${span ? ` · ${span.label}` : ""}`}>
        <DateRange href={base} span={span} all keep={seg ? { segment: String(seg.id) } : Object.fromEntries(active)} />
        {ctx.can("leads.export") && <a href={`${base}/export${qs({})}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
        {canEdit && <Link href={`${base}/import`} className="btn"><Upload className="h-3.5 w-3.5" />Import</Link>}
        {canEdit && (
          <RecordEditor title="Add lead" autoOpen={sp.new === "1"}>
            <LeadForm slug={slug} statuses={LEAD_STATUSES} courses={courseOptions} />
          </RecordEditor>
        )}
      </PageHeader>
      <StudentTabs slug={slug} current="leads" />
      <SegmentChips href={(k) => `${base}?smart=${k}`} active={seg ? undefined : sp.smart} clear={base} />

      <nav aria-label="Lead views" className="mb-3 flex items-center gap-2">
        <Link href={base + qs({})} aria-current={sp.tab !== "insights" ? "page" : undefined} className={sp.tab !== "insights" ? "btn-primary" : "btn"}><List className="size-4" aria-hidden />Directory</Link>
        <Link href={base + qs({ tab: "insights" })} aria-current={sp.tab === "insights" ? "page" : undefined} className={sp.tab === "insights" ? "btn-primary" : "btn"}><ChartNoAxesCombined className="size-4" aria-hidden />Insights</Link>
      </nav>
      {sp.tab === "insights" && <Suspense fallback={<Card title="Lead insights"><p role="status" className="text-sm text-mute">Loading insights…</p></Card>}>
        <LeadInsights id={id} f={f} span={span} tz={tz} where={where} p={p} total={total} active={active} seg={!!seg} />
      </Suspense>}
      <Card title="Lead directory" sub={`${total.toLocaleString("en-IN")} matching leads`} pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line p-2.5">
        <form className="filters min-w-0 flex-1" role="search" aria-label="Search and filter leads">
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={seg ? "" : sp.q} placeholder="Search name, email or phone" className="input pl-8" /></span></label>
          <FilterMenu count={seg ? 1 : [sp.status, sp.course_id, sp.source, sp.consent, sp.tag, sp.smart].filter(Boolean).length} clearHref={base}>
            <label className="block"><span className="label"><LabelIcon text="Status" />Status</span><select name="status" defaultValue={seg ? "" : sp.status ?? ""} aria-label="Status" className="input"><option value="">Any status</option>{LEAD_STATUSES.map((x) => <option key={x} value={x}>{sentence(x)}</option>)}</select></label>
            <label className="block"><span className="label"><LabelIcon text="Course" />Course</span><select name="course_id" defaultValue={seg ? "" : sp.course_id ?? ""} aria-label="Course" className="input"><option value="">Any course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block"><span className="label"><LabelIcon text="Source" />Source</span><select name="source" defaultValue={seg ? "" : sp.source ?? ""} aria-label="Source" className="input"><option value="">Any source</option>{sources.map((x) => <option key={x} value={x}>{sentence(x)}</option>)}</select></label>
            <label className="block"><span className="label"><LabelIcon text="Consent" />Consent</span><select name="consent" defaultValue={seg ? "" : sp.consent ?? ""} aria-label="Consent" className="input"><option value="">Any consent</option><option value="yes">Can email</option><option value="no">Cannot email</option></select></label>
            <label className="block"><span className="label"><LabelIcon text="Student category" />Student category</span><select name="smart" defaultValue={seg ? "" : sp.smart ?? ""} aria-label="Student category" className="input"><option value="">Any category</option><SegmentOptions /></select></label>
            <label className="block"><span className="label"><LabelIcon text="Tag" />Tag</span><input name="tag" defaultValue={seg ? "" : sp.tag} placeholder="Tag" aria-label="Tag" className="input" /></label>
          </FilterMenu>
          <button className="btn sr-only">Search</button>
        </form>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2.5 py-2 text-[12px]">
          <span className="inline-flex items-center gap-1 font-semibold text-ink"><Layers className="h-3.5 w-3.5" strokeWidth={2.3} />Segments</span>
          {segments.length === 0 && <span className="text-mute">None saved yet</span>}
          {segments.map((x) => (
            <span key={x.id} className="inline-flex items-center gap-1">
              <Link href={`${base}?segment=${x.id}`} className={`chip ${seg?.id === x.id ? "bg-ink text-white" : "border border-line bg-white text-copy"}`}>{x.name}</Link>
              {seg?.id === x.id && canEdit && <ActionButton action={deleteSegment.bind(null, slug)} fields={{ id: x.id }} confirm="Delete this segment?" className="text-[11px] text-red-700 underline">Delete</ActionButton>}
            </span>
          ))}
          {canEdit && active.length > 0 && !seg && (
            <Modal label="Save current filter as segment" title="Save segment" className="chip border border-dashed border-brand text-brand">
              <ActionForm action={saveSegment.bind(null, slug)} className="space-y-3">
                <input type="hidden" name="filter" value={JSON.stringify(f)} />
                <Field label="Segment name" name="name" required maxLength={120} />
                <p className="hint">Filters: {active.map(([k, v]) => `${k.replace("_id", "")}=${v}`).join(", ")}</p>
                <Submit>Save segment</Submit>
              </ActionForm>
            </Modal>
          )}
        </div>
        {rows.length === 0 ? (
          <Empty title={active.length || seg ? "No leads match these filters" : "No leads yet"} desc={active.length || seg ? "Try removing a filter." : "Add a lead, import a CSV or publish a landing page to capture enquiries."} />
        ) : (
          <LeadTable slug={slug} canExport={ctx.can("leads.export")} start={(page - 1) * PER}
            statuses={LEAD_STATUSES} courses={canEdit ? courseOptions : []}
            bulk={ctx.can("leads.edit") ? { action: bulkLeads.bind(null, slug), noun: "students", withText: "Tag name", options: [...LEAD_STATUSES.map((x) => [`status:${x}`, `Set status: ${sentence(x)}`] as [string, string]), ["tag", "Add a tag"], ["untag", "Remove a tag"], ["delete", "Delete"]] } : undefined}
            rows={rows.map((l) => {
              const [sent, opened] = String(l.mail_counts ?? "").split("|").map(Number);
              const [purchases, spent, refunds] = String(l.buys ?? "").split("|").map(Number);
              return {
                id: l.id, name: l.name, email: l.email, phone: l.phone, course_id: l.course_id, course: l.course,
                status: l.status, tags: l.tags, source: l.source, date: fmtDate(l.created_at, tz),
                mailStatus: l.bounced_at ? "bounced" : l.unsubscribed_at ? "unsubscribed" : l.consent ? "can email" : "no consent",
                latest: l.last_mail, sent: sent || 0, opened: opened || 0, purchases: purchases || 0,
                spent: purchases ? money(spent) : "", refunds: refunds || 0,
              };
            })} />
        )}
        {total > PER && (
          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12px]">
            <span className="text-mute">Page {page} of {Math.ceil(total / PER)}</span>
            <span className="flex gap-1.5">
              {page > 1 && <Link href={base + qs({ page: page - 1 })} className="btn btn-sm">Previous</Link>}
              {page * PER < total && <Link href={base + qs({ page: page + 1 })} className="btn btn-sm">Next</Link>}
            </span>
          </div>
        )}
      </Card>
    </>
  );
}

async function LeadInsights({ id, f, span, tz, where, p, total, active, seg }: {
  id: number; f: LeadFilter; span: ReturnType<typeof spanOf>; tz: string; where: string; p: unknown[];
  total: number; active: [string, string][]; seg: boolean;
}) {
  // Charts follow the same filters as the table. Period: the one picked, or the last 30 days when showing all time.
  const cTo = span?.to ?? new Date(), cFrom = span?.from ?? new Date(+cTo - 30 * 864e5), len = +cTo - +cFrom, pFrom = new Date(+cFrom - len);
  const bk = bucketsOf(cFrom, cTo, tz);
  // The comparison line: one day is compared with the same hours yesterday; longer periods with the period just before.
  const [pA, pB] = bk.hourly ? [new Date(+cFrom - 864e5), new Date(+cTo - 864e5)] : [pFrom, cFrom];
  const win = (a: Date, b: Date) => leadWhere(id, { ...f, created_from: a.toISOString(), created_to: b.toISOString() });
  const perDay = async (w: ReturnType<typeof win>, a: Date, b: Date) => new Map((await q(`SELECT DATE_FORMAT(CONVERT_TZ(l.created_at, '+00:00', ${zoneOffsetSql(tz, "l.created_at", a, b)}), '${bk.fmt}') d, COUNT(*) n FROM leads l WHERE ${w.where} GROUP BY d`, w.params)).map((r) => [String(r.d), Number(r.n)] as const));
  const [now, before, bySource, byStatus] = await memo(chartKey("lc", id, tz, where, p, cFrom, cTo), 60_000, () => Promise.all([
      perDay(win(cFrom, cTo), cFrom, cTo), perDay(win(pA, pB), pA, pB),
      q(`SELECT l.source label, COUNT(*) n FROM leads l WHERE ${where} GROUP BY l.source ORDER BY n DESC LIMIT 12`, p),
      q(`SELECT l.status label, COUNT(*) n FROM leads l WHERE ${where} GROUP BY l.status ORDER BY n DESC`, p),
    ]));
  // One day: hour by hour, against the same hours the day before. Longer: day by day, against the period before.
  const cDays = bk.keys, pKeys = bk.hourly ? bucketsOf(pA, pB, tz).keys : daysOf(pA, pB, tz);
  const trend = cDays.map((d) => now.get(d) ?? 0), trendPrev = bk.hourly ? cDays.map((d) => before.get(`${pKeys[0]?.slice(0, 10)} ${d.slice(11)}`) ?? 0) : cDays.map((_, i) => before.get(pKeys[i]) ?? 0);


  return <>
      {(total > 0 || trend.some(Boolean)) && (
        <div className="mb-3 grid items-start gap-2.5 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
          <Card title={bk.hourly ? "New leads by hour" : "New leads per day"} icon={<TrendingUp />} sub={`${span ? span.label : "Last 30 days"}${active.length || seg ? " · same filters as the table" : ""}`} info={<ul><li>Leads added each day (your timezone) that match the filters below.</li><li>The dashed line is the period just before, the same length, so you can see if enquiries are rising or falling.</li><li>With no dates picked it shows the last 30 days.</li></ul>}>
            <AreaChart per={bk.per} labels={bk.labels} series={[{ name: "New leads", color: "#2f56d6", values: trend }, { name: bk.hourly ? "Same hours yesterday" : "Previous period", color: "#94a3b8", values: trendPrev, dashed: true }]} />
          </Card>
          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
            <Card title="Where they came from" info={<p>The leads matching your filters and dates, split by source: a landing page&apos;s UTM source, the Appx event that created them, an import or manual entry. Top 12 sources. Filter by one with the Source filter.</p>} sub={`${total.toLocaleString("en-IN")} matching leads`}><Donut sub="leads" data={bySource.map((r) => ({ label: sentence(String(r.label)), value: Number(r.n) }))} /></Card>
            <Card title="Lead status" sub="Matching leads" info={<p>The leads matching your filters and dates by their status (new, contacted, enrolled...). Change a status on the lead page, or tick rows in the table for a bulk change.</p>}><RankBars share color="#2f56d6" data={byStatus.map((r) => ({ key: String(r.label), label: sentence(String(r.label)), value: Number(r.n) }))} /></Card>
          </div>
        </div>
      )}
  </>;
}
