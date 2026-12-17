import Link from "next/link";
import { Download, Flame, MessageCircle, Phone, PhoneCall, PhoneIncoming, Search, ThumbsUp, Undo2, X } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q, type Row } from "@/lib/db";
import { HOT_BASE, JOINED_BASE, JOINED_SCORE, SCORE_SQL } from "@/lib/domain";
import { fmtDate, leadKindSql, randomToken } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { fast } from "@/lib/fast";
import { spanOf } from "@/lib/range";
import { interest as interestIn, readScoring } from "@/lib/intent";
import { OUTCOMES, type Outcome } from "@/lib/calls";
import { CALL_DUE_SQL } from "@/lib/call-log";
import { ACTIVE, actionText, activityOf, didText, SCORED_FROM, hotWhere, minScore, waNumber, type HotFilter } from "@/lib/hot-leads";
import { removeCall, saveCall } from "@/app/actions/leads";
import { Badge, Card, Empty, Field, PageHeader, ScoreBadge, Select, Stat } from "@/components/ui";
import { ActionButton, ActionForm, FilterMenu, LinkSpinner, Submit } from "@/components/client";

export const metadata = { title: "Hot leads" };
const PER = 25;
const num = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const VIEWS: [string, string, typeof Flame][] = [["", "Call now", PhoneCall], ["all", "All hot", Flame], ["called", "Called today", PhoneIncoming]];

export default async function HotLeads({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params, sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/hot-leads`, canEdit = ctx.can("leads.edit");
  const f: HotFilter = { view: sp.view, min: sp.min, course: sp.course, paid: sp.paid, active: sp.active, sort: sp.sort, q: sp.q };
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1), picked = Math.floor(Number(sp.student)) || 0, min = minScore(f);
  const link = (x: Record<string, string>) => { const s = new URLSearchParams(Object.entries({ ...f, page: page > 1 ? String(page) : "", ...x }).filter((e): e is [string, string] => !!e[1])).toString(); return s ? `${base}?${s}` : base; };

  const scope = (await readScope()) || "", today = spanOf({ range: "today" }, tz)!.from;
  const { from, where, params: p, order } = hotWhere(id, f, scope, today), scopeSql = scope ? ` AND ${leadKindSql(scope as never)}` : "";
  const filtered = !!(f.q || f.course || f.paid || f.active || f.min);
  const useTileCount = !filtered && f.view !== "called";
  // The numbers go through every scored student, so they open from the last count and correct themselves; calls are always read fresh.
  const key = (part: string) => `hot|${id}|${part}|${scope}|${+today}`, list = JSON.stringify([f, page]);
  const [k, calls, total, rows, courses] = await Promise.all([
    fast(key("tiles"), id, () => one(`SELECT COUNT(*) hot, COALESCE(SUM(${CALL_DUE_SQL}),0) due FROM ${SCORED_FROM} WHERE l.workspace_id=? AND ${JOINED_BASE} >= ${HOT_BASE} AND ${JOINED_SCORE} >= 50${scopeSql}`, [id])),
    one("SELECT COUNT(*) today, COALESCE(SUM(outcome <> 'no_answer'),0) answered, COALESCE(SUM(outcome='interested'),0) interested FROM call_logs WHERE workspace_id=? AND created_at >= ?", [id, today]),
    useTileCount ? null : fast(key("count" + list), id, () => one(`SELECT COUNT(*) t FROM ${from} WHERE ${where}`, p)),
    fast(key("list" + list), id, () => q(`SELECT l.id, l.name, l.email, l.phone, ${JOINED_SCORE} score, h.top_course, h.seen_at, cs.outcome, cs.last_at, cs.misses FROM ${from}
       LEFT JOIN call_state cs ON cs.workspace_id=l.workspace_id AND cs.lead_id=l.id WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER])),
    fast(key("courses"), id, () => q("SELECT top_course c, COUNT(*) n FROM lead_scores WHERE workspace_id=? AND top_course <> '' GROUP BY top_course ORDER BY n DESC LIMIT 100", [id])),
  ]);
  const acts = rows.length ? await activityOf(id, rows.map((r) => Number(r.id))) : new Map();
  const t = Number(useTileCount ? k?.[f.view === "all" ? "hot" : "due"] : total?.t ?? 0), pages = Math.max(1, Math.ceil(t / PER));
  const exportQs = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => !!e[1])).toString();

  return (
    <>
      <PageHeader title="Hot leads" icon={<Flame />} tone="red" desc="Students most likely to buy soon, and who to call next."
        info={<><p>The score comes from videos, demos, tests and cancelled payments in your app, and from email clicks. It fades every few days, and a course the student already has does not count.</p>
          <ul><li><b>Hot</b> is 50 or more, <b>warm</b> is 25 or more. Change the points in Settings.</li><li><b>Call now</b>: hot students with a phone number who are due a call.</li>
          {Object.values(OUTCOMES).map((o) => <li key={o.label}><b>{o.label}</b>: {o.effect}</li>)}</ul></>}>
        {ctx.can("leads.export") && <a href={`${base}/export${exportQs ? `?${exportQs}` : ""}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
      </PageHeader>

      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat href={`${base}?view=all`} icon={<Flame />} tone="red" label="Hot students" value={num(k?.hot)} sub="Score 50 or more" />
        <Stat href={base} icon={<PhoneCall />} tone="orange" label="Call now" value={num(k?.due)} sub="Due a call, with a number" />
        <Stat href={`${base}?view=called`} icon={<PhoneIncoming />} tone="blue" label="Calls today" value={num(calls?.today)} sub={`${num(calls?.answered)} answered`} />
        <Stat href={`${base}?view=called`} icon={<ThumbsUp />} tone="green" label="Interested today" value={num(calls?.interested)} />
      </div>

      <nav className="seg-tabs" aria-label="Hot lead lists">
        {VIEWS.map(([v, label, I]) => <Link key={v} href={link({ view: v, page: "" })} aria-current={(f.view ?? "") === v ? "page" : undefined} className="seg-tab"><I />{label}<LinkSpinner /></Link>)}
      </nav>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card pad={false}>
          <div className="border-b border-line/80 p-3">
            <form className="filters" role="search" aria-label="Search and filter hot leads">
              {f.view && <input type="hidden" name="view" value={f.view} />}
              <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={f.q} placeholder="Search name, email or phone" className="input pl-8" /></span></label>
              <FilterMenu count={[f.course, f.min, f.paid, f.active, f.sort].filter(Boolean).length} clearHref={f.view ? `${base}?view=${f.view}` : base}>
                <Select label="Course" name="course" blank="Every course" defaultValue={f.course ?? ""} options={courses.map((c) => [c.c, c.c] as [string, string])} />
                <Select label="Score" name="min" blank="Hot only (50+)" defaultValue={f.min ?? ""} options={[["25", "Hot and warm (25+)"]]} />
                <Select label="Paid or not" name="paid" blank="Paid and not paid" defaultValue={f.paid ?? ""} options={[["no", "Not paid yet"], ["yes", "Paid for another course"]]} />
                <Select label="Active in" name="active" blank="Any time" defaultValue={f.active ?? ""} options={ACTIVE} />
                <Select label="Sort" name="sort" blank="Highest score" defaultValue={f.sort ?? ""} options={[["recent", "Latest activity"]]} />
              </FilterMenu>
              <span className="ml-auto text-[12px] text-mute">{num(t)} {t === 1 ? "student" : "students"}</span>
            </form>
          </div>
          {rows.length === 0 ? <Empty title={filtered ? "Nothing matches these filters" : f.view === "called" ? "No calls saved today" : f.view === "all" ? "No hot students right now" : "Nobody is due a call"}
            desc={filtered ? "Try another search or filter." : f.view === "called" ? "Save how a call went and it shows here." : f.view === "all" || !Number(k?.hot) ? "Students appear here when they cancel a payment, book demos or watch videos in your app." : "Every hot student was called recently or has no phone number."} /> : (
            <ul className="divide-y divide-line/80">
              {rows.map((r) => (
                <li key={r.id} className={`p-3 ${Number(r.id) === picked ? "bg-brand/5" : ""}`}>
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <Link href={`${link({ student: String(r.id) })}#student`} className="group min-w-0 flex-1 basis-[220px]" aria-current={Number(r.id) === picked ? "true" : undefined}>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="break-words text-[13px] text-ink group-hover:text-brand">{r.name || r.email}</b><ScoreBadge score={Number(r.score)} /><LinkSpinner /></span>
                      <span className="mt-0.5 block break-words text-[12px] text-copy">{r.top_course || (r.seen_at ? "Course not named" : "")}</span>
                      <span className="block break-words text-[11.5px] text-mute">{[didText(acts.get(Number(r.id))!), r.seen_at && `last active ${fmtDate(r.seen_at, tz, true)}`].filter(Boolean).join(" · ") || "Email clicks only"}</span>
                      {r.outcome && <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute"><Badge tone={OUTCOMES[r.outcome as Outcome]?.tone}>{OUTCOMES[r.outcome as Outcome]?.label ?? r.outcome}</Badge>{r.misses > 1 && `${r.misses} times in a row · `}{fmtDate(r.last_at, tz, true)}</span>}
                    </Link>
                    <Contact phone={r.phone} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-line/80 px-3 py-2 text-[12px]">
              <span className="text-mute">Page {page} of {pages}</span>
              <div className="flex gap-1.5">{page > 1 && <Link href={link({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}{page < pages && <Link href={link({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}</div>
            </div>
          )}
        </Card>
        <div id="student" className={`scroll-mt-44 lg:scroll-mt-32 ${picked ? "order-first lg:order-none" : "hidden lg:block"}`}>
          {picked ? <Student slug={slug} ws={ctx.ws} id={picked} canEdit={canEdit} close={link({})} /> : <Card><Empty title="Choose a student" desc="See why they are hot and save how the call went." /></Card>}
        </div>
      </div>
      {min === 25 && <p className="mt-2 text-[11.5px] text-mute">Showing warm students too. The tiles above count hot students only.</p>}
    </>
  );
}

function Contact({ phone, big }: { phone: string | null; big?: boolean }) {
  if (!phone) return <span className="text-[11.5px] text-mute">No phone number</span>;
  const c = big ? "btn flex-1 justify-center" : "btn btn-sm";
  return (
    <span className={`flex flex-wrap gap-1.5 ${big ? "w-full" : ""}`}>
      <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={big ? "btn-primary flex-1 justify-center" : c} title={`Call ${phone}`}><Phone className="h-3.5 w-3.5 shrink-0" />{big ? `Call ${phone}` : "Call"}</a>
      <a href={`https://wa.me/${waNumber(phone)}`} target="_blank" rel="noreferrer" className={c}><MessageCircle className="h-3.5 w-3.5 shrink-0" />WhatsApp</a>
    </span>
  );
}

/** Why this student is hot, and how each call went. */
async function Student({ slug, ws, id, canEdit, close }: { slug: string; ws: Row; id: number; canEdit: boolean; close: string }) {
  const tz = ws.timezone;
  const [lead, acts, calls, catalog, videos] = await Promise.all([
    one(`SELECT l.id, l.name, l.email, l.phone, ${SCORE_SQL} score FROM leads l WHERE l.id=? AND l.workspace_id=?`, [id, ws.id]),
    activityOf(ws.id, [id]),
    q("SELECT k.id, k.outcome, k.course, k.note, k.created_at, u.name who FROM call_logs k LEFT JOIN users u ON u.id=k.user_id WHERE k.workspace_id=? AND k.lead_id=? ORDER BY k.id DESC LIMIT 20", [ws.id, id]),
    q("SELECT name FROM courses WHERE workspace_id=? ORDER BY name LIMIT 500", [ws.id]),
    q("SELECT title, course, last_at FROM video_views WHERE workspace_id=? AND lead_id=? ORDER BY last_at DESC LIMIT 12", [ws.id, id]),
  ]);
  if (!lead) return <Card><Empty title="Student not found" desc="They may have been deleted." /></Card>;
  const a = acts.get(id)!, { courses } = interestIn(a, readScoring(ws.scoring)), wanted = courses.filter((c) => c.points >= 0.5);
  const events = [...a.signals.map((s) => ({ at: s.at, text: actionText(s.kind), course: s.course })), ...videos.map((v) => ({ at: new Date(v.last_at), text: `Watched ${v.title || "a video"}`, course: String(v.course) }))].sort((x, y) => +y.at - +x.at).slice(0, 12);
  const names = [...new Set([...wanted.map((c) => c.course), ...catalog.map((c) => String(c.name))])].filter(Boolean);
  return (
    <div className="space-y-3">
      <Card title={lead.name || lead.email}>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px]"><ScoreBadge score={Number(lead.score)} /><Link href={`/${slug}/leads/${id}`} className="font-semibold text-brand">Open full profile</Link><Link href={close} className="btn btn-sm ml-auto"><X className="h-3.5 w-3.5 shrink-0" />Close</Link></div>
        <Contact phone={lead.phone} big />
        {canEdit && (
          <ActionForm key={calls[0]?.id ?? 0} action={saveCall.bind(null, slug)} className="mt-4 space-y-2.5 border-t border-line/80 pt-3">
            <input type="hidden" name="id" value={id} /><input type="hidden" name="idem" value={randomToken(16)} />
            <fieldset><legend className="label">How did the call go?</legend>
              <div className="grid gap-1.5">
                {Object.entries(OUTCOMES).map(([v, o]) => (
                  <label key={v} className="flex cursor-pointer items-start gap-2 rounded-lg border border-line p-2 has-[:checked]:border-brand has-[:checked]:bg-brand/5">
                    <input type="radio" name="outcome" value={v} required className="mt-0.5" /><span className="min-w-0"><b className="block text-[12.5px] text-ink">{o.label}</b><span className="block text-[11.5px] text-mute">{o.effect}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Select label="Course talked about" name="course" blank="Not about one course" defaultValue={wanted[0]?.course ?? ""} options={names} />
            <Field label="Note" name="note" maxLength={400} placeholder="For example: call after 6 PM" />
            <Submit>Save call</Submit>
          </ActionForm>
        )}
      </Card>
      <Card title="Why this score">
        {wanted.length === 0 && events.length === 0 ? <p className="text-[12.5px] text-mute">No app activity in the last 90 days.</p> : <>
          {wanted.length > 0 && <ul className="mb-3 space-y-1 text-[12.5px]">{wanted.slice(0, 5).map((c) => <li key={c.course || "-"} className="flex justify-between gap-2"><span className="min-w-0 break-words text-ink">{c.course || "Course not named"}</span><b className="shrink-0 tabular-nums text-ink">{Math.round(c.points)} points</b></li>)}</ul>}
          <ul className="space-y-2 text-[12px]">{events.map((e, i) => <li key={i}><span className="break-words text-ink">{e.text}</span><span className="block break-words text-[11px] text-mute">{[e.course, fmtDate(e.at, tz, true)].filter(Boolean).join(" · ")}</span></li>)}</ul>
        </>}
      </Card>
      <Card title="Calls">
        {calls.length === 0 ? <p className="text-[12.5px] text-mute">No call saved yet.</p> : (
          <ul className="space-y-2.5 text-[12px]">
            {calls.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-2">
                <div className="min-w-0"><Badge tone={OUTCOMES[c.outcome as Outcome]?.tone}>{OUTCOMES[c.outcome as Outcome]?.label ?? c.outcome}</Badge>
                  {c.note && <p className="mt-0.5 break-words text-ink">{c.note}</p>}
                  <p className="break-words text-[11px] text-mute">{[c.course, c.who, fmtDate(c.created_at, tz, true)].filter(Boolean).join(" · ")}</p></div>
                {canEdit && <ActionButton action={removeCall.bind(null, slug)} fields={{ call: c.id }} confirm="Remove this call? The student goes back to how they were before it. Emails it stopped are not started again." title="Remove this call"><Undo2 className="h-3.5 w-3.5 shrink-0" />Undo</ActionButton>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
