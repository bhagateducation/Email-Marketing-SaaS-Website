import Link from "next/link";
import { StudentTabs } from "@/components/student-tabs";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Users as UsersIcon } from "lucide-react";
import { Download, Layers, Search, Upload, UserPlus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q, pj } from "@/lib/db";
import { LEAD_STATUSES, leadWhere, SMART_SEGMENTS, type LeadFilter } from "@/lib/domain";
import { fmtDate, zoneOffsetSql } from "@/lib/pure";
import { AreaChart, Donut, RankBars } from "@/components/charts";
import { TrendingUp } from "lucide-react";
import { Badge, Card, Check, Empty, Field, NewBadge, PageHeader, Select, Table } from "@/components/ui";
import { ActionButton, ActionForm, Modal, MoreMenu, Submit, FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { readScope } from "@/lib/scope";
import { bucketsOf, daysOf, listDefault, spanOf, spanParams } from "@/lib/range";
import { deleteSegment, saveLead, saveSegment, bulkLeads } from "@/app/actions/leads";
import { SegmentChips, SegmentOptions } from "@/components/segments";
import { sentence } from "@/lib/fmt";
import { money } from "@/lib/billing";
import { memo } from "@/lib/memo";
import { pickSort, sortLinks, type SortCols } from "@/lib/table-sort";

export const metadata = { title: "Leads" };
const PER = 50;
/** Columns the leads table can sort by (all pages, on the server). */
const SORT: SortCols = { name: ["l.name", "asc"], phone: ["l.phone", "asc"], course: ["c.name", "asc"], source: ["l.source", "asc"], status: ["l.status", "asc"], added: ["l.id", "desc"] };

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
  // Sorting by a column header sorts every page on the server (whitelisted columns only); default newest first.
  const sort = pickSort(SORT, sp.sort, sp.dir);
  // Charts follow the same filters as the table. Period: the one picked, or the last 30 days when showing all time.
  const tz = ctx.ws.timezone, cTo = span?.to ?? new Date(), cFrom = span?.from ?? new Date(+cTo - 30 * 864e5), len = +cTo - +cFrom, pFrom = new Date(+cFrom - len);
  const bk = bucketsOf(cFrom, cTo, tz);
  // The comparison line: one day is compared with the same hours yesterday; longer periods with the period just before.
  const [pA, pB] = bk.hourly ? [new Date(+cFrom - 864e5), new Date(+cTo - 864e5)] : [pFrom, cFrom];
  const win = (a: Date, b: Date) => leadWhere(id, { ...f, created_from: a.toISOString(), created_to: b.toISOString() });
  const perDay = async (w: ReturnType<typeof win>, a: Date, b: Date) => new Map((await q(`SELECT DATE_FORMAT(CONVERT_TZ(l.created_at, '+00:00', ${zoneOffsetSql(tz, "l.created_at", a, b)}), '${bk.fmt}') d, COUNT(*) n FROM leads l WHERE ${w.where} GROUP BY d`, w.params)).map((r) => [String(r.d), Number(r.n)] as const));
  // The table's reads and the charts' reads are independent: all run side by side.
  const [[totalRow, rows, courses, sourceRows], [now, before, bySource, byStatus]] = await Promise.all([Promise.all([
    one(`SELECT COUNT(*) n FROM leads l WHERE ${where}`, p),
    // Each lead's emails (latest status, how many delivered / opened / clicked) and purchases (bought, spent, refunded).
    q(`SELECT l.*, c.name course,
      (SELECT CONCAT_WS('|', m.status, m.opened_at IS NOT NULL, m.clicked_at IS NOT NULL) FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id ORDER BY m.id DESC LIMIT 1) last_mail,
      (SELECT CONCAT_WS('|', SUM(m.status='sent'), SUM(m.opened_at IS NOT NULL), SUM(m.clicked_at IS NOT NULL)) FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id) mail_counts,
      (SELECT CONCAT_WS('|', SUM(e.status='active'), COALESCE(SUM(IF(e.status='active', e.amount, 0)), 0), SUM(e.status='refunded')) FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id) buys
      FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE ${where} ORDER BY ${sort ? `${sort.sql}, l.id DESC` : "l.id DESC"} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]),
    q("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name", [id]),
    q("SELECT DISTINCT source FROM leads WHERE workspace_id=? ORDER BY source", [id]),
  ]), memo(`lc|${id}|${where}|${JSON.stringify(p)}|${+cFrom}|${+cTo}`, 60_000, () => Promise.all([
    perDay(win(cFrom, cTo), cFrom, cTo), perDay(win(pA, pB), pA, pB),
    q(`SELECT l.source label, COUNT(*) n FROM leads l WHERE ${where} GROUP BY l.source ORDER BY n DESC LIMIT 12`, p),
    q(`SELECT l.status label, COUNT(*) n FROM leads l WHERE ${where} GROUP BY l.status ORDER BY n DESC`, p),
  ]))]);
  const total = Number(totalRow!.n), sources = sourceRows.map((r) => r.source as string);
  // The product-type scope comes from the top bar, not this page's filters, so it does not count as one.
  const active = Object.entries(f).filter(([k, v]) => v && k !== "kind") as [string, string][];
  const keepSort: Record<string, string> = sort ? { sort: sort.key, dir: sort.dir } : {};
  const qs = (extra: Record<string, string | number>) => "?" + new URLSearchParams({ ...(seg ? { segment: String(seg.id) } : Object.fromEntries(active)), ...spanParams(span), ...keepSort, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });
  const canEdit = ctx.can("leads.edit");
  // One day: hour by hour, against the same hours the day before. Longer: day by day, against the period before.
  const cDays = bk.keys, pKeys = bk.hourly ? bucketsOf(pA, pB, tz).keys : daysOf(pA, pB, tz);
  const trend = cDays.map((d) => now.get(d) ?? 0), trendPrev = bk.hourly ? cDays.map((d) => before.get(`${pKeys[0]?.slice(0, 10)} ${d.slice(11)}`) ?? 0) : cDays.map((_, i) => before.get(pKeys[i]) ?? 0);

  // Emails sent column: the latest email's state, with delivered / opened counts; links to this student's emails in the log.
  const MAIL: Record<string, [string, "green" | "blue" | "red" | "gray" | "orange" | "teal" | "purple"]> = { queued: ["Waiting", "blue"], sending: ["Sending", "blue"], sent: ["Delivered", "green"], failed: ["Failed", "red"], bounced: ["Bounced", "red"], skipped: ["Not sent", "gray"], paused: ["On hold", "orange"] };
  const mailCell = (l: Record<string, unknown>) => {
    if (!l.last_mail) return <span className="text-mute">No email yet</span>;
    const [st, op, cl] = String(l.last_mail).split("|"), [sent, opened] = String(l.mail_counts ?? "").split("|").map(Number);
    const [label, tone] = st === "sent" && cl === "1" ? ["Clicked", "purple" as const] : st === "sent" && op === "1" ? ["Opened", "teal" as const] : MAIL[st] ?? [sentence(st), "gray" as const];
    return <Link href={`/${slug}/emails?${new URLSearchParams({ tab: "log", q: String(l.email), range: "all" })}`} title="This student's emails" className="inline-flex items-center gap-1.5 hover:opacity-80"><Badge tone={tone}>{label}</Badge><span className="text-xs text-mute">{sent || 0} sent{opened ? ` · ${opened} opened` : ""}</span></Link>;
  };
  // Purchase column: bought (how many, how much), refunded, or not bought yet.
  const buyCell = (l: Record<string, unknown>) => {
    const [n, spent, ref] = String(l.buys ?? "").split("|").map(Number);
    if (n) return <span className="inline-flex items-center gap-1.5"><Badge tone="green">Bought{n > 1 ? ` ×${n}` : ""}</Badge><span className="text-xs font-semibold text-ink">{money(spent)}</span>{ref ? <span className="text-xs text-red-700">{ref} refunded</span> : null}</span>;
    return ref ? <Badge tone="red">Refunded</Badge> : <Badge tone="gray">Not bought</Badge>;
  };

  return (
    <>
      <PageHeader info={HELP.leads} icon={<UsersIcon />} tone="blue" title="Leads & follow-up" desc={`${total.toLocaleString("en-IN")} ${active.length || span ? "matching" : "total"}${span ? ` · ${span.label}` : ""}`}>
        <DateRange href={base} span={span} all keep={seg ? { segment: String(seg.id) } : Object.fromEntries(active)} />
        {ctx.can("leads.export") && <a href={`${base}/export${qs({})}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
        {canEdit && <Link href={`${base}/import`} className="btn"><Upload className="h-3.5 w-3.5" />Import</Link>}
        {canEdit && (
          <Modal label={<><UserPlus className="h-3.5 w-3.5" />Add lead</>} title="Add lead" className="btn-primary" autoOpen={sp.new === "1"}>
            <ActionForm action={saveLead.bind(null, slug)} reset className="grid gap-3 sm:grid-cols-2">
              <Field label="Email" name="email" type="email" required wrap="sm:col-span-2" />
              <Field label="Name" name="name" maxLength={120} />
              <Field label="Phone" name="phone" maxLength={30} />
              <Select label="Course interest" name="course_id" blank="None" options={courses.map((c) => [c.id, c.name] as [number, string])} />
              <Select label="Status" name="status" options={LEAD_STATUSES} />
              <Field label="Tags" name="tags" hint="Comma separated" wrap="sm:col-span-2" />
              <div className="sm:col-span-2"><Check toggle name="consent" label="This person agreed to receive marketing email from us." /></div>
              <div className="sm:col-span-2"><Submit>Add lead</Submit></div>
            </ActionForm>
          </Modal>
        )}
      </PageHeader>
      <StudentTabs slug={slug} current="leads" />
      <SegmentChips href={(k) => `${base}?smart=${k}`} active={seg ? undefined : sp.smart} clear={base} />

      {(total > 0 || trend.some(Boolean)) && (
        <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
          <Card title={bk.hourly ? "New leads by hour" : "New leads per day"} icon={<TrendingUp />} sub={`${span ? span.label : "Last 30 days"}${active.length || seg ? " · same filters as the table" : ""}`} info={<ul><li>Leads added each day (your timezone) that match the filters below.</li><li>The dashed line is the period just before, the same length, so you can see if enquiries are rising or falling.</li><li>With no dates picked it shows the last 30 days.</li></ul>}>
            <AreaChart per={bk.per} labels={bk.labels} series={[{ name: "New leads", color: "#2f56d6", values: trend }, { name: bk.hourly ? "Same hours yesterday" : "Previous period", color: "#94a3b8", values: trendPrev, dashed: true }]} />
          </Card>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <Card title="Where they came from" info={<p>The leads matching your filters and dates, split by source: a landing page&apos;s UTM source, the Appx event that created them, an import or manual entry. Top 12 sources. Filter by one with the Source filter.</p>} sub={`${total.toLocaleString("en-IN")} matching leads`}><Donut sub="leads" data={bySource.map((r) => ({ label: sentence(String(r.label)), value: Number(r.n) }))} /></Card>
            <Card title="Lead status" sub="Matching leads" info={<p>The leads matching your filters and dates by their status (new, contacted, enrolled...). Change a status on the lead page, or tick rows in the table for a bulk change.</p>}><RankBars share color="#2f56d6" data={byStatus.map((r) => ({ key: String(r.label), label: sentence(String(r.label)), value: Number(r.n) }))} /></Card>
          </div>
        </div>
      )}
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line p-2.5">
        <form className="filters min-w-[240px] flex-1" role="search" aria-label="Search and filter leads">
          {Object.entries({ ...spanParams(span), ...keepSort }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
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
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-ink"><Layers className="h-3.5 w-3.5" strokeWidth={2.3} />Segments</span>
          {segments.length === 0 && <span className="text-mute">None saved yet</span>}
          {segments.map((x) => (
            <span key={x.id} className="inline-flex items-center gap-1">
              <Link href={`${base}?segment=${x.id}`} className={`chip ${seg?.id === x.id ? "bg-ink text-white" : "border border-line bg-white text-copy"}`}>{x.name}</Link>
              {seg?.id === x.id && canEdit && <ActionButton action={deleteSegment.bind(null, slug)} fields={{ id: x.id }} confirm="Delete this segment?" className="text-xs text-red-700 underline">Delete</ActionButton>}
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
          <Table start={(page - 1) * PER} bulk={ctx.can("leads.edit") ? { action: bulkLeads.bind(null, slug), noun: "students", withText: "Tag name", options: [...LEAD_STATUSES.map((x) => [`status:${x}`, `Set status: ${sentence(x)}`] as [string, string]), ["tag", "Add a tag"], ["untag", "Remove a tag"], ["delete", "Delete"]] } : undefined} head={["Lead", "Phone", "Course", "Source", "Tags", "Email", "Emails sent", "Purchase", "Status", "Added", ""]}
            sortLinks={sortLinks(["name", "phone", "course", "source", null, null, null, null, "status", "added", null], SORT, sort, (k, d) => base + qs({ sort: k, dir: d }))}>
            {rows.map((l) => (
              <tr key={l.id} data-id={l.id}>
                <td className="max-w-[230px]"><Link href={`${base}/${l.id}`} className="block truncate font-semibold text-ink hover:text-brand" title={l.name}>{l.name || "(no name)"}</Link><span className="block truncate text-xs text-mute">{l.email}</span></td>
                <td className="whitespace-nowrap">{l.phone ?? "—"}</td>
                <td className="max-w-[150px] truncate">{l.course ?? "—"}</td>
                <td className="whitespace-nowrap">{sentence(l.source)}</td>
                <td className="max-w-[150px]">{!String(l.tags ?? "").split(",").filter(Boolean).length ? <span className="text-mute">—</span> : <div className="flex flex-wrap items-center gap-1">{String(l.tags).split(",").filter(Boolean).slice(0, 2).map((t) => <Badge key={t} tone="gray">{t}</Badge>)}{String(l.tags).split(",").filter(Boolean).length > 2 && <MoreMenu label="All tags" icon={<span className="chip bg-gray-100 text-gray-700">+{String(l.tags).split(",").filter(Boolean).length - 2}</span>}><div className="flex max-w-[260px] flex-wrap gap-1 p-2">{String(l.tags).split(",").filter(Boolean).map((t) => <Link key={t} href={`${base}?tag=${encodeURIComponent(t)}`} className="chip bg-gray-100 text-gray-700 hover:bg-indigo-50">{t}</Link>)}</div></MoreMenu>}</div>}</td>
                <td>{l.bounced_at ? <Badge tone="red">bounced</Badge> : l.unsubscribed_at ? <Badge tone="orange">unsubscribed</Badge> : l.consent ? <Badge tone="green">can email</Badge> : <Badge tone="gray">no consent</Badge>}</td>
                <td className="whitespace-nowrap">{mailCell(l)}</td>
                <td className="whitespace-nowrap">{buyCell(l)}</td>
                <td><Badge>{l.status}</Badge></td>
                <td className="whitespace-nowrap">{fmtDate(l.created_at, ctx.ws.timezone)}</td>
                <td className="text-right"><MoreMenu><Link href={`${base}/${l.id}`}>Open profile</Link>{l.phone && <a href={`tel:${l.phone}`}>Call</a>}{l.phone && <a href={`https://wa.me/${String(l.phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp</a>}<a href={`mailto:${l.email}`}>Write an email</a>{l.course_id && <Link href={`${base}?course_id=${l.course_id}`}>Same course leads</Link>}</MoreMenu></td>
              </tr>
            ))}
          </Table>
        )}
        {total > PER && (
          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs">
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
