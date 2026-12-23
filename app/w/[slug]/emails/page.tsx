import { Suspense } from "react";
import Link from "@/components/panel-link";
import { redirect } from "next/navigation";
import { readScope } from "@/lib/scope";
import { leadKindSql } from "@/lib/pure";
import { LabelIcon } from "@/components/icons";
import { Activity, BarChart3, Crosshair, Radio, Palette } from "@/components/ico";
import { SendProgress } from "@/components/send-progress";
import { EmailNav } from "@/components/email-nav";
import { EmailDesignCards } from "@/components/email-design";
import { audienceCounts, nextAudience } from "@/lib/audience-counts";
import { emailAudience } from "@/app/actions/email";
import { ActionButton, FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { listDefault, spanOf, spanParams } from "@/lib/range";
import { Plus, Archive, ArchiveRestore, MailX, Trash2, BadgeIndianRupee, Bot, CalendarClock, CircleX, Clock, Eye, Gauge, Inbox, Mail, MailCheck, Megaphone, MousePointerClick, Search, Settings2, ShieldAlert, ShoppingCart } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { memo, memoTime } from "@/lib/memo";
import { money, period } from "@/lib/billing";
import { mailNumbers, mailTimeline } from "@/lib/reports";
import { emailAdvice } from "@/lib/email-advice";
import { EmailCharts, NextSteps } from "@/components/email-insights";
import { fmtDate, readMailPrefs, zoneOffsetSql, hour12 } from "@/lib/pure";
import { Badge, Card, Check, Empty, Meter, PageHeader, Stat, Table, Note } from "@/components/ui";
import { AreaChart } from "@/components/charts";
import { ActionForm, Modal, MoreMenu, SentEmail, Submit } from "@/components/client";
import { sendProgress, viewMessage } from "@/app/actions/progress";
import { saveMailPrefs, saveSendingPolicy } from "@/app/actions/email";
import { bulkEmails, sendControl } from "@/app/actions/sendcontrol";
import { Tick } from "@/components/tick";
import { DeliveryRecovery } from "@/components/delivery-recovery";
import { ARCHIVED, RETRYABLE } from "@/lib/delivery-recovery";
import { DELETE_ASK, deliveryUnknown } from "@/lib/bounce-parse";
import { sendingStatus } from "@/lib/sending-engine";
import { defaultPerMinute, MAX_PER_MINUTE } from "@/lib/sending-policy";
import { BOUGHT_AFTER_CLICK, clickSales } from "@/lib/email-sales";

export const metadata = { title: "Email Marketing" };
const PER = 50;
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%
const TABS = ["live", "target", "log", "settings", "design"];
// Each tab of this page belongs to one place in the Email menu: its title, line and icon.
const HEAD: Record<string, [string, string, React.ReactNode]> = {
  live: ["Email sending", "Switch sending on or off, see what is going out now, and what it brought in.", <Mail key="i" />],
  target: ["Who to email", "Every audience you can email, ranked by the sales one email is likely to bring.", <Crosshair key="i" />],
  log: ["Every email", "Each email sent, with its status, opens, clicks and the sale after it.", <Inbox key="i" />],
  settings: ["Email settings", "Daily quota, sending hours and your daily report.", <Settings2 key="i" />],
  design: ["Email design", "Header, colours, signature and footer of every email, with a live preview.", <Palette key="i" />],
};
const STATUS: Record<string, [string, string]> = { sent: ["Delivered", "green"], queued: ["Waiting", "blue"], paused: ["On hold", "orange"], sending: ["Sending", "blue"], failed: ["Failed", "red"], bounced: ["Bounced", "red"], skipped: ["Not sent", "gray"] };
export default async function Emails({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "campaigns.manage");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/emails`;
  // Old links to the "Automatic emails" and "Campaign emails" tabs now open Every email with the type filter set.
  // The old Delivery report is part of Email reports now.
  if ((sp.tab === "report" || sp.tab === "overview") && ctx.can("reports.view")) redirect(`/${slug}/reports?${new URLSearchParams({ ...(sp.range ? { range: sp.range } : {}), ...(sp.kind ? { kind: sp.kind } : {}) })}`);
  const tab = TABS.includes(sp.tab) ? sp.tab : sp.tab === "auto" || sp.tab === "campaign" ? "log" : "live"; // the Email Marketing menu opens on the live dashboard
  const kind = sp.kind === "campaign" || sp.kind === "auto" ? sp.kind : sp.tab === "auto" || sp.tab === "campaign" ? sp.tab : "";
  const span = spanOf(sp, tz, tab === "live" ? "today" : listDefault(sp)); // date filter of the Live dashboard and the Email logs; none = all time
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ tab, q: sp.q ?? "", status: sp.status ?? "", kind, ...spanParams(span), ...x }).filter(([, v]) => v)).toString();
  return (
    <>
      <PageHeader title={HEAD[tab][0]} icon={HEAD[tab][2]} tone="violet" desc={HEAD[tab][1]}>
        {tab === "log" && <DateRange href={base} span={span} all keep={{ tab, q: sp.q, status: sp.status, kind }} />}
        {tab === "target" && <FilterMenu bare />}
        {tab === "live" && <Link href={`${base}?tab=target`} className="btn"><Crosshair className="h-3.5 w-3.5" />Who to email</Link>}
        {(tab === "live" || tab === "target") && <Link href={`/${slug}/campaigns?new=1`} className="btn-primary"><Plus className="h-3.5 w-3.5" />New campaign</Link>}
      </PageHeader>
      <EmailNav slug={slug} can={ctx.can} {...({ live: { section: "home" }, target: { section: "campaigns", current: "target" }, log: { section: "reports", current: "log" }, settings: { section: "settings", current: "delivery" }, design: { section: "settings", current: "design" } } as const)[tab as "live"]} />
      {tab === "design" && (ctx.can("settings.manage") ? <EmailDesignCards slug={slug} ws={ctx.ws} brand={ctx.brand} /> : <Empty title="Only people who manage settings can change the email design" />)}
      <Suspense fallback={<Card title="Email activity"><p role="status" className="text-sm text-mute">Loading email activity…</p></Card>}>
        <EmailContent slug={slug} ctx={ctx} sp={sp} tab={tab} kind={kind} span={span} qs={qs} />
      </Suspense>
    </>
  );
}

async function EmailContent({ slug, ctx, sp, tab, kind, span, qs }: {
  slug: string; ctx: Awaited<ReturnType<typeof wsPage>>; sp: Record<string, string>; tab: string; kind: string; span: ReturnType<typeof spanOf>; qs: (x: Record<string, string>) => string;
}) {
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/emails`;
  const prefs = readMailPrefs(ctx.ws.mailprefs);
  const [sending, scope] = await Promise.all([
    tab === "settings" ? sendingStatus(id) : null,
    readScope(),
  ]);
  const mScope = scope && leadKindSql(scope) ? `EXISTS (SELECT 1 FROM leads kl WHERE kl.id=m.lead_id AND kl.workspace_id=m.workspace_id AND ${leadKindSql(scope, "kl")})` : "";
  // The tiles above the Live dashboard and the Email logs: all six follow the same period, email type and product type.
  const mailSql = `${mScope ? ` AND ${mScope}` : ""}${kind === "campaign" ? " AND m.campaign_id IS NOT NULL" : kind === "auto" ? " AND m.run_id IS NOT NULL" : ""}`;
  const logHref = (status: string) => `${base}?${new URLSearchParams({ tab: "log", status, ...(kind ? { kind } : {}), ...spanParams(span) })}`;

  if (tab === "live") return <LiveEmailContent slug={slug} id={id} tz={tz} span={span} kind={kind} mailSql={mailSql} logHref={logHref} />;
  const numbers = tab === "log" ? Promise.all([
    memo(`et|${id}|${mailSql}|${memoTime(span?.from)}|${memoTime(span?.to)}`, 15_000, () => mailNumbers(id, span, mailSql)),
    clickSales(id, { from: span?.from, to: span?.to, mail: mailSql }),
  ]) : null;

  let body: React.ReactNode = null;
  if (tab === "target") {
    // Expected sales from one email = students who can be emailed × how likely that audience is to buy × average order.
    const LIKELY: Record<string, number> = { cancelled_not_bought: 0.2, hot_score_not_bought: 0.15, hot_not_bought: 0.15, demo_not_bought: 0.1, high_score_not_bought: 0.08,
      lapsed_buyers: 0.06, test_takers_not_bought: 0.05, signup_not_bought: 0.04, buyers: 0.03, low_score: 0.03, test_takers: 0.03, app_users: 0.02, never_bought: 0.02, refunded: 0.005 };
    const PRIORITY: Record<string, string> = { cancelled_not_bought: "Today", hot_score_not_bought: "Today", hot_not_bought: "Today", demo_not_bought: "Within 24 hours", high_score_not_bought: "This week", lapsed_buyers: "This week" };
    const avgOrder = Number((await one("SELECT COALESCE(AVG(amount),0) a FROM enrollments WHERE workspace_id=? AND status='active' AND amount > 0 AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY)", [id]))?.a ?? 0);
    const offset = zoneOffsetSql(tz, "created_at", new Date(Date.now() - 91 * 86400000), new Date());
    const peak = await one(`SELECT DAYOFWEEK(CONVERT_TZ(created_at, '+00:00', ${offset})) wd, HOUR(CONVERT_TZ(created_at, '+00:00', ${offset})) h, COUNT(*) n FROM inbound_events WHERE workspace_id=? AND source='appx' AND event='purchase' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY) GROUP BY wd, h ORDER BY n DESC LIMIT 1`, [id]);
    const best = peak ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(peak.wd) - 1]} ${hour12(Number(peak.h) + 23)}` : "Evenings";
    // Every category that can be emailed, counted side by side.
    const rows = (await audienceCounts(id)).map((r) => ({ ...r, value: Math.round(r.mailable * (LIKELY[r.key] ?? 0.02) * avgOrder) }));
    rows.sort((a, b) => b.value - a.value);
    body = (
      <Card title="Who to email next" icon={<Crosshair />} pad={false} sub={`Ranked by expected sales · average order ${money(Math.round(avgOrder))} · best send time ${best}`}
        info={<><p>Every audience the panel builds from your app, ranked by how much one email to it is likely to bring in.</p><ul><li><b>Expected sales</b> = students who can be emailed × how likely that group is to buy × your average order.</li><li><b>Emailed in last 3 days</b>: give these students a break, or send a different message.</li><li>“Draft email” opens a ready campaign; nothing sends until you press Send.</li></ul></>}>
        <Table head={["Audience", "When", "Students", "Can email", "Emailed in last 3 days", "Expected sales", ""]}>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="max-w-[300px]"><div className="break-words font-semibold text-ink">{r.def.label}</div><div className="break-words text-[11.5px] text-mute">{r.def.desc}</div></td>
              <td>{PRIORITY[r.key] ? <Badge tone={PRIORITY[r.key] === "Today" ? "red" : "orange"}>{PRIORITY[r.key]}</Badge> : <Badge tone="gray">When ready</Badge>}</td>
              <td className="tabular-nums">{n(r.total)}</td><td className="tabular-nums font-semibold text-ink">{n(r.mailable)}</td>
              <td className="tabular-nums">{r.recent ? <span className="text-amber-700">{n(r.recent)}</span> : "0"}</td>
              <td className="tabular-nums font-semibold text-emerald-700">{money(r.value)}</td>
              <td className="text-right">{r.mailable > 0 && <ActionButton action={emailAudience.bind(null, slug)} fields={{ audience: r.key }} className="btn-primary btn-sm">Draft email</ActionButton>}</td>
            </tr>
          ))}
        </Table>
      </Card>
    );
  } else if (tab === "settings") {
    body = (
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Sending controls" icon={<Gauge />}>
          <div role="status" className={`mb-3 rounded-xl p-3 text-[12.5px] ${sending!.allowed ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
            <b>{sending!.allowed ? "Engine ready" : sending!.reason === "quota" ? "Engine sleeping — daily quota reached" : "Engine sleeping — outside sending hours"}</b>
            <p className="mt-1">{n(sending!.used)} attempts today · {sending!.policy.dailyLimit ? `${n(sending!.policy.dailyLimit)} daily quota` : "Unlimited daily quota"}</p>
            {!sending!.allowed && <p className="mt-1">Automatically resumes {fmtDate(sending!.resumeAt, tz, true)} ({tz}).</p>}
          </div>
          <ActionForm action={saveSendingPolicy.bind(null, slug)} className="space-y-3">
            <fieldset disabled={!ctx.can("settings.manage")} className="space-y-3 disabled:opacity-70">
              <div><label className="block"><span className="label">Daily email quota</span><input name="daily_limit" type="number" min={0} step={1} required defaultValue={sending!.policy.dailyLimit} aria-describedby="daily-quota-help" className="input" /></label><p id="daily-quota-help" className="hint">0 = unlimited. Applies to campaigns, automations, test emails and Send now. Each SMTP attempt counts, including rejected or uncertain deliveries.</p></div>
              <div><label className="block"><span className="label">Emails per minute</span><input name="per_minute" type="number" min={0} max={MAX_PER_MINUTE} step={1} defaultValue={sending!.policy.perMinute} aria-describedby="per-minute-help" className="input" /></label><p id="per-minute-help" className="hint">0 = recommended ({defaultPerMinute()} a minute). Your mail provider decides the safe speed: raise it only if your plan allows more. Emails are spread evenly, so a big campaign never arrives as one burst that gets the mailbox blocked.</p></div>
              <Check toggle name="sending_window" value="1" defaultChecked={sending!.policy.window} label="Send only during selected hours" />
              <div className="grid grid-cols-2 gap-3">
                <label><span className="label">Sending starts at</span><input name="sending_start" type="time" required defaultValue={sending!.policy.start} className="input" /></label>
                <label><span className="label">Sending ends at</span><input name="sending_end" type="time" required defaultValue={sending!.policy.end} className="input" /></label>
              </div>
              <p className="hint">Times and daily reset use {tz}. Overnight windows are supported. Quota resets at midnight. Waiting emails stay queued while the engine sleeps and resume automatically at the next allowed time.</p>
              {ctx.can("settings.manage") && <Submit>Save sending controls</Submit>}
            </fieldset>
            {!ctx.can("settings.manage") && <p className="hint">Settings permission is required to change sending controls.</p>}
          </ActionForm>
        </Card>
        <Card title="Daily report email" icon={<CalendarClock />}>
          <ActionForm action={saveMailPrefs.bind(null, slug)} className="space-y-3">
            <div className="rounded-xl border border-line p-3">
              <Check toggle name="daily" value="1" defaultChecked={prefs.daily.on} label={<><b className="text-ink">Daily report email</b>: today&apos;s sales, signups and email results</>} />
              <div className="mt-3 grid gap-2 sm:grid-cols-[120px_1fr]">
                <label><span className="label"><LabelIcon text="Send at" />Send at</span><input name="time" type="time" defaultValue={prefs.daily.time} className="input" /></label>
                <label><span className="label"><LabelIcon text="Send to" />Send to <Note title="Daily report">Up to 5 addresses, separated by commas. Times use {tz}. The report does not use your sending limit.</Note></span><input name="to" defaultValue={prefs.daily.to || ctx.user.email} placeholder="you@example.com, partner@example.com" className="input" /></label>
              </div>
            </div>
            <Submit>Save delivery settings</Submit>
          </ActionForm>
        </Card>
      </div>
    );
  } else if (tab === "design") {
    body = null; // the design cards are drawn above, under their tabs
  } else {
    const page = Math.max(1, Number(sp.page) || 1), search = (sp.q ?? "").trim().slice(0, 100);
    const where = ["m.workspace_id=?"], p: unknown[] = [id];
    if (mScope) where.push(mScope);
    if (kind === "auto") where.push("m.run_id IS NOT NULL");
    if (kind === "campaign") where.push("m.campaign_id IS NOT NULL");
    if (STATUS[sp.status ?? ""]) { where.push("m.status=?"); p.push(sp.status); }
    if (sp.status === "undelivered") where.push("m.status IN ('failed','bounced') AND m.reviewed_at IS NULL"); // still to handle
    if (sp.status === "archived") where.push(ARCHIVED);
    if (sp.status === "opened") where.push("m.opened_at IS NOT NULL");
    if (sp.status === "clicked") where.push("m.clicked_at IS NOT NULL");
    if (sp.status === "bought") where.push(`m.status='sent' AND ${BOUGHT_AFTER_CLICK}`);
    if (search) { where.push("(m.to_email LIKE ? OR m.subject LIKE ?)"); p.push(`%${search}%`, `%${search}%`); }
    if (span) { where.push("m.created_at >= ? AND m.created_at < ?"); p.push(span.from, span.to); }
    const inArchive = sp.status === "archived", filing = inArchive || ["undelivered", "failed", "bounced"].includes(sp.status ?? "");
    const [count, rows, failed] = await Promise.all([
      one(`SELECT COUNT(*) t FROM messages m WHERE ${where.join(" AND ")}`, p),
      q(
      `SELECT m.id, m.to_email, m.subject, m.status, m.error, m.reviewed_at, (${RETRYABLE}) retryable,
              EXISTS (SELECT 1 FROM leads l WHERE l.id=m.lead_id AND l.workspace_id=m.workspace_id AND l.email=m.to_email) correctable,
              m.created_at, m.sent_at, m.opened_at, m.clicked_at, m.lead_id, m.campaign_id, c.name campaign, w.name workflow,
              (m.status='sent' AND ${BOUGHT_AFTER_CLICK}) bought
       FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE ${where.join(" AND ")} ORDER BY m.id DESC LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]),
      filing ? q(`SELECT m.id, m.status, m.reviewed_at FROM messages m WHERE ${where.join(" AND ")} AND m.status IN ('failed','bounced') ORDER BY m.id DESC LIMIT 5000`, p) : [],
    ]);
    const total = Number(count?.t ?? 0), pages = Math.max(1, Math.ceil(total / PER));
    const open = failed.filter((r) => !r.reviewed_at), failedIds = open.filter((r) => r.status === "failed").map((r) => Number(r.id));
    const fileIds = (inArchive ? failed : open).map((r) => Number(r.id)).join(","), fileN = inArchive ? failed.length : open.length;
    const views = [["", "All emails", Inbox], ["undelivered", "Not delivered", MailX], ["archived", "Archive", Archive]] as const;
    const resend = sendControl.bind(null, slug);
    body = (<>
      <nav className="seg-tabs mb-3" aria-label="Email lists">{views.map(([k, l, I]) => <Link key={k} href={qs({ status: k })} aria-current={(sp.status ?? "") === k ? "page" : undefined} className="seg-tab"><I />{l}</Link>)}</nav>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/80 p-3">
        <form className="filters min-w-[260px] flex-1" role="search" aria-label="Search the email log">
          <input type="hidden" name="tab" value={tab} />
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={search} placeholder="Search emails" className="input pl-8" /></span></label>
          <FilterMenu count={(sp.status ? 1 : 0) + (kind ? 1 : 0)} clearHref={`${base}?tab=${tab}`}>
            <label className="block"><span className="label"><LabelIcon text="Email type" />Email type</span><select name="kind" defaultValue={kind} className="input" aria-label="Email type"><option value="">All emails</option><option value="campaign">Campaign emails</option><option value="auto">Automatic emails</option></select></label>
            <label className="block"><span className="label"><LabelIcon text="Status" />Status</span><select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Status"><option value="">Every status</option>{Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}<option value="undelivered">Not delivered (failed + bounced)</option><option value="archived">Archive</option><option value="opened">Opened</option><option value="clicked">Clicked</option><option value="bought">Bought after</option></select></label>
          </FilterMenu>
          <span className="ml-auto text-[12px] text-mute">{n(total)} emails{span ? ` · ${span.label}` : ""}</span>
        </form>
        {failedIds.length > 0 && <ActionButton action={resend} fields={{ op: "resend_ids", ids: failedIds.join(",") }} className="btn-primary btn-sm" confirm={`Send ${n(failedIds.length)} failed emails again? Each one is rebuilt with today's course name and payment link, and students who have bought since are skipped.`}>Resend failed ({n(failedIds.length)}{failedIds.length === 5000 ? "+" : ""})</ActionButton>}
        {filing && fileN > 0 && <span className="flex flex-wrap gap-1.5">
          <ActionButton action={resend} fields={{ op: inArchive ? "restore" : "archive", ids: fileIds }} confirm={inArchive ? `Move ${n(fileN)} emails back to Not delivered?` : `Move ${n(fileN)} emails to the Archive? They are not sent again, and you can restore them any time.`}>{inArchive ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}{inArchive ? "Restore" : "Archive"} all ({n(fileN)})</ActionButton>
          {inArchive && <ActionButton action={resend} fields={{ op: "delete", ids: fileIds }} className="btn btn-sm btn-danger" confirm={`Delete ${n(fileN)} archived emails? ${DELETE_ASK}`}><Trash2 className="h-3.5 w-3.5" />Delete all ({n(fileN)})</ActionButton>}
        </span>}
        </div>
        {rows.length === 0 ? (inArchive ? <Empty title="The Archive is empty" desc="Failed emails you archive are kept here until you restore or delete them." /> : <Empty title="No emails match" desc="Emails appear here as soon as they are queued." />) : (
          <Table start={(page - 1) * PER} bulk={ctx.can("campaigns.manage") ? { action: bulkEmails.bind(null, slug), noun: "emails", options: [["pause", "Pause waiting emails"], ["resume", "Resume paused emails"], ["cancel", "Cancel waiting emails"], ["archive", "Archive failed emails"], ["restore", "Bring archived back"], ["delete", "Delete failed emails"]] } : undefined} head={["Student", "Subject", "From", "Status", "Opened", "Clicked", "Bought", "When", ""]}>
            {rows.map((r) => {
              const [l, t] = STATUS[String(r.status)] ?? [String(r.status), "gray"];
              return (
                <tr key={String(r.id)} data-id={String(r.id)}>
                  <td className="max-w-[200px] break-words">{r.lead_id ? <Link href={`/${slug}/leads/${r.lead_id}`} className="font-semibold text-ink hover:text-brand">{String(r.to_email)}</Link> : String(r.to_email)}</td>
                  <td className="max-w-[240px] break-words" title={String(r.subject)}>{String(r.subject)}</td>
                  <td className="max-w-[160px] break-words">{r.campaign ? <Link href={`/${slug}/campaigns/${r.campaign_id}`} className="text-brand hover:underline">{String(r.campaign)}</Link> : r.workflow ? <span className="inline-flex max-w-full items-center gap-1"><Bot className="h-3.5 w-3.5 shrink-0 text-ink" strokeWidth={2.3} /><span className="break-words" title={String(r.workflow)}>{String(r.workflow)}</span></span> : "—"}</td>
                  <td><span title={r.error ? String(r.error) : undefined}><Badge tone={t}>{l}</Badge></span>{r.reviewed_at && <span className="block text-[11px] text-mute">Archived</span>}</td>
                  <td>{r.opened_at ? <Eye className="h-4 w-4 text-emerald-700" strokeWidth={2.4} aria-label="Opened" /> : <span className="text-mute">—</span>}</td>
                  <td>{r.clicked_at ? <MousePointerClick className="h-4 w-4 text-amber-700" strokeWidth={2.4} aria-label="Clicked" /> : <span className="text-mute">—</span>}</td>
                  <td>{Number(r.bought) ? <Tick className="h-4 w-4" label="Clicked, then bought within 7 days" /> : <span className="text-mute">—</span>}</td>
                  <td className="whitespace-nowrap">{fmtDate((r.sent_at ?? r.created_at) as Date, tz, true)}</td>
                  <td className="text-right"><span className="inline-flex items-center gap-1">{(r.status === "queued" || r.status === "paused") && <ActionButton action={resend} fields={{ op: "send_now", id: String(r.id) }} className="btn btn-sm h-7 px-2" confirm={`Send this email to ${String(r.to_email ?? "this student")} now, without waiting in the queue?`}>Send now</ActionButton>}<Modal label="View" title="Email sent to student" className="btn btn-sm h-7 px-2" wide><SentEmail load={viewMessage.bind(null, slug, Number(r.id))} /></Modal>{(r.error || r.lead_id) ? <MoreMenu>{r.lead_id ? <Link href={`/${slug}/leads/${r.lead_id}`}>Open student</Link> : null}{r.error ? <div className="max-w-[260px] px-2.5 py-1.5 text-[12px] text-red-700">{String(r.error)}</div> : null}
                    {ctx.can("campaigns.manage") && ["failed", "bounced"].includes(r.status) && <div className="p-2"><DeliveryRecovery action={sendControl.bind(null, slug)} id={Number(r.id)} email={String(r.to_email)} retryable={Boolean(Number(r.retryable)) && ctx.can("campaigns.send")} canCorrect={Boolean(Number(r.correctable)) && ctx.can("leads.edit") && ctx.can("campaigns.send")} archived={Boolean(r.reviewed_at)} uncertain={deliveryUnknown(r.error)} /></div>}
                  </MoreMenu> : null}</span></td>
                </tr>
              );
            })}
          </Table>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line/80 px-3 py-2 text-[12px]">
            <span className="text-mute">Page {page} of {pages}</span>
            <div className="flex gap-1.5">{page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}{page < pages && <Link href={qs({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}</div>
          </div>
        )}
      </Card>
    </>);
  }

  return (
    <>
      {numbers && <Suspense fallback={<div className="skeleton mb-3 h-20" role="status" aria-label="Loading email totals" />}>
        <LogMetrics numbers={numbers} logHref={logHref} />
      </Suspense>}
      {body}
    </>
  );
}

async function LogMetrics({ numbers, logHref }: {
  numbers: Promise<[Awaited<ReturnType<typeof mailNumbers>>, Awaited<ReturnType<typeof clickSales>>]>;
  logHref: (status: string) => string;
}) {
  const [t, sales] = await numbers;
  return <EmailMetricGrid t={t} sales={sales} logHref={logHref} />;
}

/** The four numbers that matter for a period. The log adds the two that are only useful there: waiting and failed. */
function EmailMetricGrid({ t, sales, logHref, main }: { t: Awaited<ReturnType<typeof mailNumbers>>; sales: Awaited<ReturnType<typeof clickSales>>; logHref: (status: string) => string; main?: boolean }) {
  return (
    <div className={main ? "metric-grid" : "metric-grid mb-3"}>
      <Stat href={logHref("sent")} icon={<MailCheck />} tone="blue" label="Delivered" value={n(t.sent)} sub={`${n(t.campaign)} campaign · ${n(t.auto)} automatic`} />
      <Stat href={logHref("opened")} icon={<Eye />} tone="teal" label="Opened" value={n(t.opened)} sub={`${pct(t.opened, t.sent)}% of delivered`} />
      <Stat href={logHref("clicked")} icon={<MousePointerClick />} tone="orange" label="Clicked" value={n(t.clicked)} sub={`${pct(t.clicked, t.sent)}% of delivered`} />
      <Stat href={logHref("bought")} icon={<BadgeIndianRupee />} tone="green" label="Sales after a click" value={money(sales.revenue)} sub={`${n(sales.purchases)} purchase${sales.purchases === 1 ? "" : "s"}`} />
      {!main && <Stat href={logHref("queued")} icon={<Clock />} tone="gray" label="Waiting to send" value={n(t.waiting)} />}
      {!main && <Stat href={logHref("undelivered")} icon={<CircleX />} tone="red" label="Failed" value={n(t.failed)} sub={`${n(t.skipped)} not sent`} />}
    </div>
  );
}

async function LiveEmailContent({ slug, id, tz, span, kind, mailSql, logHref }: {
  slug: string; id: number; tz: string; span: ReturnType<typeof spanOf>; kind: string; mailSql: string; logHref: (status: string) => string;
}) {
  const live = await sendProgress(slug);
  const numbers = Promise.all([
    memo(`et|${id}|${mailSql}|${memoTime(span?.from)}|${memoTime(span?.to)}`, 15_000, () => mailNumbers(id, span, mailSql)),
    clickSales(id, { from: span?.from, to: span?.to, mail: mailSql }),
  ]);
  async function Metrics() {
    const [t, sales] = await numbers;
    return <EmailMetricGrid t={t} sales={sales} logHref={logHref} main />;
  }
  async function Next() {
    const [t] = await numbers;
    const next = await nextAudience(id), u = live?.undelivered;
    const steps = live && u ? emailAdvice({ ...t, waiting: live.batches.reduce((a, b) => a + b.pending, 0), retry: u.retry, used: live.policy.used, limit: live.policy.limit, halted: !!live.halt, audience: next }) : [];
    if (!steps.length) return null;
    return <NextSteps slug={slug} items={steps} audience={next?.key} retry={u?.retry ?? 0} />;
  }
  return <SendProgress slug={slug} tz={tz} initial={live}>
    <section className="space-y-2.5" aria-label="Results">
      {/* The date and type filters change only these numbers, so they sit right on top of them. */}
      <div className="section-bar">
        <h2>Results</h2>
        <div className="section-bar__tools">
          <DateRange href={`/${slug}/emails`} span={span} all keep={{ kind }} />
          <form action={`/${slug}/emails`}>
            {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <FilterMenu count={kind ? 1 : 0} clearHref={`/${slug}/emails?${new URLSearchParams(spanParams(span))}`}>
              <label className="block"><span className="label"><LabelIcon text="Email type" />Email type</span><select name="kind" defaultValue={kind} className="input" aria-label="Email type"><option value="">All emails</option><option value="campaign">Campaign emails</option><option value="auto">Automatic emails</option></select></label>
            </FilterMenu>
          </form>
        </div>
      </div>
      <Suspense fallback={<div className="skeleton h-20" role="status" aria-label="Loading email totals" />}><Metrics /></Suspense>
    </section>
    <Suspense fallback={null}><Next /></Suspense>
  </SendProgress>;
}
