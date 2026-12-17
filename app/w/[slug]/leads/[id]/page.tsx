import Link from "next/link";
import { UserRound as UserRoundIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { ArrowLeft, CirclePlay, ClipboardList, Flame, Mail, MessageCircle, Phone, PhoneCall, Plus, ShoppingCart, Sparkles, Target, Trash2, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { money } from "@/lib/billing";
import { wsPage } from "@/lib/auth";
import { one, q, pj, type Row } from "@/lib/db";
import { LEAD_STATUSES } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { heatWord, type SignalKind } from "@/lib/intent";
import { courseScores, leadScores, weightsOf } from "@/lib/intent-db";
import { agoText, OUTCOME_LABEL, waLink } from "@/lib/calls";
import { callLogsFor } from "@/lib/calls-db";
import { didChips, SIGNAL_LABEL, topCourse } from "@/lib/hot-leads";
import { activityKind, byDay, KIND_LABEL, kindParam, kindsPresent, type TimelineEvent, type TimelineKind } from "@/lib/timeline";
import { Area, Badge, Card, Empty, Field, PageHeader, Select, Tabs, cx } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { HeatLegend, ScoreRing, heatColor } from "@/components/score-ring";
import { addNote, deleteLead, recordEnrollment, saveLead } from "@/app/actions/leads";
import { CallCard } from "@/app/w/[slug]/hot-leads/call-card";
import { sentence } from "@/lib/fmt";

export const metadata = { title: "Lead" };

const KIND_ICON: Record<TimelineKind, typeof Mail> = { signup: UserPlus, video: CirclePlay, demo: Target, purchase: ShoppingCart, email: Mail, whatsapp: MessageCircle, call: PhoneCall, other: ClipboardList };
const KIND_TONE: Record<TimelineKind, string> = { signup: "tone-blue", video: "tone-violet", demo: "tone-amber", purchase: "tone-green", email: "tone-blue", whatsapp: "tone-green", call: "tone-amber", other: "tone-gray" };
const ACT_TITLE: Record<string, string> = { "appx.signup": "Signed up in the app", "lead.created": "Added as a lead", "form.submitted": "Form submitted", "appx.demo": "Demo lead", "appx.video": "Watched a video", "appx.payment_cancelled": "Reached checkout (did not pay)", "appx.refund": "Refund", "appx.test_submitted": "Test submitted", "appx.contact": "Contact form", note: "Note" };

export default async function Lead({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const ws = ctx.ws.id, tz = ctx.ws.timezone, now = new Date(), w = weightsOf(ctx.ws);
  // Workspace id is part of every lookup: an id from another institute simply does not exist here.
  const lead = await one("SELECT l.*, c.name course FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE l.id=? AND l.workspace_id=?", [Number(id) || 0, ws]);
  if (!lead) notFound();
  // Independent reads, side by side.
  const [acts, courses, batches, offers, enrollments, runs, signals, perCourse, scores, mails, calls] = await Promise.all([
    q("SELECT type, detail, created_at FROM lead_activities WHERE lead_id=? AND workspace_id=? ORDER BY id DESC LIMIT 200", [lead.id, ws]),
    q("SELECT id, name, fee FROM courses WHERE workspace_id=? ORDER BY name", [ws]),
    q("SELECT id, name FROM batches WHERE workspace_id=? ORDER BY start_date DESC", [ws]),
    q("SELECT id, name FROM offers WHERE workspace_id=? AND status='active' ORDER BY name", [ws]),
    q("SELECT e.created_at, e.amount, e.source, e.status, e.course_id, c.name course FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.lead_id=? AND e.workspace_id=? ORDER BY e.id DESC", [lead.id, ws]),
    q("SELECT r.status, r.note, r.created_at, w.name FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id WHERE r.lead_id=? AND r.workspace_id=? AND r.is_test=0 ORDER BY r.id DESC LIMIT 10", [lead.id, ws]),
    q("SELECT course_id, kind, created_at FROM intent_signals WHERE workspace_id=? AND lead_id=? ORDER BY created_at DESC LIMIT 500", [ws, lead.id]),
    courseScores(ws, lead.id, { now, weights: w }),
    leadScores(ws, [lead.id], { now, weights: w }),
    q("SELECT subject, status, sent_at, opened_at, clicked_at, created_at FROM messages WHERE workspace_id=? AND lead_id=? ORDER BY id DESC LIMIT 100", [ws, lead.id]),
    callLogsFor(ws, [lead.id]),
  ]);
  const utm = pj<Record<string, string>>(lead.utm, {});
  const canEdit = ctx.can("leads.edit");
  const opts = (rows: Row[]) => rows.map((r) => [r.id, r.name] as [number, string]);
  const courseName = new Map(courses.map((c) => [Number(c.id), String(c.name)]));
  const callRows = calls.get(Number(lead.id)) ?? [];

  // Purchases: active enrollments are paid; a refunded one stays on the timeline.
  const paid = enrollments.filter((e) => e.status === "active");
  const paidIds = new Set(paid.map((e) => Number(e.course_id)));
  const revenue = paid.reduce((s, e) => s + Number(e.amount || 0), 0);
  const firstPaid = paid.length ? new Date(Math.min(...paid.map((e) => +new Date(e.created_at)))) : null;

  // Videos: the Appx video event's own activity (with the video's title) when there is one, else the intent signals.
  const videoActs = acts.filter((a) => a.type === "appx.video");
  const videos = videoActs.length
    ? videoActs.map((a) => ({ at: new Date(a.created_at), title: String(a.detail || "Video") }))
    : signals.filter((s) => s.kind === "video").map((s) => ({ at: new Date(s.created_at), title: s.course_id ? courseName.get(Number(s.course_id)) ?? "Video" : "Video" }));

  // The timeline: activities, purchases, videos, emails and calls, newest first. WhatsApp messages join it with the WhatsApp channel.
  const events: TimelineEvent[] = [];
  for (const a of acts) {
    const kind = activityKind(String(a.type));
    if (!kind || (kind === "video" && !videoActs.length)) continue;
    events.push({ kind, at: new Date(a.created_at), title: ACT_TITLE[a.type] ?? sentence(String(a.type).replace(/[._]/g, " ")), detail: a.detail && a.detail !== ACT_TITLE[a.type] ? a.detail : undefined });
  }
  if (!videoActs.length) for (const v of videos) events.push({ kind: "video", at: v.at, title: "Watched a video", detail: v.title });
  for (const e of enrollments) events.push({ kind: "purchase", at: new Date(e.created_at), title: e.status === "refunded" ? "Purchase (refunded)" : "Purchase", detail: `${e.course} · ${e.source === "appx" ? "Appx" : e.source === "checkout" ? "checkout" : "recorded by hand"}`, amount: Number(e.amount || 0) });
  for (const m of mails) events.push({ kind: "email", at: new Date(m.sent_at ?? m.created_at), title: m.status === "sent" ? (m.clicked_at ? "Email clicked" : m.opened_at ? "Email opened" : "Email sent") : `Email ${String(m.status)}`, detail: m.subject });
  for (const c of callRows) events.push({ kind: "call", at: c.at, title: `Call: ${OUTCOME_LABEL[c.outcome]}`, detail: [c.courseId ? courseName.get(c.courseId) : null, c.note, c.userName && `by ${c.userName}`].filter(Boolean).join(" · ") || undefined });
  const present = kindsPresent(events), kind = kindParam(sp.kind);
  const shownEvents = kind ? events.filter((e) => e.kind === kind) : events;
  const days = byDay(shownEvents, tz);
  const base = `/${slug}/leads/${lead.id}`;

  // Buying intent and course interest (lib/intent: one hot line everywhere).
  const score = scores.get(Number(lead.id)) ?? 0;
  const sigBy = new Map<number, { counts: Partial<Record<SignalKind, number>>; last: Date }>();
  for (const s of signals) {
    if (s.course_id == null) continue;
    const k = Number(s.course_id), g = sigBy.get(k) ?? { counts: {}, last: new Date(s.created_at) };
    g.counts[s.kind as SignalKind] = (g.counts[s.kind as SignalKind] ?? 0) + 1;
    sigBy.set(k, g);
  }
  const interest = [...new Set([...[...perCourse.keys()].filter((k): k is number => k != null), ...paidIds, ...sigBy.keys()])]
    .map((cid) => ({ cid, name: courseName.get(cid) ?? "Course", score: perCourse.get(cid) ?? 0, bought: paidIds.has(cid), sig: sigBy.get(cid) }))
    .sort((a, b) => Number(a.bought) - Number(b.bought) || b.score - a.score);
  const topId = topCourse(perCourse, [...paidIds]), top = interest.find((c) => c.cid === topId);
  const maxScore = Math.max(30, ...interest.map((c) => c.score));
  const lastActive = [signals[0]?.created_at, acts.find((a) => String(a.type).startsWith("appx."))?.created_at, enrollments[0]?.created_at].filter(Boolean).map((d) => new Date(d)).sort((a, b) => +b - +a)[0] ?? null;
  const nVideos = videos.length, nDemos = events.filter((e) => e.kind === "demo").length;
  const sent = mails.filter((m) => m.status === "sent").length, opened = mails.filter((m) => m.opened_at).length;
  const wa = waLink(lead.phone);

  return (
    <>
      <Link href={`/${slug}/leads`} className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All leads</Link>
      <PageHeader icon={<UserRoundIcon />} tone="blue" title={lead.name || lead.email} desc={[lead.email, lead.phone, `Signed up ${fmtDate(lead.created_at, tz)}`].filter(Boolean).join(" · ")}>
        <Badge tone={paid.length ? "green" : "gray"}>{paid.length ? "Paid" : "Unpaid"}</Badge>
        <Badge>{lead.status}</Badge>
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
        {canEdit && <ActionButton action={deleteLead.bind(null, slug)} fields={{ id: lead.id }} confirm="Delete this student completely: enrollments (revenue), emails and history are removed too. This cannot be undone. Opt-out records are kept." className="btn-danger"><Trash2 className="h-3.5 w-3.5" />Delete</ActionButton>}
      </PageHeader>

      <section className="card mb-3 grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 sm:grid-cols-3 lg:grid-cols-5 max-[479px]:px-3.5" aria-label="Student summary">
        <Kpi label="Total revenue" value={<span className="text-green-700">{money(revenue)}</span>} sub={`${paid.length} purchase${paid.length === 1 ? "" : "s"}`} />
        <Kpi label="Activities" value={events.filter((e) => e.kind !== "other").length} sub={`${nVideos} video${nVideos === 1 ? "" : "s"} · ${nDemos} demo${nDemos === 1 ? "" : "s"}`} />
        <Kpi label="Last active" value={<span className={lastActive && +now - +lastActive < 864e5 ? "text-amber-700" : undefined}>{agoText(lastActive, now)}</span>} sub={lastActive ? fmtDate(lastActive, tz, true) : "No activity yet"} />
        <Kpi label="First paid" value={firstPaid ? fmtDate(firstPaid, tz) : "—"} sub={firstPaid ? fmtDate(firstPaid, tz, true).split(", ").pop() : "Not paid yet"} />
        <Kpi label="Emails sent" value={sent} sub={`${opened} opened`} />
      </section>

      <div className="grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3 max-lg:order-3 lg:row-span-2 xl:row-span-1">
          <Card title="Course interest" sub={`Intent score per course, halves every ${w.halfLifeDays} day${w.halfLifeDays === 1 ? "" : "s"}`} icon={<Flame />}>
            {interest.length === 0 ? <p className="text-sm text-mute">No course interest yet. It shows when the student watches videos, books a demo or reaches checkout.</p> : (
              <ul className="space-y-3">
                {interest.map((c) => (
                  <li key={c.cid}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-semibold text-ink" title={c.name}>{c.name}</span>
                      {c.bought ? <Badge tone="green">purchased</Badge> : <b className="tabular-nums" style={{ color: heatColor(c.score) === "#94a3b8" ? undefined : heatColor(c.score) }}>{c.score.toFixed(1)}</b>}
                    </div>
                    {!c.bought && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-label={`${c.name} interest`} aria-valuenow={c.score} aria-valuemin={0} aria-valuemax={maxScore}><div className="h-full rounded-full" style={{ width: `${Math.max(2, (c.score / maxScore) * 100)}%`, background: heatColor(c.score) }} /></div>}
                    <div className="mt-0.5 text-xs text-mute">{[...didChips(c.sig?.counts ?? {}), c.sig ? `last ${agoText(c.sig.last, now)}` : null].filter(Boolean).join(" · ") || "Bought"}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Details" icon={<UserRoundIcon />}>
            <ActionForm action={saveLead.bind(null, slug)} className="space-y-2.5">
              <input type="hidden" name="id" value={lead.id} />
              <Field label="Name" name="name" defaultValue={lead.name} disabled={!canEdit} maxLength={120} />
              <Field label="Phone" name="phone" defaultValue={lead.phone ?? ""} disabled={!canEdit} maxLength={30} />
              <Select label="Course interest" name="course_id" blank="None" defaultValue={lead.course_id ?? ""} disabled={!canEdit} options={opts(courses)} />
              <Select label="Status" name="status" defaultValue={lead.status} disabled={!canEdit} options={LEAD_STATUSES} />
              <Field label="Tags" name="tags" defaultValue={lead.tags} disabled={!canEdit} hint="Comma separated" />
              {canEdit && <Submit>Save changes</Submit>}
            </ActionForm>
          </Card>
          <Card title="Consent and source">
            <dl className="grid grid-cols-[92px_1fr] gap-y-1.5 text-sm">
              <dt className="text-mute">Email</dt><dd>{lead.bounced_at ? <Badge tone="red">bounced</Badge> : lead.unsubscribed_at ? <Badge tone="orange">unsubscribed {fmtDate(lead.unsubscribed_at, tz)}</Badge> : lead.consent ? <Badge tone="green">consented</Badge> : <Badge tone="gray">no consent</Badge>}</dd>
              <dt className="text-mute">Recorded</dt><dd>{lead.consent_at ? `${fmtDate(lead.consent_at, tz, true)}` : "—"}</dd>
              <dt className="text-mute">Wording</dt><dd className="break-words">{lead.consent_text ?? "—"}</dd>
              <dt className="text-mute">Source</dt><dd>{sentence(lead.source)}</dd>
              {Object.entries(utm).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k.replace("utm_", "UTM ")}</dt><dd className="break-all">{v}</dd></div>)}
              <dt className="text-mute">Added</dt><dd>{fmtDate(lead.created_at, tz, true)}</dd>
            </dl>
          </Card>
          {(enrollments.length > 0 || runs.length > 0) && (
            <Card title="Enrollments and automations">
              <ul className="space-y-1.5 text-sm">
                {enrollments.map((e, i) => <li key={`e${i}`} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate" title={`${e.course} · ${fmtDate(e.created_at, tz)}`}><b className="text-ink">{e.course}</b> · {money(Number(e.amount))}</span>{e.status === "refunded" ? <Badge tone="red">refunded</Badge> : <Badge tone={e.source === "manual" ? "blue" : "green"}>{e.source === "appx" ? "Appx purchase" : e.source === "checkout" ? "verified checkout" : "manual"}</Badge>}</li>)}
                {runs.map((r, i) => <li key={`r${i}`} className="flex justify-between gap-2"><span className="min-w-0 truncate" title={r.note ?? ""}>{r.name}{r.note ? ` · ${r.note}` : ""}</span><Badge>{r.status}</Badge></li>)}
              </ul>
            </Card>
          )}
        </div>

        <Card title="Activity" sub={`${events.length} total`} className="min-w-0 max-lg:order-2">
          {present.length > 0 && (
            <Tabs size="sm" label="Activity kinds" className="mb-3 flex-wrap" active={kind ?? "all"} items={[{ key: "all", href: base, label: <>All <b>{events.length}</b></> }, ...present.map((p) => ({ key: p.kind, href: `${base}?kind=${p.kind}`, label: <>{KIND_LABEL[p.kind]} <b>{p.n}</b></> }))]} />
          )}
          {canEdit && (
            <ActionForm action={addNote.bind(null, slug)} reset className="mb-3 space-y-2">
              <input type="hidden" name="id" value={lead.id} />
              <Area label="Add a note" name="note" rows={2} maxLength={400} placeholder="Called, asked to ring back on Friday" />
              <Submit className="btn btn-sm">Add note</Submit>
            </ActionForm>
          )}
          {days.length === 0 ? <Empty title={kind ? `No ${KIND_LABEL[kind].toLowerCase()} yet` : "No categorized activities yet"} /> : (
            <div className="space-y-4">
              {days.map((d) => (
                <section key={d.day}>
                  <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-mute">{fmtDate(d.events[0].at, tz)}</h3>
                  <ol className="divide-y divide-line">
                    {d.events.map((e, i) => {
                      const I = KIND_ICON[e.kind];
                      return (
                        <li key={i} className="grid grid-cols-[62px_28px_minmax(0,1fr)_auto] items-start gap-2 py-2 text-sm">
                          <span className="pt-1 text-xs text-mute">{new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(e.at).toUpperCase()}</span>
                          <span className={cx("flex h-7 w-7 items-center justify-center rounded-lg", KIND_TONE[e.kind])}><I className="h-3.5 w-3.5" /></span>
                          <span className="min-w-0"><b className="block text-ink">{e.title}</b>{e.detail && <span className="block break-words text-xs text-mute">{e.detail}</span>}</span>
                          {e.amount ? <b className="pt-1 text-sm text-green-700 tabular-nums">{money(e.amount)}</b> : <span />}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </Card>

        <div className="min-w-0 space-y-3 max-lg:order-1 lg:col-start-2 xl:col-start-3 xl:row-start-1">
          <Card title="Buying intent" icon={<Sparkles />} info={<><p>Points for what the student did in your app, halved every {w.halfLifeDays} days, so recent activity counts most.</p><p className="mt-1"><HeatLegend /></p></>}>
            <div className="flex items-center gap-3">
              <ScoreRing score={score} size={72} label />
              <div className="min-w-0">
                <div className="text-base font-extrabold text-ink">{heatWord(score)}</div>
                {top ? <Link href={`/${slug}/hot-leads?lead=${lead.id}`} className="line-clamp-2 text-sm font-semibold text-brand hover:underline">{top.name}</Link> : <div className="text-sm text-mute">No course yet</div>}
                <div className="text-xs text-mute">{didChips(Object.fromEntries(["video", "demo", "test", "cancelled", "contact"].map((k) => [k, signals.filter((s) => s.kind === k).length]))).join(" · ") || "No signals yet"}</div>
              </div>
            </div>
          </Card>
          <Card title="Videos watched" icon={<CirclePlay />} sub={`${nVideos} in total`}>
            {videos.length === 0 ? <p className="text-sm text-mute">No videos watched yet.</p> : (
              <ul className="space-y-1.5 text-sm">
                {videos.slice(0, 6).map((v, i) => <li key={i} className="flex justify-between gap-2"><span className="min-w-0 truncate text-ink" title={v.title}>{v.title}</span><span className="shrink-0 text-xs text-mute">{agoText(v.at, now)}</span></li>)}
                {videos.length > 6 && <li><Link href={`${base}?kind=video`} className="text-xs font-semibold text-brand">See all {videos.length}</Link></li>}
              </ul>
            )}
          </Card>
          <Card title="WhatsApp" icon={<MessageCircle />}>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
              <dt className="text-mute">WhatsApp number</dt><dd className="font-semibold">{wa ? "Yes" : "No"}</dd>
              <dt className="text-mute">Messages</dt><dd className="text-mute">No message sent yet</dd>
              <dt className="text-mute">Last reply</dt><dd className="text-mute">—</dd>
            </dl>
            {(lead.phone || wa) && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {lead.phone && <a href={`tel:${lead.phone}`} className="btn btn-sm justify-center"><Phone className="h-3.5 w-3.5" />Call</a>}
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn btn-sm justify-center"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
              </div>
            )}
          </Card>
          <CallCard slug={slug} leadId={Number(lead.id)} courseId={top?.cid ?? null} calls={callRows} tz={tz} canEdit={canEdit} />
          {signals.length > 0 && <p className="px-1 text-xs text-mute">Latest signal: {SIGNAL_LABEL[signals[0].kind as SignalKind] ?? signals[0].kind}, {agoText(new Date(signals[0].created_at), now)}.</p>}
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold text-mute">{label}</div>
      <div className="truncate text-xl font-extrabold leading-tight text-ink tabular-nums">{value}</div>
      {sub && <div className="truncate text-xs text-mute">{sub}</div>}
    </div>
  );
}
