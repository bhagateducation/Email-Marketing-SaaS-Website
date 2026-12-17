import Link from "next/link";
import { BookmarkPlus, Download, Filter, Phone, Search, Users, UserCheck, UserX } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { AUD_DAY_LABELS, AUD_DAYS, AUD_EVENTS, AUD_MAX_TIMES, audienceQuery, audienceSql, eventWords, parseAudience } from "@/lib/audience";
import { timeAgo } from "@/lib/insights";
import { Badge, Card, Empty, PageHeader, Stat, Table } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { saveAudienceSegment } from "@/app/actions/audience";

export const metadata = { title: "Audience" };
const PER = 50;
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const wa = (phone: string) => `https://wa.me/${String(phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`;
const realEmail = (e: string) => (e && !/@noemail\.invalid$/i.test(e) ? e : "");

export default async function Audience({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[]>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const id = ctx.ws.id, base = `/${slug}`;
  const f = parseAudience(sp);
  const query = audienceQuery(f);
  const page = Math.max(1, Math.min(10_000, Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1));
  const now = new Date(Math.floor(Date.now() / 60_000) * 60_000); // by the minute, so the counts and the page agree and can be cached
  const a = audienceSql(id, f, now);
  const [courses, kpi, rows, anyEvents] = await Promise.all([
    q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY active DESC, name LIMIT 500", [id]),
    memo(`aud|${id}|${+now}|${query}`, 60_000, () => q(`SELECT COUNT(*) n, COALESCE(SUM(x.paid),0) paid, COALESCE(SUM(l.phone IS NOT NULL AND l.phone <> ''),0) phones FROM (${a.sql}) x JOIN leads l ON l.id = x.lead_id`, a.params)),
    q(`SELECT x.lead_id, x.times, x.last_at, x.evs, x.paid, l.name, l.email, l.phone, c.name course FROM (${a.sql}) x JOIN leads l ON l.id = x.lead_id
       LEFT JOIN courses c ON c.id = x.course_id AND c.workspace_id = ? ORDER BY x.last_at DESC, x.lead_id DESC LIMIT ? OFFSET ?`, [...a.params, id, PER, (page - 1) * PER]),
    memo(`aud-any|${id}`, 60_000, () => q("SELECT (EXISTS (SELECT 1 FROM intent_signals WHERE workspace_id=?) OR EXISTS (SELECT 1 FROM enrollments WHERE workspace_id=?)) any_ev", [id, id])).then((r) => Number(r[0]?.any_ev ?? 0) > 0),
  ]);
  const total = Number(kpi[0]?.n ?? 0), paid = Number(kpi[0]?.paid ?? 0), phones = Number(kpi[0]?.phones ?? 0);
  const when = AUD_DAY_LABELS[f.days];
  const did = f.did.length ? f.did.map((k) => AUD_EVENTS.find((e) => e.key === k)!.label.toLowerCase()).join(" or ") : "any activity";
  const qs = (extra: Record<string, string | number>) => { const p = new URLSearchParams(query); for (const [k, v] of Object.entries(extra)) p.set(k, String(v)); return `?${p}`; };
  const courseName = f.courseId ? courses.find((c) => Number(c.id) === f.courseId)?.name ?? "this course" : "any course";
  const segName = `${f.courseId ? courseName : "Any course"}: ${did}${f.didNot.length ? `, not ${eventWords(f.didNot.join(","))}` : ""} (${when.toLowerCase()}${f.paid !== "all" ? `, ${f.paid}` : ""})`.slice(0, 120);

  return (
    <>
      <PageHeader icon={<Users />} tone="blue" title="Audience" desc="Who did what on which course: a plain list, no scores. Check an idea before you message them.">
        {ctx.can("leads.export") && total > 0 && <a href={`${base}/audience/export${query ? `?${query}` : ""}`} className="btn"><Download className="h-3.5 w-3.5" />Download CSV</a>}
      </PageHeader>

      <form className="card mb-3 space-y-3.5 px-5 py-4 max-[479px]:p-3.5" role="search" aria-label="Audience filters">
        <label className="block max-w-sm">
          <span className="label">Course</span>
          <select name="course" defaultValue={f.courseId ?? ""} className="input">
            <option value="">Any course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="label">Did what <span className="font-normal text-mute">(tick one or more; none = any activity)</span></legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {AUD_EVENTS.map((e) => <label key={e.key} className="flex items-center gap-1.5 text-sm text-copy"><input type="checkbox" name="did" value={e.key} defaultChecked={f.did.includes(e.key)} />{e.label}</label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">But did NOT <span className="font-normal text-mute">(in the same dates, for example a demo but no checkout)</span></legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {AUD_EVENTS.map((e) => <label key={e.key} className="flex items-center gap-1.5 text-sm text-copy"><input type="checkbox" name="didNot" value={e.key} defaultChecked={f.didNot.includes(e.key)} />{e.label}</label>)}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:flex lg:flex-wrap lg:items-end">
          <label className="block"><span className="label">When</span>
            <select name="days" defaultValue={f.days} className="input">{AUD_DAYS.map((d) => <option key={d} value={d}>{AUD_DAY_LABELS[d]}</option>)}</select></label>
          <label className="block"><span className="label">Student</span>
            <select name="paid" defaultValue={f.paid} className="input"><option value="all">Any</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option></select></label>
          <label className="block"><span className="label">At least</span>
            <select name="minTimes" defaultValue={f.minTimes} className="input">{Array.from({ length: AUD_MAX_TIMES }, (_, i) => <option key={i} value={i + 1}>{i + 1}×</option>)}</select></label>
          <label className="block"><span className="label">Signed up</span>
            <select name="signedUp" defaultValue={f.signedUp} className="input"><option value="any">Any time</option><option value="in">In these dates</option><option value="before">Before these dates</option></select></label>
          <label className="col-span-2 flex items-center gap-2 text-sm text-copy sm:col-span-3 lg:col-span-1 lg:h-[42px]"><input type="checkbox" name="owners" value="1" defaultChecked={f.owners} />Include students who own the course</label>
          <button type="submit" className="btn-primary col-span-2 sm:col-span-1"><Search className="h-3.5 w-3.5" />Show</button>
        </div>
      </form>

      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Students" value={n(total)} sub={`${did} · ${when.toLowerCase()}`} icon={<Users />} tone="blue" />
        <Stat label="Unpaid" value={n(total - paid)} sub="never bought anything" icon={<UserX />} tone="orange" />
        <Stat label="Paid" value={n(paid)} sub="bought something (any course)" icon={<UserCheck />} tone="green" />
        <Stat label="With a phone number" value={n(phones)} sub="can be called or sent WhatsApp" icon={<Phone />} tone="purple" />
      </div>

      {ctx.can("leads.edit") && total > 0 && (
        <Card className="mt-3" title="Save this list as a segment" icon={<BookmarkPlus />} sub="Use it in the Leads list, exports and as a campaign audience. Its dates count back from the day it is used.">
          <ActionForm action={saveAudienceSegment.bind(null, slug)} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="filter" value={JSON.stringify(f)} />
            <label className="block min-w-0 flex-1 basis-64"><span className="label">Segment name</span><input name="name" defaultValue={segName} maxLength={120} required className="input" /></label>
            <Submit><BookmarkPlus className="h-3.5 w-3.5" />Save as segment</Submit>
          </ActionForm>
        </Card>
      )}

      <Card className="mt-3" pad={false} title={`${n(total)} student${total === 1 ? "" : "s"}`} icon={<Filter />} sub={`${courseName} · ${did}${f.didNot.length ? ` · not ${eventWords(f.didNot.join(","))}` : ""} · ${when.toLowerCase()}`}
        actions={total > PER && <span className="text-xs text-mute">page {page} of {Math.ceil(total / PER)}</span>}>
        {total === 0 ? (
          anyEvents ? <Empty title="No students match these filters" desc="Try a longer period, fewer ticks or “At least 1×”." />
          : <Empty title="No student activity yet" desc="Demos, videos, tests, cancelled payments, website contacts and purchases from your Appx webhooks show here.">{ctx.can("settings.manage") && <Link href={`${base}/integrations`} className="btn btn-sm">Connect Appx</Link>}</Empty>
        ) : (
          <Table head={["Student", "Number", "Course", "What they did", "Times", "Last", ""]} start={(page - 1) * PER}>
            {rows.map((r) => (
              <tr key={r.lead_id}>
                <td className="max-w-[220px]"><Link href={`${base}/leads/${r.lead_id}`} className="block truncate font-semibold text-ink hover:text-brand">{r.name || realEmail(r.email) || r.phone || "Student"}</Link>
                  <span className="flex items-center gap-1.5"><Badge tone={Number(r.paid) ? "green" : "amber"}>{Number(r.paid) ? "Paid" : "Unpaid"}</Badge><span className="truncate text-xs text-mute">{realEmail(r.email)}</span></span></td>
                <td className="whitespace-nowrap">{r.phone ? <><span className="block tabular-nums">{r.phone}</span><span className="flex gap-2 text-xs"><a href={`tel:${r.phone}`} className="text-red-600 hover:underline">Call</a><a href={wa(r.phone)} target="_blank" rel="noreferrer" className="text-green-700 hover:underline">WhatsApp</a></span></> : <span className="text-mute">—</span>}</td>
                <td className="max-w-[240px]"><span className="line-clamp-2">{r.course ?? "—"}</span></td>
                <td className="max-w-[200px]">{eventWords(r.evs)}</td>
                <td className="text-right tabular-nums font-semibold">{r.times}</td>
                <td className="whitespace-nowrap" title={new Date(r.last_at).toISOString()}>{timeAgo(new Date(r.last_at), new Date())}</td>
                <td className="text-right"><Link href={`${base}/leads/${r.lead_id}`} className="btn btn-sm">Detail</Link></td>
              </tr>
            ))}
          </Table>
        )}
        {total > PER && (
          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs">
            <span className="text-mute">Page {page} of {Math.ceil(total / PER)} · 50 per page</span>
            <span className="flex gap-1.5">
              {page > 1 && <Link href={`${base}/audience${qs({ page: page - 1 })}`} className="btn btn-sm">Previous</Link>}
              {page * PER < total && <Link href={`${base}/audience${qs({ page: page + 1 })}`} className="btn btn-sm">Next</Link>}
            </span>
          </div>
        )}
      </Card>
    </>
  );
}
