import Link from "next/link";
import { UserRound as UserRoundIcon } from "@/components/ico";
import { notFound } from "next/navigation";
import { PhoneCall, ArrowLeft, Plus, Trash2 } from "@/components/ico";
import { money } from "@/lib/billing";
import { wsPage } from "@/lib/auth";
import { one, q, pj, type Row } from "@/lib/db";
import { LEAD_STATUSES, SCORE_SQL } from "@/lib/domain";
import { interestOf } from "@/lib/scores";
import { fmtDate } from "@/lib/pure";
import { Area, Badge, Card, Empty, Field, PageHeader, ScoreBadge, Select } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { addNote, deleteLead, recordEnrollment, saveLead } from "@/app/actions/leads";
import { sentence } from "@/lib/fmt";

export const metadata = { title: "Lead" };

export default async function Lead({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "leads.view");
  const ws = ctx.ws.id, tz = ctx.ws.timezone;
  // Workspace id is part of every lookup: an id from another institute simply does not exist here.
  const lead = await one(`SELECT l.*, c.name course, ${SCORE_SQL} score FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE l.id=? AND l.workspace_id=?`, [Number(id) || 0, ws]);
  if (!lead) notFound();
  const [acts, courses, batches, offers, enrollments, runs, videos, interest] = await Promise.all([
    q("SELECT type, detail, created_at FROM lead_activities WHERE lead_id=? AND workspace_id=? ORDER BY id DESC LIMIT 100", [lead.id, ws]),
    q("SELECT id, name, fee FROM courses WHERE workspace_id=? ORDER BY name", [ws]),
    q("SELECT id, name FROM batches WHERE workspace_id=? ORDER BY start_date DESC", [ws]),
    q("SELECT id, name FROM offers WHERE workspace_id=? AND status='active' ORDER BY name", [ws]),
    q("SELECT e.created_at, e.amount, e.source, e.status, c.name course FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.lead_id=? AND e.workspace_id=? ORDER BY e.id DESC", [lead.id, ws]),
    q("SELECT r.status, r.note, r.created_at, w.name FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id WHERE r.lead_id=? AND r.workspace_id=? AND r.is_test=0 ORDER BY r.id DESC LIMIT 10", [lead.id, ws]),
    q("SELECT title, course, demo, views, last_at FROM video_views WHERE workspace_id=? AND lead_id=? ORDER BY last_at DESC LIMIT 100", [ws, lead.id]),
    interestOf(ctx.ws, lead.id),
  ]);
  const top = Math.max(1, ...interest.courses.map((c) => c.points));
  const utm = pj<Record<string, string>>(lead.utm, {});
  const canEdit = ctx.can("leads.edit");
  const opts = (rows: Row[]) => rows.map((r) => [r.id, r.name] as [number, string]);

  return (
    <>
      <Link href={`/${slug}/leads`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All leads</Link>
      <PageHeader icon={<UserRoundIcon />} tone="blue" title={lead.name || lead.email} desc={lead.email}>
        <Badge>{lead.status}</Badge><ScoreBadge score={Number(lead.score)} />
        <Link href={`/${slug}/hot-leads?view=all&student=${lead.id}#student`} className="btn"><PhoneCall className="h-3.5 w-3.5" />Calls</Link>
        {ctx.can("enrollments.manage") && (
          <Modal label={<><Plus className="h-3.5 w-3.5" />Record enrollment</>} title="Record enrollment" className="btn-primary">
            <ActionForm action={recordEnrollment.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="lead_id" value={lead.id} />
              <Select label="Course" name="course_id" required defaultValue={lead.course_id ?? ""} options={opts(courses)} wrap="sm:col-span-2" />
              <Select label="Batch" name="batch_id" blank="None" options={opts(batches)} />
              <Select label="Offer applied" name="offer_id" blank="None" options={opts(offers)} />
              <Field label="Amount paid (₹)" name="amount" type="number" min={0} defaultValue={courses.find((c) => c.id === lead.course_id)?.fee ?? 0} />
              <div className="sm:col-span-2"><Submit>Record enrollment</Submit></div>
            </ActionForm>
          </Modal>
        )}
        {canEdit && <ActionButton action={deleteLead.bind(null, slug)} fields={{ id: lead.id }} confirm="Delete this student completely: enrollments (revenue), emails and history are removed too. This cannot be undone. Opt-out records are kept." className="btn-danger max-sm:!min-w-0 max-sm:!flex-none max-sm:!px-3" title="Delete student"><Trash2 className="h-3.5 w-3.5" /><span className="max-sm:sr-only">Delete</span></ActionButton>}
      </PageHeader>
      <div className="grid items-start gap-2.5 max-lg:flex max-lg:flex-col max-lg:items-stretch lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
        <div className="space-y-3 max-lg:contents">
          <Card title="Details" icon={<UserRoundIcon />} className="max-lg:order-1">
            <ActionForm action={saveLead.bind(null, slug)} className="space-y-2.5 lead-compact max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-2 max-lg:gap-y-2 max-lg:space-y-0 [&>:nth-child(6)]:max-lg:col-span-2 [&>:nth-child(7)]:max-lg:col-span-2">
              <input type="hidden" name="id" value={lead.id} />
              <Field label="Name" name="name" defaultValue={lead.name} disabled={!canEdit} maxLength={120} />
              <Field label="Phone" name="phone" defaultValue={lead.phone ?? ""} disabled={!canEdit} maxLength={30} />
              <Select label="Course interest" name="course_id" blank="None" defaultValue={lead.course_id ?? ""} disabled={!canEdit} options={opts(courses)} />
              <Select label="Status" name="status" defaultValue={lead.status} disabled={!canEdit} options={LEAD_STATUSES} />
              <Field label="Tags" name="tags" defaultValue={lead.tags} disabled={!canEdit} hint="Comma separated" />
              {canEdit && <Submit>Save changes</Submit>}
            </ActionForm>
          </Card>
          {interest.courses.length > 0 && (
            <Card className="max-lg:order-3" title="Course interest" info={<><p>Points from videos, demos, tests and cancelled payments in your app. They halve every few days, so this shows what the student wants now.</p><ul><li>A course they already have gets no points.</li><li><b>Has the course</b>: not bought here, but they watch so many of its classes that they must have it, for example from before this panel.</li><li>Change the points in Settings.</li></ul></>}>
              <ul className="space-y-2.5 text-[12.5px]">
                {interest.courses.slice(0, 8).map((c) => (
                  <li key={c.course || "-"}>
                    <div className="flex items-start justify-between gap-2"><span className="min-w-0 break-words font-semibold text-ink">{c.course || "Course not named"}</span>
                      {c.has ? <span className="shrink-0"><Badge tone={c.has === "bought" ? "green" : "blue"}>{c.has === "bought" ? "bought" : "has the course"}</Badge></span> : <b className="shrink-0 tabular-nums text-ink">{Math.round(c.points)}</b>}</div>
                    {!c.has && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((c.points / top) * 100)}%` }} /></div>}
                    {c.videos > 0 && <div className="mt-0.5 text-[11px] text-mute">{c.videos} {c.videos === 1 ? "video" : "different videos"} watched</div>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="max-lg:order-3" title="Consent and source">
            <dl className="grid grid-cols-[92px_1fr] gap-y-1.5 text-[12.5px]">
              <dt className="text-mute">Email</dt><dd>{lead.bounced_at ? <Badge tone="red">bounced</Badge> : lead.unsubscribed_at ? <Badge tone="orange">unsubscribed {fmtDate(lead.unsubscribed_at, tz)}</Badge> : lead.consent ? <Badge tone="green">consented</Badge> : <Badge tone="gray">no consent</Badge>}</dd>
              <dt className="text-mute">Recorded</dt><dd>{lead.consent_at ? `${fmtDate(lead.consent_at, tz, true)}` : "—"}</dd>
              <dt className="text-mute">Wording</dt><dd className="break-words">{lead.consent_text ?? "—"}</dd>
              <dt className="text-mute">Source</dt><dd>{sentence(lead.source)}</dd>
              {Object.entries(utm).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k.replace("utm_", "UTM ")}</dt><dd className="break-all">{v}</dd></div>)}
              <dt className="text-mute">Added</dt><dd>{fmtDate(lead.created_at, tz, true)}</dd>
            </dl>
          </Card>
          {(enrollments.length > 0 || runs.length > 0) && (
            <Card className="max-lg:order-3" title="Enrollments and automations">
              <ul className="space-y-1.5 text-[12.5px]">
                {enrollments.map((e, i) => <li key={`e${i}`} className="flex items-center justify-between gap-2"><span className="min-w-0 break-words" title={`${e.course} · ${fmtDate(e.created_at, tz)}`}><b className="text-ink">{e.course}</b> · {money(Number(e.amount))}</span>{e.status === "refunded" ? <Badge tone="red">refunded</Badge> : <Badge tone={e.source === "manual" ? "blue" : "green"}>{e.source === "appx" ? "Appx purchase" : e.source === "checkout" ? "verified checkout" : "manual"}</Badge>}</li>)}
                {runs.map((r, i) => <li key={`r${i}`} className="flex justify-between gap-2"><span className="min-w-0 break-words" title={r.note ?? ""}>{r.name}{r.note ? ` · ${r.note}` : ""}</span><Badge>{r.status}</Badge></li>)}
              </ul>
            </Card>
          )}
          {videos.length > 0 && (
            <Card className="max-lg:order-3" title={`Videos watched (${videos.length === 100 ? "latest 100" : videos.length})`}>
              <ul className="max-h-80 space-y-2 overflow-y-auto text-[12.5px]">
                {videos.map((v, i) => (
                  <li key={i}>
                    <div className="flex items-start justify-between gap-2"><span className="min-w-0 break-words font-semibold text-ink">{v.title}</span>{v.demo ? <Badge tone="orange">demo</Badge> : null}</div>
                    <div className="text-[11px] text-mute">{v.course ? `${v.course} · ` : ""}{fmtDate(v.last_at, tz, true)}{v.views > 1 ? ` · watched ${v.views} times` : ""}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card title="Activity" className="max-lg:order-2">
          {canEdit && (
            <ActionForm action={addNote.bind(null, slug)} reset className="mb-3 space-y-2">
              <input type="hidden" name="id" value={lead.id} />
              <Area label="Add a note" name="note" rows={2} maxLength={400} placeholder="Called, asked to ring back on Friday" />
              <Submit className="btn btn-sm">Add note</Submit>
            </ActionForm>
          )}
          {acts.length === 0 ? <Empty title="No activity yet" /> : (
            <ol className="space-y-2.5 border-l border-line pl-3.5">
              {acts.map((a, i) => (
                <li key={i} className="relative text-[12.5px]">
                  <span className="absolute -left-[18.5px] top-1.5 h-2 w-2 rounded-full bg-brand" aria-hidden />
                  <div className="font-semibold text-ink">{String(a.type).replace(/[._]/g, " ")}</div>
                  {a.detail && <div className="break-words">{a.detail}</div>}
                  <div className="text-[11px] text-mute">{fmtDate(a.created_at, tz, true)}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
