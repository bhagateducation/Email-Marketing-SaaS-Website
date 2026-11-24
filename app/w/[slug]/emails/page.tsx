import Link from "next/link";
import { readScope } from "@/lib/scope";
import { leadKindSql } from "@/lib/pure";
import { LabelIcon } from "@/components/icons";
import { Activity, Crosshair, Radio } from "lucide-react";
import { SendProgress } from "@/components/send-progress";
import { DeliveryReport } from "./delivery";
import { leadWhere, MAILABLE, SMART_SEGMENTS } from "@/lib/domain";
import { emailAudience } from "@/app/actions/email";
import { ActionButton, FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { spanOf, spanParams } from "@/lib/range";
import { BadgeIndianRupee, Bot, CalendarClock, ChevronRight, CircleX, Clock, Eye, Gauge, Inbox, Mail, MailCheck, Megaphone, MousePointerClick, Search, Settings2, ShieldAlert, Workflow } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { isUnlimited, limitsFor, money, resetDate, usageFor } from "@/lib/billing";
import { dayNumbers, startOfDay } from "@/lib/reports";
import { fmtDate, readMailPrefs, zoneOffset, hour12 } from "@/lib/pure";
import { Badge, Card, Check, Empty, Meter, PageHeader, Stat, Table, Note } from "@/components/ui";
import { AreaChart, Donut } from "@/components/charts";
import { ActionForm, LinkSpinner, MoreMenu, Submit } from "@/components/client";
import { saveMailPrefs } from "@/app/actions/email";
import { Tick } from "@/components/tick";

export const metadata = { title: "Email hub" };
const PER = 50;
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%
const TABS = [["overview", "Overview", Gauge], ["live", "Live sending", Radio], ["report", "Delivery report", Activity], ["target", "Who to email", Crosshair], ["log", "Every email", Inbox], ["auto", "Automatic emails", Bot], ["campaign", "Campaign emails", Megaphone], ["settings", "Delivery settings", Settings2]] as const;
const STATUS: Record<string, [string, string]> = { sent: ["Delivered", "green"], queued: ["Waiting", "blue"], sending: ["Sending", "blue"], failed: ["Failed", "red"], bounced: ["Bounced", "red"], skipped: ["Not sent", "gray"] };
// Same badge colours as the delivery report: campaign blue, automatic purple, anything else gray.
const KIND: Record<string, [string, string]> = { campaign: ["Campaign", "blue"], auto: ["Automatic", "purple"], other: ["Single", "gray"] };
// A purchase counts for an email when the same student bought (and did not refund) within 7 days after it was sent; matches the Email reports page.
const BOUGHT_AFTER = "EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=m.workspace_id AND e.lead_id=m.lead_id AND e.status='active' AND e.created_at >= m.sent_at AND e.created_at < DATE_ADD(m.sent_at, INTERVAL 7 DAY))";

export default async function Emails({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "campaigns.manage");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/emails`;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : "overview";
  const span = spanOf(sp, tz); // date filter for the email log tabs; none = all time
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ tab, q: sp.q ?? "", status: sp.status ?? "", ...spanParams(span), ...x }).filter(([, v]) => v)).toString();
  const prefs = readMailPrefs(ctx.ws.mailprefs);
  const [lim, use] = [await limitsFor(id), await usageFor(id)];
  const left = Math.max(0, lim.sends - use.sends), unl = isUnlimited(lim.sends), nl = (v: number) => (unl ? "Unlimited" : n(v));
  const scope = await readScope();
  const today = await dayNumbers(ctx.ws as never, startOfDay(tz), scope);
  const mScope = scope && leadKindSql(scope) ? `EXISTS (SELECT 1 FROM leads kl WHERE kl.id=m.lead_id AND kl.workspace_id=m.workspace_id AND ${leadKindSql(scope, "kl")})` : "";

  let body: React.ReactNode = null;
  if (tab === "overview") {
    const ms = mScope ? ` AND ${mScope}` : ""; // the product-type switch in the top bar applies here too, like the stats above
    const days = (await q(
      `SELECT DATE(CONVERT_TZ(m.created_at, '+00:00', ?)) d, SUM(m.status='sent') sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked, SUM(m.status IN ('failed','bounced')) failed
       FROM messages m WHERE m.workspace_id=? AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 14 DAY)${ms} GROUP BY d ORDER BY d`, [zoneOffset(tz), id]));
    const bySource = await q(
      `SELECT COALESCE(c.name, w.name, 'Single emails') name, IF(m.campaign_id IS NOT NULL, 'campaign', IF(m.run_id IS NOT NULL, 'auto', 'other')) kind, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.opened_at IS NOT NULL) opened,
              SUM(m.clicked_at IS NOT NULL) clicked, SUM(m.status='sent' AND ${BOUGHT_AFTER}) bought
       FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE m.workspace_id=? AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) AND (r.is_test IS NULL OR r.is_test=0)${ms}
       GROUP BY name, kind ORDER BY sent DESC`, [id]);
    const revenue = Number((await one(
      `SELECT COALESCE(SUM(e.amount),0) t FROM enrollments e WHERE e.workspace_id=? AND e.status='active' AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)
         AND EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=e.workspace_id AND m.lead_id=e.lead_id AND m.status='sent' AND m.sent_at <= e.created_at AND m.sent_at > DATE_SUB(e.created_at, INTERVAL 7 DAY)${ms})`, [id]))?.t ?? 0);
    // Every one of the last 14 days, including days with no email.
    const byDay = new Map(days.map((d) => [new Date(d.d).toISOString().slice(0, 10), d]));
    const keys = Array.from({ length: 14 }, (_, i) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - (13 - i) * 864e5)));
    const series = keys.map((k) => byDay.get(k) ?? { sent: 0, opened: 0, clicked: 0, failed: 0 });
    const labels = keys.map((k) => `${k.slice(8)}/${k.slice(5, 7)}`);
    const tot = bySource.reduce((a, r) => ({ sent: a.sent + Number(r.sent), bought: a.bought + Number(r.bought) }), { sent: 0, bought: 0 });
    body = (
      <>
        {/* Two columns that stack: the tall table sits under the chart, the two short cards share the right side. */}
        <div className="grid items-start gap-3 lg:grid-cols-[1.6fr_1fr]">
          <div className="min-w-0 space-y-3">
          <Card title="Last 14 days" icon={<Mail />} sub="Hover a day for numbers">
            {days.length === 0 ? <Empty title="No emails sent yet" /> : <AreaChart labels={labels} series={[{ name: "Delivered", color: "#4f46e5", values: series.map((d) => Number(d.sent)) }, { name: "Opened", color: "#10b981", values: series.map((d) => Number(d.opened)) }, { name: "Clicked", color: "#f59e0b", values: series.map((d) => Number(d.clicked)) }, { name: "Failed", color: "#ef4444", values: series.map((d) => Number(d.failed)) }]} />}
          </Card>
          <Card title="Each campaign and automation (30 days)" icon={<Megaphone />} pad={false}>
            {bySource.length === 0 ? <Empty title="No emails in the last 30 days" /> : (
              <Table head={["Email", "Type", "Delivered", "Opened", "Clicked", "Bought after"]}>
                {bySource.slice(0, 30).map((r, i) => <tr key={i}><td className="max-w-[220px] truncate font-semibold text-ink" title={String(r.name)}>{String(r.name)}</td><td><Badge tone={KIND[String(r.kind)][1]}>{KIND[String(r.kind)][0]}</Badge></td><td className="tabular-nums">{n(r.sent)}</td><td className="tabular-nums">{n(r.opened)} <span className="text-mute">({pct(Number(r.opened), Number(r.sent))}%)</span></td><td className="tabular-nums">{n(r.clicked)} <span className="text-mute">({pct(Number(r.clicked), Number(r.sent))}%)</span></td><td className="tabular-nums font-semibold text-emerald-700">{n(r.bought)}</td></tr>)}
              </Table>
            )}
          </Card>
          </div>
          <div className="min-w-0 space-y-3">
          <Card title="Monthly sending limit" icon={<Gauge />} info={<p>Every delivered email uses one send. When few sends are left, campaigns stop at your reserve so automatic emails like payment recovery still go out. Change the reserve in Delivery settings.</p>}>
            <Meter label="Sends used" used={use.sends} limit={lim.sends} sub={`Resets ${fmtDate(resetDate(), tz)}`} />
            <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
              <div className="rounded-xl bg-gray-50 p-2.5"><div className="text-mute">Left this month</div><div className="text-[17px] font-bold text-ink">{nl(left)}</div></div>
              <div className="rounded-xl bg-gray-50 p-2.5"><div className="text-mute">Kept for automatic</div><div className="text-[17px] font-bold text-ink">{n(prefs.reserve)}</div></div>
            </div>
            {left <= prefs.reserve && prefs.reserve > 0 && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-900">Campaigns are paused: only the reserve is left, and it is used for automatic emails.</p>}
            <ol className="mt-3 space-y-1 text-[12px]"><li><b className="text-ink">1.</b> Account emails (password, invites): always sent</li><li><b className="text-ink">2.</b> Automatic emails: can use the reserve</li><li><b className="text-ink">3.</b> Campaigns: stop at the reserve</li></ol>
          </Card>
          <Card title="Sales after emails (30 days)" icon={<BadgeIndianRupee />} info={<p>A sale counts when the same student bought within 7 days after receiving an email. Refunded purchases are left out.</p>}>
            <div className="text-[26px] font-bold tabular-nums text-ink">{money(revenue)}</div>
            <p className="text-[12.5px] text-mute">{n(tot.bought)} of {n(tot.sent)} delivered emails were followed by a purchase ({pct(tot.bought, tot.sent)}%).</p>
            {tot.sent > 0 && <div className="mt-3"><Donut data={(["auto", "campaign", "other"] as const).map((k) => ({ label: KIND[k][0], value: bySource.filter((r) => r.kind === k).reduce((a, r) => a + Number(r.sent), 0) })).filter((d) => d.value > 0)} center={n(tot.sent)} sub="delivered" /></div>}
          </Card>
          </div>
        </div>
      </>
    );
  } else if (tab === "live") {
    body = <SendProgress slug={slug} />;
  } else if (tab === "report") {
    body = <DeliveryReport slug={slug} id={id} tz={tz} sp={sp} />;
  } else if (tab === "target") {
    // Expected sales from one email = students who can be emailed × how likely that audience is to buy × average order.
    const LIKELY: Record<string, number> = { cancelled_not_bought: 0.2, hot_score_not_bought: 0.15, hot_not_bought: 0.15, demo_not_bought: 0.1, high_score_not_bought: 0.08,
      lapsed_buyers: 0.06, test_takers_not_bought: 0.05, signup_not_bought: 0.04, buyers: 0.03, low_score: 0.03, test_takers: 0.03, app_users: 0.02, never_bought: 0.02, refunded: 0.005 };
    const PRIORITY: Record<string, string> = { cancelled_not_bought: "Today", hot_score_not_bought: "Today", hot_not_bought: "Today", demo_not_bought: "Within 24 hours", high_score_not_bought: "This week", lapsed_buyers: "This week" };
    const avgOrder = Number((await one("SELECT COALESCE(AVG(amount),0) a FROM enrollments WHERE workspace_id=? AND status='active' AND amount > 0 AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY)", [id]))?.a ?? 0);
    const peak = await one(`SELECT DAYOFWEEK(CONVERT_TZ(created_at, '+00:00', ?)) wd, HOUR(CONVERT_TZ(created_at, '+00:00', ?)) h, COUNT(*) n FROM inbound_events WHERE workspace_id=? AND source='appx' AND event='purchase' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY) GROUP BY wd, h ORDER BY n DESC LIMIT 1`, [zoneOffset(tz), zoneOffset(tz), id]);
    const best = peak ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(peak.wd) - 1]} ${hour12(Number(peak.h) + 23)}` : "Evenings";
    // Every category that can be emailed, counted side by side.
    const rows = await Promise.all(Object.entries(SMART_SEGMENTS).filter(([, d]) => d.subject).map(async ([key, def]) => {
      const { where, params } = leadWhere(id, { smart: key });
      const r = (await one(`SELECT COUNT(*) total, SUM(${MAILABLE}) mailable, SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 DAY))) recent FROM leads l WHERE ${where}`, params).catch((e) => { console.error(`[segment ${key}]`, e); return null; })) ?? { total: 0, mailable: 0, recent: 0 };
      const mailable = Number(r.mailable ?? 0);
      return { key, def, total: Number(r.total), mailable, recent: Number(r.recent ?? 0), value: Math.round(mailable * (LIKELY[key] ?? 0.02) * avgOrder) };
    }));
    rows.sort((a, b) => b.value - a.value);
    body = (
      <Card title="Who to email next" icon={<Crosshair />} pad={false} sub={`Ranked by expected sales · average order ${money(Math.round(avgOrder))} · best send time ${best}`}
        info={<><p>Every audience the panel builds from your app, ranked by how much one email to it is likely to bring in.</p><ul><li><b>Expected sales</b> = students who can be emailed × how likely that group is to buy × your average order.</li><li><b>Emailed in last 3 days</b>: give these students a break, or send a different message.</li><li>“Draft email” opens a ready campaign; nothing sends until you press Send.</li></ul></>}>
        <Table head={["Audience", "When", "Students", "Can email", "Emailed in last 3 days", "Expected sales", ""]}>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="max-w-[300px]"><div className="truncate font-semibold text-ink">{r.def.label}</div><div className="truncate text-[11.5px] text-mute">{r.def.desc}</div></td>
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
        <Card title="Delivery priority" icon={<ShieldAlert />} info={<p>When your monthly limit is nearly used, the reserve keeps the last sends for automatic emails such as payment recovery and welcome emails. Campaigns stop when only the reserve is left.</p>}>
          <ActionForm action={saveMailPrefs.bind(null, slug)} className="space-y-3">
            <label className="block"><span className="label"><LabelIcon text="Keep this many sends for automatic emails" />Keep this many sends for automatic emails</span><input name="reserve" type="number" min={0} step={50} defaultValue={prefs.reserve} className="input" /><span className="hint block">You have {unl ? "unlimited sends" : `${n(left)} sends left this month of ${n(lim.sends)}`}. 0 means no reserve.</span></label>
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
        <Card title="Where else to manage email" icon={<Mail />}>
          <ul className="space-y-1.5 text-[12.5px]">
            {([["/email-automation", "Email automation", "Switch automatic emails on or off by type", Bot, "from-emerald-500 to-teal-600"], ["/automations", "Automations", "Edit the steps of each automatic sequence", Workflow, "from-sky-500 to-blue-600"], ["/campaigns", "Campaigns", "Write and send one-off emails", Megaphone, "from-amber-500 to-orange-600"], ["/settings", "Settings", "Sender name, reply-to address and your own mail server", Settings2, "from-slate-600 to-slate-800"]] as const).map(([h, l, d, Icon, g]) => (
              <li key={h}><Link href={`/${slug}${h}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-gray-50"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br text-white shadow-sm ${g}`}><Icon className="h-4 w-4" strokeWidth={2.3} /></span><span className="min-w-0 flex-1"><b className="text-ink">{l}</b><span className="block text-mute">{d}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-ink" /></Link></li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else {
    const page = Math.max(1, Number(sp.page) || 1), search = (sp.q ?? "").trim().slice(0, 100);
    const where = ["m.workspace_id=?"], p: unknown[] = [id];
    if (mScope) where.push(mScope);
    if (tab === "auto") where.push("m.run_id IS NOT NULL");
    if (tab === "campaign") where.push("m.campaign_id IS NOT NULL");
    if (STATUS[sp.status ?? ""]) { where.push("m.status=?"); p.push(sp.status); }
    if (sp.status === "opened") where.push("m.opened_at IS NOT NULL");
    if (sp.status === "clicked") where.push("m.clicked_at IS NOT NULL");
    if (sp.status === "bought") where.push(`m.status='sent' AND ${BOUGHT_AFTER}`);
    if (search) { where.push("(m.to_email LIKE ? OR m.subject LIKE ?)"); p.push(`%${search}%`, `%${search}%`); }
    if (span) { where.push("m.created_at >= ? AND m.created_at < ?"); p.push(span.from, span.to); }
    const total = Number((await one(`SELECT COUNT(*) t FROM messages m WHERE ${where.join(" AND ")}`, p))?.t ?? 0);
    const rows = await q(
      `SELECT m.id, m.to_email, m.subject, m.status, m.error, m.created_at, m.sent_at, m.opened_at, m.clicked_at, m.lead_id, m.campaign_id, c.name campaign, w.name workflow,
              (m.status='sent' AND ${BOUGHT_AFTER}) bought
       FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE ${where.join(" AND ")} ORDER BY m.id DESC LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]);
    const pages = Math.max(1, Math.ceil(total / PER));
    body = (
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/80 p-3">
        <DateRange href={base} span={span} all keep={{ tab, q: sp.q, status: sp.status }} />
        <form className="filters min-w-[260px] flex-1" role="search">
          <input type="hidden" name="tab" value={tab} />
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={search} placeholder="Search email address or subject" className="input pl-8" /></span></label>
          <FilterMenu count={sp.status ? 1 : 0} clearHref={`${base}?tab=${tab}`}>
            <label className="block"><span className="label"><LabelIcon text="Status" />Status</span><select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Status"><option value="">Every status</option>{Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}<option value="opened">Opened</option><option value="clicked">Clicked</option><option value="bought">Bought after</option></select></label>
          </FilterMenu>
          <span className="ml-auto text-[12px] text-mute">{n(total)} emails{span ? ` · ${span.label}` : ""}</span>
        </form>
        </div>
        {rows.length === 0 ? <Empty title="No emails match" desc="Emails appear here as soon as they are queued." /> : (
          <Table start={(page - 1) * PER} head={["Student", "Subject", "From", "Status", "Opened", "Clicked", "Bought", "When", ""]}>
            {rows.map((r) => {
              const [l, t] = STATUS[String(r.status)] ?? [String(r.status), "gray"];
              return (
                <tr key={String(r.id)}>
                  <td className="max-w-[200px] truncate">{r.lead_id ? <Link href={`/${slug}/leads/${r.lead_id}`} className="font-semibold text-ink hover:text-brand">{String(r.to_email)}</Link> : String(r.to_email)}</td>
                  <td className="max-w-[240px] truncate" title={String(r.subject)}>{String(r.subject)}</td>
                  <td className="max-w-[160px] truncate">{r.campaign ? <Link href={`/${slug}/campaigns/${r.campaign_id}`} className="text-brand hover:underline">{String(r.campaign)}</Link> : r.workflow ? <span className="inline-flex max-w-full items-center gap-1"><Bot className="h-3.5 w-3.5 shrink-0 text-ink" strokeWidth={2.3} /><span className="truncate" title={String(r.workflow)}>{String(r.workflow)}</span></span> : "—"}</td>
                  <td><span title={r.error ? String(r.error) : undefined}><Badge tone={t}>{l}</Badge></span></td>
                  <td>{r.opened_at ? <Eye className="h-4 w-4 text-emerald-700" strokeWidth={2.4} aria-label="Opened" /> : <span className="text-mute">—</span>}</td>
                  <td>{r.clicked_at ? <MousePointerClick className="h-4 w-4 text-amber-700" strokeWidth={2.4} aria-label="Clicked" /> : <span className="text-mute">—</span>}</td>
                  <td>{Number(r.bought) ? <Tick className="h-4 w-4" label="Bought within 7 days" /> : <span className="text-mute">—</span>}</td>
                  <td className="whitespace-nowrap">{fmtDate((r.sent_at ?? r.created_at) as Date, tz, true)}</td>
                  <td className="text-right">{(r.error || r.lead_id) ? <MoreMenu>{r.lead_id ? <Link href={`/${slug}/leads/${r.lead_id}`}>Open student</Link> : null}{r.error ? <div className="max-w-[260px] px-2.5 py-1.5 text-[12px] text-red-700">{String(r.error)}</div> : null}</MoreMenu> : null}</td>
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
    );
  }

  return (
    <>
      <PageHeader title="Email hub" icon={<Mail />} tone="pink" desc="Every email you send, automatic or campaign: delivery, opens, clicks and sales after it."
        info={<><p>One place to see and manage all email.</p><ul><li><b>Overview</b>: today&apos;s delivery, 14-day trend, sales after emails, sending limit.</li><li><b>Every email</b>: each email with its status. Filter by delivered, failed, opened, clicked or bought.</li><li><b>Delivery settings</b>: keep sends for automatic emails when the limit is low, and get a daily report by email.</li></ul></>}>
        <Link href={`/${slug}/campaigns`} className="btn-primary"><Megaphone className="h-3.5 w-3.5" />New campaign</Link>
      </PageHeader>
      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat href={`${base}?tab=log&status=sent&range=today`} icon={<MailCheck />} tone="green" label="Delivered today" value={n(today.sent)} sub={`${n(today.auto)} automatic · ${n(today.campaign)} campaign`} />
        <Stat href={`${base}?tab=log&status=opened&range=today`} icon={<Eye />} tone="teal" label="Opened today" value={n(today.opened)} sub={`${pct(today.opened, today.sent)}% of delivered`} />
        <Stat href={`${base}?tab=log&status=clicked&range=today`} icon={<MousePointerClick />} tone="orange" label="Clicked today" value={n(today.clicked)} sub={`${pct(today.clicked, today.sent)}% of delivered`} />
        <Stat href={`${base}?tab=log&status=queued&range=today`} icon={<Clock />} tone="blue" label="Waiting to send" value={n(today.waiting)} />
        <Stat href={`${base}?tab=log&status=failed&range=today`} icon={<CircleX />} tone="red" label="Failed today" value={n(today.failed)} sub={`${n(today.skipped)} not sent`} />
        <Stat href={`/${slug}/billing`} icon={<CalendarClock />} tone="purple" label="Sends left" value={nl(left)} sub={unl ? "no monthly limit" : `of ${n(lim.sends)} this month`} />
      </div>
      <nav className="seg-tabs" aria-label="Email sections">
        {TABS.map(([k, l, Icon]) => <Link key={k} href={`${base}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className="seg-tab"><Icon />{l}<LinkSpinner /></Link>)}
      </nav>
      {body}
    </>
  );
}
