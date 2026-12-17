import Link from "next/link";
import { ArrowLeft, Download, Flame, MessageCircle, Phone, PhoneCall, PhoneForwarded, Search, Sparkles } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { HOT_MIN, VERY_HOT_MIN, heatWord, type SignalKind } from "@/lib/intent";
import { courseScores, hotCount, leadScores, weightsOf } from "@/lib/intent-db";
import { agoText, callStatus, waLink } from "@/lib/calls";
import { callLogsFor, forCourse } from "@/lib/calls-db";
import { ACTIVE_OPTS, CALL_OPTS, SIGNAL_LABEL, SORT_OPTS, STUDENT_OPTS, byCourse, didChips, filterHot, hotParams, topCourse, type HotFilter } from "@/lib/hot-leads";
import { todayIn, zonedToUtc } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table, cx } from "@/components/ui";
import { HeatLegend, ScoreRing, heatTone } from "@/components/score-ring";
import { CallCard } from "./call-card";
import { HOT_MAX, loadHot } from "./data";

export const metadata = { title: "Hot leads" };
const PER = 25;
const HEAT_TEXT: Record<string, string> = { green: "text-green-700", amber: "text-amber-700", gray: "text-mute" };
const CALL_TONE: Record<string, string> = { call_now: "amber", retry: "gray", interested: "green", bought: "blue", closed: "red" };

export default async function HotLeads({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const ws = ctx.ws, tz: string = ws.timezone, now = new Date(), w = weightsOf(ws);
  const f = hotParams(sp), base = `/${slug}/hot-leads`, selId = Number(sp.lead) || 0;
  const dayStart = zonedToUtc(`${todayIn(tz)}T00:00`, tz) ?? new Date(+now - 864e5);
  const [all, hot, today, courses, anySignal, detail] = await Promise.all([
    // Everyone at the hot line or the chosen minimum, whichever is lower, so the KPIs and the list come from one read.
    loadHot(ws.id, tz, w, now, Math.min(f.min, HOT_MIN), f.course),
    hotCount(ws.id, { now, weights: w }),
    one("SELECT COUNT(*) n FROM call_logs WHERE workspace_id=? AND created_at >= ?", [ws.id, dayStart]),
    q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [ws.id]),
    one("SELECT 1 x FROM intent_signals WHERE workspace_id=? LIMIT 1", [ws.id]),
    selId ? loadDetail(ws.id, selId, now, w) : null,
  ]);
  const courseName = new Map(courses.map((c) => [Number(c.id), String(c.name)]));
  const list = filterHot(all, f, now, tz);
  const chips = byCourse(filterHot(all, { ...f, course: null }, now, tz));
  const callNow = filterHot(all, hotParams({ call: "now" }), now, tz).length;
  const veryHot = filterHot(all, hotParams({ min: String(VERY_HOT_MIN), call: "all" }), now, tz).length;
  const pages = Math.max(1, Math.ceil(list.length / PER)), page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const shown = list.slice((page - 1) * PER, page * PER);

  // Links keep the filters (only those changed from the default) and the page.
  const def = hotParams({});
  const keep = (g: HotFilter) => Object.fromEntries(Object.entries(g).filter(([k, v]) => v !== def[k as keyof HotFilter] && v != null).map(([k, v]) => [k, String(v)]));
  const qs = (extra: Record<string, string | number | null> = {}, g: HotFilter = f) => {
    const o: Record<string, string> = { ...keep(g), ...(page > 1 ? { page: String(page) } : {}) };
    for (const [k, v] of Object.entries(extra)) { if (v == null || v === "") delete o[k]; else o[k] = String(v); }
    const s = new URLSearchParams(o).toString();
    return s ? `${base}?${s}` : base;
  };
  const filtered = Object.keys(keep(f)).length > 0;
  const canEdit = ctx.can("leads.edit");

  return (
    <>
      <PageHeader icon={<Flame />} tone="red" title="Hot leads" desc={`Students showing the most interest in a course right now. The score halves every ${w.halfLifeDays} day${w.halfLifeDays === 1 ? "" : "s"}; bought courses never show.`}>
        <HeatLegend />
        {ctx.can("leads.export") && <a href={`${base}/export${qs({ page: null }).slice(base.length)}`} className="btn"><Download className="h-3.5 w-3.5" />Download CSV</a>}
      </PageHeader>

      <div className={cx("mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4", selId > 0 && "max-lg:hidden")}>
        <Stat label="Hot students" value={hot.toLocaleString("en-IN")} sub={`score ≥ ${HOT_MIN}`} icon={<Flame />} tone="red" />
        <Stat label="Call now" value={callNow.toLocaleString("en-IN")} sub="unpaid, not called today" icon={<Phone />} tone="amber" href={qs({ call: "now", page: null }, { ...def, call: "now" })} />
        <Stat label="Very hot" value={veryHot.toLocaleString("en-IN")} sub={`unpaid, score ≥ ${VERY_HOT_MIN}`} icon={<Sparkles />} tone="green" href={qs({ page: null }, { ...def, min: VERY_HOT_MIN, call: "all" })} />
        <Stat label="Calls today" value={Number(today?.n ?? 0).toLocaleString("en-IN")} sub={Number(today?.n ?? 0) ? "results saved today" : "none yet"} icon={<PhoneCall />} tone="blue" href={qs({ call: "today", page: null }, { ...def, call: "today" })} />
      </div>

      <form className={cx(selId > 0 && "max-lg:hidden", "card mb-3 grid grid-cols-2 items-end gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-[minmax(150px,1.4fr)_90px_repeat(4,minmax(110px,1fr))_auto]")} role="search" aria-label="Filter hot leads">
        <label className="col-span-2 block sm:col-span-1"><span className="label">Course</span>
          <select name="course" defaultValue={f.course ?? ""} className="input"><option value="">All courses (each student&apos;s top)</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="block"><span className="label">Min score</span><input name="min" type="number" min={0} max={999} defaultValue={f.min} className="input" /></label>
        <Sel label="Student" name="student" value={f.student} opts={STUDENT_OPTS} />
        <Sel label="Active in" name="active" value={f.active} opts={ACTIVE_OPTS} />
        <Sel label="Call" name="call" value={f.call} opts={CALL_OPTS} />
        <Sel label="Sort" name="sort" value={f.sort} opts={SORT_OPTS} />
        <div className="col-span-2 flex gap-2 sm:col-span-3 lg:col-span-1">
          <button className="btn-primary flex-1 justify-center lg:flex-none"><Search className="h-3.5 w-3.5" />Apply</button>
          {filtered && <Link href={base} className="btn">Clear</Link>}
        </div>
      </form>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card pad={false} className={cx("min-w-0", selId > 0 && "max-lg:hidden")}>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2.5 text-xs">
            <b className="mr-1 text-sm text-ink">{list.length.toLocaleString("en-IN")} student{list.length === 1 ? "" : "s"}</b>
            {chips.length > 0 && <span className="text-mute">By course</span>}
            {chips.slice(0, 12).map((c) => (
              <Link key={c.courseId} href={qs({ course: f.course === c.courseId ? null : c.courseId, page: null })} className={cx("chip max-w-[240px]", f.course === c.courseId ? "tone-blue ring-1 ring-brand" : "tone-gray")} title={courseName.get(c.courseId)}>
                <Flame className="h-3 w-3 shrink-0" /><span className="truncate">{c.n} · {courseName.get(c.courseId) ?? "Course"}</span>
              </Link>
            ))}
            {all.length >= HOT_MAX && <span className="chip tone-amber">Showing the hottest {HOT_MAX.toLocaleString("en-IN")} students</span>}
            {pages > 1 && <span className="ml-auto text-mute">page {page}/{pages}</span>}
          </div>
          {shown.length === 0 ? (
            !anySignal ? <Empty title="No hot students yet" desc="Students show up here when they watch videos, book a demo, submit a test or reach checkout in your app. Connect Appx on the Integrations page to start." />
              : <Empty title={filtered ? "No students match these filters" : "Nobody is hot right now"} desc={filtered ? "Try a lower minimum score, a longer time or All students." : `No student scores ${HOT_MIN} or more at the moment. Scores rise again as students use your app.`}>{filtered && <Link href={base} className="btn btn-sm">Clear filters</Link>}</Empty>
          ) : (
            <Table numbered={false} head={["Student", "Top course", "Score", "What they did", "Call"]}>
              {shown.map((r) => {
                const top = f.course ?? r.topCourseId, wa = waLink(r.phone), paid = r.paidCourseIds.length > 0, sel = r.leadId === selId;
                return (
                  <tr key={r.leadId} data-id={r.leadId} className={sel ? "bg-[var(--primary-soft)]" : undefined}>
                    <td className="min-w-[180px] max-w-[260px]">
                      <Link href={qs({ lead: r.leadId })} scroll={false} className="block truncate font-semibold text-ink hover:text-brand" title={r.name || r.email}>{r.name || r.email || "(no name)"}</Link>
                      <span className="block text-xs text-mute">{paid ? "Paid another course" : "Unpaid"} · {agoText(r.lastAt, now)}</span>
                      {/* On phones the table folds into cards that show the first columns only: score and call status ride along here. */}
                      <span className="mt-1 flex items-center gap-1.5 sm:hidden"><span className={cx("chip tabular-nums", `tone-${heatTone(r.score)}`)}>{r.score} · {heatWord(r.score)}</span><Badge tone={CALL_TONE[r.call]}>{r.callLabel}</Badge><Link href={qs({ lead: r.leadId })} className="text-xs font-semibold text-brand">Detail</Link></span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                        {r.phone ? <><span className="text-copy">{r.phone}</span><a href={`tel:${r.phone}`} className="font-semibold text-brand hover:underline">Call</a>{wa && <a href={wa} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">WhatsApp</a>}</> : <span className="text-mute">No phone</span>}
                      </span>
                    </td>
                    <td className="max-w-[200px]"><span className="line-clamp-2 text-sm text-ink" title={top ? courseName.get(top) : ""}>{top ? courseName.get(top) ?? "Course" : <span className="text-mute">No course</span>}</span>{r.courseIds.length > 1 && !f.course && <span className="block text-xs text-mute">+{r.courseIds.length - 1} more</span>}</td>
                    <td><span className="inline-flex flex-col items-center gap-0.5 max-sm:flex-row max-sm:gap-1.5"><ScoreRing score={r.score} /><span className={cx("whitespace-nowrap text-xs font-semibold", HEAT_TEXT[heatTone(r.score)])}>{heatWord(r.score)}</span></span></td>
                    <td className="max-w-[260px]"><span className="flex flex-wrap justify-end gap-1 lg:justify-start">{didChips(r.counts).map((c) => <span key={c} className="chip tone-gray">{c}</span>)}</span></td>
                    <td className="whitespace-nowrap">
                      <span className="flex flex-wrap items-center justify-end gap-1.5 lg:justify-start">
                        <Badge tone={CALL_TONE[r.call]}>{r.callLabel}</Badge>
                        <Link href={sel ? qs({ lead: null }) : qs({ lead: r.leadId })} scroll={false} className="btn btn-sm">{sel ? "Close" : "Detail"}</Link>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs">
              <span className="text-mute">Page {page} of {pages}</span>
              <span className="flex gap-1.5">
                {page > 1 && <Link href={qs({ page: page - 1 === 1 ? null : page - 1, lead: null })} className="btn btn-sm">Previous</Link>}
                {page < pages && <Link href={qs({ page: page + 1, lead: null })} className="btn btn-sm">Next</Link>}
              </span>
            </div>
          )}
        </Card>

        <aside className={cx("min-w-0 lg:sticky lg:top-[80px]", !selId && "max-lg:hidden")} aria-label="Student detail">
          {selId > 0 && <Link href={qs({ lead: null })} scroll={false} className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-mute hover:text-ink lg:hidden"><ArrowLeft className="h-3.5 w-3.5" />Back to the list</Link>}
          {!detail ? (
            <div className="card"><Empty title={selId ? "Student not found" : "Choose a student"} desc={selId ? "This student may have been removed." : "Press a name (or its Detail button) to see why the student is hot, the messages and calls so far, and to save the result of your call."} /></div>
          ) : (
            <DetailPanel slug={slug} d={detail} course={f.course ?? detail.topCourseId} tz={tz} now={now} courseName={courseName} canEdit={canEdit} />
          )}
        </aside>
      </div>

      <Card title="What the call statuses mean" className="mt-3">
        <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <li><Badge tone="amber">Call now</Badge><p className="mt-1 text-xs text-mute">Hot and not called yet, or called again after a day.</p></li>
          <li><Badge tone="green">Interested</Badge><p className="mt-1 text-xs text-mute">No automatic message for 7 days while you follow up.</p></li>
          <li><Badge tone="gray">No answer, try later</Badge><p className="mt-1 text-xs text-mute">Hidden from the list for a day. After 3 no answers in a row, it stops.</p></li>
          <li><Badge tone="red">Not interested</Badge><p className="mt-1 text-xs text-mute">This course is not offered to them again.</p></li>
          <li><Badge tone="blue">Bought</Badge><p className="mt-1 text-xs text-mute">This course is not offered again. Record the purchase on their profile.</p></li>
        </ul>
      </Card>
    </>
  );
}

function Sel({ label, name, value, opts }: { label: string; name: string; value: string; opts: readonly (readonly [string, string])[] }) {
  return <label className="block"><span className="label">{label}</span><select name={name} defaultValue={value} className="input">{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
}

type Detail = NonNullable<Awaited<ReturnType<typeof loadDetail>>>;

/** One student for the right panel: score, top course, recent signals, purchases and calls. */
async function loadDetail(wsId: number, leadId: number, now: Date, w: ReturnType<typeof weightsOf>) {
  const lead = await one("SELECT id, name, email, phone, status FROM leads WHERE id=? AND workspace_id=?", [leadId, wsId]);
  if (!lead) return null;
  const [scores, perCourse, signals, paid, calls] = await Promise.all([
    leadScores(wsId, [leadId], { now, weights: w }),
    courseScores(wsId, leadId, { now, weights: w }),
    q("SELECT kind, course_id, created_at FROM intent_signals WHERE workspace_id=? AND lead_id=? ORDER BY created_at DESC LIMIT 12", [wsId, leadId]),
    q("SELECT DISTINCT course_id FROM enrollments WHERE workspace_id=? AND lead_id=? AND status='active'", [wsId, leadId]),
    callLogsFor(wsId, [leadId]),
  ]);
  const paidIds = paid.map((p) => Number(p.course_id));
  return { lead, score: scores.get(leadId) ?? 0, topCourseId: topCourse(perCourse, paidIds), signals, paidIds, calls: calls.get(leadId) ?? [] };
}

/** `course` is the course in the filter, else the student's top course: the call is saved about it. */
function DetailPanel({ slug, d, course, tz, now, courseName, canEdit }: { slug: string; d: Detail; course: number | null; tz: string; now: Date; courseName: Map<number, string>; canEdit: boolean }) {
  const { lead } = d, wa = waLink(lead.phone), top = course ? courseName.get(course) : null;
  const counts: Partial<Record<SignalKind, number>> = {};
  for (const s of d.signals) counts[s.kind as SignalKind] = (counts[s.kind as SignalKind] ?? 0) + 1;
  const last = d.signals[0] ? new Date(d.signals[0].created_at) : null;
  const st = callStatus(forCourse(d.calls, course), now, tz);
  const short = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-start gap-3">
        <ScoreRing score={d.score} size={64} label />
        <div className="min-w-0">
          <Link href={`/${slug}/leads/${lead.id}`} className="block truncate text-base font-extrabold text-ink hover:text-brand">{lead.name || lead.email}</Link>
          <div className="text-xs text-mute">{d.paidIds.length ? "Paid another course" : "Unpaid"} · active {agoText(last, now)}</div>
          <div className={cx("mt-0.5 text-sm font-semibold", HEAT_TEXT[heatTone(d.score)])}>{heatWord(d.score)}{top ? ` · ${top}` : ""}</div>
          <Badge tone={CALL_TONE[st.key]}>{st.label}</Badge>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {lead.phone ? <a href={`tel:${lead.phone}`} className="btn-primary justify-center"><Phone className="h-3.5 w-3.5" />Call now</a> : <span className="btn justify-center opacity-60" aria-disabled>No phone</span>}
        {wa ? <a href={wa} target="_blank" rel="noreferrer" className="btn justify-center"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a> : <span className="btn justify-center opacity-60" aria-disabled>No WhatsApp</span>}
      </div>
      <section className="rounded-xl border border-line p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink"><Flame className="h-4 w-4 text-red-600" />Why hot{top ? ` · ${top}` : ""}</h3>
        <p className="mt-0.5 text-xs text-mute">Score now <b className="text-ink">{d.score}</b>{didChips(counts).length ? ` · ${didChips(counts).join(" · ")}` : ""}{d.signals.length >= 12 ? " (latest 12)" : ""}</p>
        {d.signals.length === 0 ? <p className="mt-1 text-xs text-mute">No activity that counts yet.</p> : (
          <ul className="mt-2 space-y-1.5">
            {d.signals.map((s, i) => (
              <li key={i} className="grid grid-cols-[92px_1fr] gap-2 text-xs">
                <span className="text-mute">{short.format(new Date(s.created_at))}</span>
                <span className="min-w-0"><b className="text-ink">{SIGNAL_LABEL[s.kind as SignalKind] ?? s.kind}</b>{s.course_id ? <span className="block truncate text-mute">{courseName.get(Number(s.course_id)) ?? "Course"}</span> : null}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-xl border border-line p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink"><PhoneForwarded className="h-4 w-4 text-green-600" />WhatsApp (Virtual Employee)</h3>
        <p className="mt-1 text-xs text-mute">No message sent yet</p>
        <p className="text-xs text-mute">Never replied</p>
      </section>
      <CallCard slug={slug} leadId={Number(lead.id)} courseId={course} calls={d.calls} tz={tz} canEdit={canEdit} />
    </div>
  );
}
