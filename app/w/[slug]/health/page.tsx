import { Suspense } from "react";
import Link from "@/components/panel-link";
import { CircleCheck, CirclePause, CircleX, Database, HeartPulse, Mail, Receipt, TriangleAlert, Webhook, Workflow } from "@/components/ico";
import { AutoRefresh } from "@/components/client";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { wsPage } from "@/lib/auth";
import { one } from "@/lib/db";
import { APPX_EVENTS } from "@/lib/appx-map";
import { failureCheck, type Check } from "@/lib/appx-health";
import { integrationOverview } from "@/lib/integration-status";
import { readScoring } from "@/lib/intent";
import { activeHalt, fmtDate, readMailPrefs } from "@/lib/pure";
import { mailNumbers } from "@/lib/reports";
import { effectivePerMinute, readSendingPolicy, sendingDecision } from "@/lib/sending-policy";

export const metadata = { title: "Health" };
const tone = { Down: "red", Warning: "amber", OK: "green", Waiting: "gray" } as const;
const indicator = { Down: CircleX, Warning: TriangleAlert, OK: CircleCheck, Waiting: CirclePause };
const number = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 1 });
function Metric({ label, value, state }: { label: string; value: string; state?: Check }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-[13px] first:pt-0 last:pb-0">
    <dt className="text-copy">{label}</dt>
    <dd className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 text-right font-semibold text-ink tabular-nums">{value}{state && <Badge tone={tone[state]}>{state}</Badge>}</dd>
  </div>;
}

export default async function Health({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { id, timezone: tz } = ctx.ws;
  return <>
    <AutoRefresh minutes={1} />
    <PageHeader title="Health" icon={<HeartPulse />} desc={"Workspace health and delivery status · " + tz}>
      <Link className="btn" href={`/${slug}/integrations`}>Integrations</Link>
    </PageHeader>
    <Suspense fallback={<div role="status" className="card p-4 text-sm text-mute">Checking workspace health…</div>}>
      <HealthDetails slug={slug} ctx={ctx} id={id} tz={tz} />
    </Suspense>
  </>;
}

async function HealthDetails({ slug, ctx, id, tz }: { slug: string; ctx: Awaited<ReturnType<typeof wsPage>>; id: number; tz: string }) {
  const now = new Date(), from = new Date(+now - 864e5);
  const policy = readSendingPolicy(ctx.ws.mailprefs);
  const scoring = readScoring(ctx.ws.scoring);
  const { day, dayStart } = sendingDecision(policy, tz, 0, now);
  const [overview, mail, info, sales] = await Promise.all([
    integrationOverview(ctx.ws),
    mailNumbers(id, { from }),
    one(`SELECT
      (SELECT reset_at - INTERVAL 55 SECOND FROM rate_limits WHERE k='periodic') heartbeat,
      (SELECT COUNT(*) FROM leads WHERE workspace_id=?) students,
      (SELECT COUNT(*) FROM courses WHERE workspace_id=? AND active=1) courses,
      (SELECT COUNT(*) FROM workflows WHERE workspace_id=? AND status='active') workflows,
      (SELECT sent_at FROM messages WHERE workspace_id=? AND status='sent' AND sent_at IS NOT NULL ORDER BY sent_at DESC LIMIT 1) last_send,
      (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status IN ('queued','sending')) pending,
      COALESCE((SELECT used FROM email_send_days WHERE workspace_id=? AND day=?),
        (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND sent_at>=?)) used`,
      [id, id, id, id, id, id, day, id, dayStart]),
    ctx.can("reports.view") ? one(`SELECT SUM(created_at >= ?) today, SUM(created_at >= ?) recent,
      SUM(created_at >= ? AND campaign_id IS NOT NULL) attributed
      FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ?`,
      [dayStart, from, from, id, new Date(Math.min(+dayStart, +from))]) : null,
  ]);
  const { events, status } = overview;
  const mailbox = status.find((s) => s.key === "email")!;
  const send = sendingDecision(policy, tz, Number(info?.used ?? 0), now);
  const halt = activeHalt(readMailPrefs(ctx.ws.mailprefs).halt);
  const runner: Check = !info?.heartbeat || +now - +info.heartbeat >= 300000 ? "Down" : "OK";
  const failures = failureCheck(mail.sent, mail.failed);
  const configured: Check = mailbox.state === "connected" ? "OK" : "Waiting";
  const checks = [...events.map((e) => e.state), runner, failures, configured];
  const states = Object.keys(tone) as Check[];
  const ordered = [...events].sort((a, b) => states.indexOf(a.state) - states.indexOf(b.state));
  const at = (date: Date | null) => date ? fmtDate(date, tz, true) : "No activity yet";
  return <>
    <section className="metric-grid mb-3" aria-label="Health summary">
      {states.map((state) => {
        const Icon = indicator[state];
        return <Stat key={state} label={state === "OK" ? "Healthy" : state} value={checks.filter((s) => s === state).length} icon={<Icon />} tone={tone[state]} />;
      })}
    </section>
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Card title="AppX webhooks" icon={<Webhook />} pad={false} sub="Last 24 hours and the prior seven-day average."
        actions={<Link className="btn btn-sm" href={`/${slug}/integrations/appx`}>Setup</Link>}>
        <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_4rem_4rem_5rem] items-center gap-2 border-b border-line bg-page px-4 py-2 text-right text-xs font-semibold text-mute sm:grid">
          <span className="text-left">Event</span><span>24h</span><span>Avg/day</span><span>Status</span>
        </div>
        <ul className="divide-y divide-line">
          {ordered.map(({ event, last, lastBad, state, detail, received, priorWeek }) =>
            <li key={event} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2 text-[13px] hover:bg-page sm:grid-cols-[minmax(0,1fr)_4rem_4rem_5rem]">
              <div className="min-w-0">
                <Link prefetch={false} href={`/${slug}/integrations/appx?event=${event}#appx-log`} className="font-semibold text-ink hover:text-brand hover:underline">{APPX_EVENTS[event].label}</Link>
                <p className="mt-0.5 text-xs text-mute">{lastBad && (!last || lastBad > last) ? `Rejected ${at(lastBad)}` : at(last)}</p>
                {(state === "Down" || state === "Warning") && <p className="mt-0.5 text-xs text-copy">{detail}</p>}
              </div>
              <div className="col-span-2 flex gap-3 text-xs tabular-nums sm:contents sm:text-[13px]">
                <span className="font-semibold text-ink sm:text-right">{number(received)}<span className="sm:sr-only"> in 24h</span></span>
                <span className="text-mute sm:text-right">{number(priorWeek / 7)}<span className="sm:sr-only"> avg/day</span></span>
              </div>
              <span className="col-start-2 row-start-1 text-right sm:col-start-auto sm:row-start-auto"><Badge tone={tone[state]}>{state}</Badge></span>
            </li>)}
        </ul>
        <p className="border-t border-line px-4 py-3 text-xs text-mute">Counts exclude duplicates. Videos use the last watch per student and video across receivers.</p>
      </Card>
      <div className="grid min-w-0 gap-3">
        <Card title="Email delivery" icon={<Mail />} sub="Messages created in the last 24 hours." actions={<Link className="btn btn-sm" href={`/${slug}/integrations/email`}>Mailbox</Link>}>
          <dl className="divide-y divide-line">
            <Metric label="Sending account" value={configured === "OK" ? "Configured" : "Setup required"} state={configured} />
            <Metric label="Sent" value={number(mail.sent)} />
            <Metric label="Failed or bounced" value={`${number(mail.failed)} · ${number(mail.failed * 100 / (mail.sent + mail.failed || 1))}%`} state={failures} />
            <Metric label="Opened / clicked" value={`${number(mail.opened)} / ${number(mail.clicked)}`} />
            <Metric label="Currently queued or sending" value={number(info?.pending)} />
            <Metric label="Last sent" value={at(info?.last_send)} />
          </dl>
        </Card>
        <Card title="Worker, rules and limits" icon={<Workflow />}>
          <dl className="divide-y divide-line">
            <Metric label="Worker heartbeat" value={at(info?.heartbeat)} state={runner} />
            <Metric label="Active workflows" value={number(info?.workflows)} />
            <Metric label="Lead score half-life" value={`${scoring.halfLife} ${scoring.halfLife === 1 ? "day" : "days"}`} />
            <Metric label="Sending schedule" value={halt ? halt.mode === "pause" ? "Paused" : "Stopped" : send.allowed ? "Open" : `Resumes ${at(send.resumeAt)}`} />
            <Metric label="Daily slots used" value={`${number(send.used)} / ${policy.dailyLimit ? number(policy.dailyLimit) : "Unlimited"}`} />
            <Metric label="Rate limit" value={`${number(effectivePerMinute(policy))} emails/min`} />
          </dl>
        </Card>
        {sales && <Card title="Purchases" icon={<Receipt />} sub="Active enrollments across all sources.">
          <dl className="divide-y divide-line">
            <Metric label="Today" value={number(sales.today)} />
            <Metric label="Last 24 hours" value={number(sales.recent)} />
            <Metric label="Linked to campaigns in 24 hours" value={number(sales.attributed)} />
          </dl>
        </Card>}
        <Card title="Workspace" icon={<Database />}>
          <dl className="divide-y divide-line">
            <Metric label="Students" value={number(info?.students)} />
            <Metric label="Active courses" value={number(info?.courses)} />
            <Metric label="Time zone" value={tz} />
          </dl>
        </Card>
        <details className="card px-4 py-3 text-[13px]">
          <summary className="cursor-pointer font-semibold text-ink">How alerts work</summary>
          <p className="mt-2">Down flags a rejected delivery or a gap of 3 hours for regular events, 6 for tests and 24 for cancelled payments. Low traffic can also cause a gap. Waiting means there is no history yet.</p>
          <p className="mt-2">Warnings flag recent rejections or activity below 40% of the daily average. Email failure rates trigger a warning at 3% and Down at 10%. The worker is Down if its heartbeat is missing or at least 5 minutes old.</p>
        </details>
      </div>
    </div>
  </>;
}
