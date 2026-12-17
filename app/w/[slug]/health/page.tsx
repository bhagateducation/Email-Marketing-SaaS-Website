import Link from "next/link";
import { Database, HeartPulse, Mail, Receipt, Webhook, Workflow } from "lucide-react";
import { AutoRefresh } from "@/components/client";
import { Badge, Card, PageHeader } from "@/components/ui";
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
const number = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 1 });
function Metric({ label, value, state }: { label: string; value: string; state?: Check }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
    <dt className="text-mute">{label}</dt>
    <dd className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 text-right font-semibold text-ink tabular-nums">{value}{state && <Badge tone={tone[state]}>{state}</Badge>}</dd>
  </div>;
}

export default async function Health({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { id, timezone: tz } = ctx.ws;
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
      (SELECT MAX(sent_at) FROM messages WHERE workspace_id=? AND status='sent') last_send,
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
    <AutoRefresh minutes={1} />
    <PageHeader title="Health" icon={<HeartPulse />} desc="Webhook activity, email delivery and background jobs. Updates every minute.">
      <Link className="btn" href={`/${slug}/integrations`}>Integrations</Link>
    </PageHeader>
    <section className="card mb-3 flex flex-wrap items-center gap-2 px-4 py-3" aria-label="Health summary">
      {states.map((state) => <Badge key={state} tone={tone[state]}>{`${checks.filter((s) => s === state).length} ${state}`}</Badge>)}
      <span className="ml-auto text-xs text-mute">Checked {at(now)}</span>
    </section>
    <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Card title="Appx webhooks" icon={<Webhook />} pad={false} sub="Last 24 hours compared with the previous seven days."
        actions={<Link className="btn btn-sm" href={`/${slug}/integrations/appx`}>Setup</Link>}>
        <ul className="divide-y divide-line">
          {ordered.map(({ event, last, lastBad, state, detail, received, priorWeek }) =>
            <li key={event} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
              <div className="min-w-0">
                <Link prefetch={false} href={`/${slug}/integrations/appx?event=${event}#appx-log`} className="font-semibold text-ink hover:text-brand hover:underline">{APPX_EVENTS[event].label}</Link>
                <p className="mt-0.5 text-xs text-mute">{lastBad && (!last || lastBad > last) ? `Rejected ${at(lastBad)}` : at(last)}</p>
                {(state === "Down" || state === "Warning") && <p className="mt-0.5 text-xs text-ink">{detail}</p>}
              </div>
              <div className="ml-auto flex items-center gap-3">
                <div className="text-right tabular-nums"><strong>{number(received)}</strong> in 24h<p className="text-xs text-mute">{number(priorWeek / 7)} avg/day</p></div>
                <span className="min-w-16 text-right"><Badge tone={tone[state]}>{state}</Badge></span>
              </div>
            </li>)}
        </ul>
        <p className="border-t border-line px-4 py-3 text-xs text-mute">Video counts use the last view per student and video across receivers. Successful views appear on student profiles. Counts exclude duplicate deliveries.</p>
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
