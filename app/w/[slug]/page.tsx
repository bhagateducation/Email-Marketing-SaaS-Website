import Link from "next/link";
import { redirect } from "next/navigation";
import { HELP } from "@/components/help";
import { LayoutDashboard as LayoutDashboardIcon } from "lucide-react";
import { GraduationCap, Mail, MousePointerClick, Rocket, UserPlus, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { LIMIT_LABELS, limitsFor, resetDate, usageFor, type Limits } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Meter, PageHeader, Stat, Table } from "@/components/ui";
import { Phone } from "lucide-react";
import { AreaChart, Donut, Funnel } from "@/components/charts";
import { appActivity, type DayActivity } from "@/lib/app-activity";
import { money } from "@/lib/billing";
import { ChartPie, ShoppingCart, BadgeIndianRupee, TriangleAlert, XCircle } from "lucide-react";
import { sentence } from "@/lib/fmt";
import { daysOf, spanOf, spanQuery } from "@/lib/range";
import { DateRange } from "@/components/date-range";
import { Activity, CalendarDays, Eye, PlayCircle, Tags, Zap } from "lucide-react";
import { hotCount, topHot } from "@/lib/intent-db";
import { heatWord } from "@/lib/intent";
import { guessCategory, timeAgo } from "@/lib/insights";
import { normalize, parseBody, pick } from "@/lib/appx-map";

export const metadata = { title: "Overview" };

// Recent activity: what each Appx event is called on the timeline, with its icon tone.
const EVENT_WORDS: Record<string, [string, string]> = {
  signup: ["Signed up", "tone-blue"], purchase: ["Purchased", "tone-green"], "demo-lead": ["Demo lead", "tone-amber"], "video-watched": ["Video watched", "tone-violet"],
  "test-submitted": ["Test submitted", "tone-gray"], "payment-cancelled": ["Checkout cancelled", "tone-red"], contact: ["Website contact", "tone-blue"], refund: ["Refund", "tone-red"],
};
const courseCategory = (name: string, description: unknown) => String(description ?? "").match(/Category:\s*([^\n]+)/)?.[1]?.trim() || guessCategory(name);

export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, base = `/${slug}`;
  // First visit after choosing a plan: the guided setup comes first. "Skip setup" ends it for good; Settings keeps a link to it.
  // Checked before the reads below, so the redirect does not wait for them.
  const setupLeft = ws.onboarding_step < 6 && ctx.can("settings.manage") && ctx.access === "full" && !ctx.support;
  if (setupLeft) redirect(`${base}/onboarding`);
  // Everything below follows the period picked in the date bar (default: today). Longer than 92 days: the newest 92.
  const span = spanOf(sp, ws.timezone, "today")!, capped = +span.to - +span.from > 92 * 864e5;
  const from = capped ? new Date(+span.to - 92 * 864e5) : span.from, to = span.to, per = spanQuery(span);
  const chartFrom = new Date(Math.min(+from, +to - 7 * 864e5)), chartDays = daysOf(chartFrom, to, ws.timezone), inPeriod = new Set(daysOf(from, to, ws.timezone));
  const canLeads = ctx.can("leads.view");
  const pFrom = new Date(+from - (+to - +from)); // the period just before, the same length: every number shows its change against it
  // Cache keys by the minute: "today" ends at this very moment, so keyed by the millisecond it would never be reused.
  const none = new Map<string, DayActivity>();
  const m = (d: Date) => Math.floor(+d / 60_000);
  const chg = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : a > 0 ? Infinity : null);
  const today = spanOf({}, ws.timezone, "today")!, now = new Date();
  const [kRow, limits, usage, recent, byDay, callList, pRow, pDays, cohort, bySource, failed24, tot, todayEv, todayAct, recentEv, cats, hot] = await Promise.all([memo(`dk|${id}|${m(from)}|${m(to)}`, 60_000, () => one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=?) leads,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) newLeads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks,
            (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') pendingApps`,
    [id, id, from, to, id, from, to, id, from, to, id, from, to, id],
  )), limitsFor(id), usageFor(id),
  canLeads ? q("SELECT l.id, l.name, l.email, l.status, l.source, l.created_at, c.name course FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? ORDER BY l.id DESC LIMIT 10", [id, from, to]) : [],
  // App activity for the trend chart and the period's numbers.
  ctx.can("reports.view") ? appActivity(id, ws.timezone, chartFrom, to) : none,
  // Who to call today: unpaid students with a phone, hottest intent score first. One "hot" line everywhere (HOT_MIN, lib/intent.ts).
  canLeads ? memo(`dcall|${id}`, 120_000, async () => {
    const hot = await topHot(id, 300); // enough to find 6 unpaid students with a phone among the hottest
    if (!hot.length) return [];
    const score = new Map(hot.map((h) => [h.leadId, h.score]));
    const rows = await q<{ id: number; name: string; email: string; phone: string }>(`SELECT l.id, l.name, l.email, l.phone FROM leads l WHERE l.workspace_id=? AND l.id IN (?) AND l.phone IS NOT NULL AND l.phone <> ''
      AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')`, [id, hot.map((h) => h.leadId)]);
    return rows.map((r) => ({ ...r, score: score.get(Number(r.id)) ?? 0 })).sort((a, b) => b.score - a.score || b.id - a.id).slice(0, 6);
  }) : [],
  memo(`dp|${id}|${m(pFrom)}|${m(from)}`, 60_000, () => one(`SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) newLeads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks`,
    [id, pFrom, from, id, pFrom, from, id, pFrom, from, id, pFrom, from])), // a failing query shows the error page (with Retry), never made-up zeros
  ctx.can("reports.view") ? appActivity(id, ws.timezone, pFrom, from) : none,
  // The leads added in this period and how far they have got, so "per 100 new leads" has a picture: emailed, clicked, enrolled (so far).
  canLeads ? memo(`dc|${id}|${m(from)}|${m(to)}`, 60_000, () => one(
    `SELECT COUNT(*) leads, COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.status='sent')),0) emailed,
            COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.clicked_at IS NOT NULL)),0) clicked,
            COALESCE(SUM(EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')),0) enrolled
     FROM leads l WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ?`, [id, from, to])) : null,
  canLeads ? memo(`ds|${id}|${m(from)}|${m(to)}`, 60_000, () => q("SELECT source, COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ? GROUP BY source ORDER BY n DESC LIMIT 12", [id, from, to]).catch(() => [])) : [],
  // Things that need a person today: failed emails in the last 24 h.
  ctx.can("campaigns.manage") ? memo(`df|${id}`, 60_000, () => one("SELECT COUNT(*) n FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)", [id])).then((r) => Number(r?.n ?? 0)) : 0,

    canLeads || ctx.can("reports.view") ? memo(`ov-t|${id}`, 60_000, () => one(`SELECT COUNT(*) students, COALESCE(SUM(l.phone IS NOT NULL AND l.phone <> ''),0) phones,
        (SELECT COUNT(DISTINCT lead_id) FROM enrollments WHERE workspace_id=? AND status='active') paid,
        (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND status='active') revenue FROM leads l WHERE l.workspace_id=?`, [id, id, id])) : null,
    ctx.can("reports.view") ? memo(`ov-d|${id}|${m(today.from)}|${m(now)}`, 60_000, () => one(`SELECT COALESCE(SUM(event='signup'),0) signups, COALESCE(SUM(event='video-watched'),0) videos, COALESCE(SUM(event='demo-lead'),0) demos
        FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook') AND status IN ('processed','logged') AND created_at >= ? AND created_at < ?`, [id, today.from, now])) : null,
    // Today's purchases and revenue, always today whatever period is picked below (same source as the Sales tile: Appx purchase events).
    ctx.can("reports.view") ? appActivity(id, ws.timezone, today.from, now).then((d) => [...d.values()].reduce((a, v) => ({ purchases: a.purchases + v.purchases, revenue: a.revenue + v.revenue }), { purchases: 0, revenue: 0 })) : null,
    canLeads ? memo(`ov-r|${id}`, 30_000, () => q(`SELECT ev.id, ev.event, ev.created_at, ev.payload, ev.lead_id, l.name, l.email, l.phone FROM inbound_events ev JOIN leads l ON l.id=ev.lead_id AND l.workspace_id=ev.workspace_id
        WHERE ev.workspace_id=? AND ev.status IN ('processed','logged') AND ev.lead_id IS NOT NULL ORDER BY ev.created_at DESC, ev.id DESC LIMIT 15`, [id])) : [],
    // Top categories, last 30 days: student activity (intent signals) and sales per course, added up by the course's category.
    ctx.can("reports.view") ? memo(`ov-c|${id}`, 300_000, () => q(`SELECT c.name, c.description, x.activity, x.sales FROM (
        SELECT course_id, SUM(src='a') activity, SUM(src='s') sales FROM (
          SELECT course_id, 'a' src FROM intent_signals WHERE workspace_id=? AND course_id IS NOT NULL AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)
          UNION ALL SELECT course_id, 's' FROM enrollments WHERE workspace_id=? AND status='active' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) u GROUP BY course_id) x
        JOIN courses c ON c.id=x.course_id AND c.workspace_id=?`, [id, id, id])) : [],
    canLeads ? hotCount(id) : 0,
  ]);
  const students = Number(tot?.students ?? 0), paidN = Number(tot?.paid ?? 0);
  const catMap = new Map<string, { activity: number; sales: number }>();
  for (const c of cats) { const k = courseCategory(String(c.name), c.description); if (!k) continue; const v = catMap.get(k) ?? { activity: 0, sales: 0 }; v.activity += Number(c.activity); v.sales += Number(c.sales); catMap.set(k, v); }
  const topCats = [...catMap].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.activity + b.sales - (a.activity + a.sales)).slice(0, 6);
  const catMax = Math.max(1, ...topCats.map((c) => c.activity + c.sales));
  const k = kRow!;
  const attention: [string, string, string][] = [];
  if (failed24 > 0) attention.push([`${failed24.toLocaleString("en-IN")} emails failed in 24 hours`, `${base}/reports?range=today`, "Why and retarget"]);
  if (k.pendingApps > 0 && ctx.can("scholarships.review")) attention.push([`${k.pendingApps} scholarship application${k.pendingApps > 1 ? "s" : ""} waiting`, `${base}/offers?tab=scholarships`, "Review"]);
  if (hot > 0) attention.push([`${hot.toLocaleString("en-IN")} hot student${hot > 1 ? "s" : ""} right now`, `${base}/hot-leads`, "Open hot leads"]);
  const pk = pRow;
  const sum = (k: keyof DayActivity) => [...byDay].reduce((a, [day, d]) => a + (inPeriod.has(day) ? d[k] : 0), 0);
  const pSum = (k: keyof DayActivity) => [...pDays.values()].reduce((a, d) => a + d[k], 0);

  return (
    <>
      <PageHeader info={HELP.dashboard} icon={<LayoutDashboardIcon />} tone="blue" title="Overview" desc={`Welcome back, ${ctx.user.name.split(" ")[0]} · ${ws.name} · ${new Intl.DateTimeFormat("en-IN", { timeZone: ws.timezone, dateStyle: "medium" }).format(now)}`}>
        <Link href={`${base}/getting-started`} className="btn"><Rocket className="h-3.5 w-3.5" />Getting started</Link>
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-3.5 w-3.5" />Add lead</Link>}
      </PageHeader>
      {attention.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Needs attention">
          {attention.map(([t, href, cta]) => <Link key={t} href={href} className="flex min-w-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-900 hover:bg-amber-100"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500 text-white"><TriangleAlert className="h-3 w-3" strokeWidth={2.5} /></span><span className="min-w-0">{t}</span><b className="shrink-0 underline">{cta}</b></Link>)}
        </div>
      )}
      {setupLeft && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><Rocket className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold text-ink">Finish setting up your workspace</div><div className="text-xs">Step {Math.min(5, ws.onboarding_step + 1)} of 5: branding, team, sender, first page and first workflow.</div></div>
          <Link href={`${base}/onboarding`} className="btn-primary btn-sm">Continue setup</Link>
        </div>
      )}
      {(canLeads || ctx.can("reports.view")) && (
        <div className="stagger grid grid-flow-row-dense grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat href={canLeads ? `${base}/customers` : undefined} label="Total students" value={students.toLocaleString("en-IN")} sub={`${Number(tot?.phones ?? 0).toLocaleString("en-IN")} with a phone number`} icon={<Users />} tone="blue" />
          {ctx.can("reports.view") && <div className="col-span-2 sm:col-span-1"><Stat href={`${base}/enrollments`} label="Total revenue" value={money(Number(tot?.revenue ?? 0))} sub={`${paidN.toLocaleString("en-IN")} paid students`} icon={<BadgeIndianRupee />} tone="green" /></div>}
          <Stat href={canLeads ? `${base}/leads?bought=no` : undefined} label="Unpaid students" value={(students - paidN).toLocaleString("en-IN")} sub={canLeads ? `${hot.toLocaleString("en-IN")} hot right now` : "never bought anything"} icon={<Users />} tone="orange" />
          {ctx.can("reports.view") && <div className="col-span-2 sm:col-span-1"><Stat href={`${base}/smart-analytics`} label="Conversion rate" value={`${students ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((paidN / students) * 100) : 0}%`} sub="students who bought something" icon={<ChartPie />} tone="purple" /></div>}
        </div>
      )}
      {ctx.can("reports.view") && (
        <Card className="mt-3" title="Today" icon={<Zap />} sub={`${today.label} · from your Appx events`}>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {([["Signups", Number(todayEv?.signups ?? 0), null, UserPlus], ["Purchases", todayAct?.purchases ?? 0, money(todayAct?.revenue ?? 0), ShoppingCart], ["Videos watched", Number(todayEv?.videos ?? 0), null, PlayCircle], ["Demo leads", Number(todayEv?.demos ?? 0), null, Eye]] as const).map(([label, v, sub, Icon]) => (
              <div key={label} className="rounded-xl border border-line px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-mute"><Icon className="h-3.5 w-3.5" />{label}</div>
                <div className="mt-0.5 text-xl font-extrabold tabular-nums text-ink">{v.toLocaleString("en-IN")}</div>
                {sub && <div className="text-xs text-mute">{sub}</div>}
              </div>
            ))}
          </div>
        </Card>
      )}
      {(canLeads || ctx.can("reports.view")) && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_340px]">
          {canLeads && (
            <Card title="Recent activity" icon={<Activity />} pad={false} actions={<Link href={`${base}/customers`} className="btn btn-sm">All students</Link>}>
              {recentEv.length === 0 ? <Empty title="No student activity yet" desc="Signups, purchases, demos, videos and tests from your Appx webhooks show here as they happen." /> : (
                <ol className="divide-y divide-line/70">
                  {recentEv.map((e) => {
                    const b = parseBody(String(e.payload ?? "")), d = normalize(b);
                    const course = (pick(b, "coursename", "courseName", "itemName", "item") || d.course).replace(/[\s*]+$/, "");
                    const extra = e.event === "video-watched" ? pick(b, "videoTitle", "videoName", "lectureName", "title") : e.event === "test-submitted" ? d.test : "";
                    const [word, tone] = EVENT_WORDS[e.event] ?? [sentence(e.event), "tone-gray"];
                    return (
                      <li key={e.id} className="flex items-start gap-3 px-5 py-2.5 max-[479px]:px-3.5">
                        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${tone}`}><Activity className="h-3 w-3" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 text-sm"><Link href={`${base}/leads/${e.lead_id}`} className="font-semibold text-ink hover:text-brand">{e.name || (String(e.email).endsWith("noemail.invalid") ? e.phone : e.email)}</Link><span className="text-copy">{word}</span><span className="text-xs text-mute">{timeAgo(new Date(e.created_at), now)}</span></div>
                          {(course || extra) && <div className="truncate text-xs text-mute">{[course !== extra ? course : "", extra].filter(Boolean).join(" • ")}</div>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          )}
          {ctx.can("reports.view") && (
            <Card title="Top categories" icon={<Tags />} sub="Last 30 days · student activity and sales">
              {topCats.length === 0 ? <Empty title="No categorized activity in the last 30 days" desc="Course categories come from Appx or from the course name (Army, Navy, SSC...)." /> : (
                <ul className="space-y-2.5">
                  {topCats.map((c) => (
                    <li key={c.label}>
                      <div className="flex items-baseline justify-between gap-2 text-sm"><span className="min-w-0 truncate font-semibold text-ink">{c.label}</span><span className="shrink-0 text-xs text-mute">{c.activity.toLocaleString("en-IN")} actions · {c.sales.toLocaleString("en-IN")} sales</span></div>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--line)]"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(3, ((c.activity + c.sales) / catMax) * 100)}%` }} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}
      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink"><CalendarDays className="h-4 w-4 text-mute" />Leads, email and sales · {span.label}{capped ? " (newest 92 days of your range)" : ""}</h2>
        <DateRange href={base} span={span} />
      </div>
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href={`${base}/leads?${per}`} label="New leads" change={pk ? chg(k.newLeads, pk.newLeads) : null} value={Number(k.newLeads).toLocaleString("en-IN")} sub={`${Number(k.leads).toLocaleString("en-IN")} leads in total`} icon={<Users />} tone="blue" />
        <Stat href={`${base}/enrollments?${per}`} label="Enrollments" change={pk ? chg(k.enr, pk.enr) : null} value={k.enr} sub={k.newLeads ? `${Math.round((k.enr / k.newLeads) * 100)} per 100 new leads` : "No new leads in this period"} icon={<GraduationCap />} tone="green" />
        <Stat href={`${base}/emails?tab=log&status=sent&${per}`} label="Emails sent" change={pk ? chg(k.sent, pk.sent) : null} value={Number(k.sent).toLocaleString("en-IN")} icon={<Mail />} tone="purple" />
        <Stat href={`${base}/emails?tab=log&status=clicked&${per}`} label="Email clicks" change={pk ? chg(k.clicks, pk.clicks) : null} value={k.clicks} sub={k.sent ? `${((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((k.clicks / k.sent) * 100)}% click rate` : undefined} icon={<MousePointerClick />} tone="orange" />
      </div>
      {ctx.can("reports.view") && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
          <Card title="Your app activity" info={<ul><li>Per day in your timezone, from your Appx webhooks: sales (purchase amounts before refunds) and new app signups.</li><li>Covers the period picked above, and at least the last 7 days.</li><li>The tiles beside it add up the same events for the period only, with the change against the period before.</li></ul>} sub={`${chartDays[0].slice(8)}/${chartDays[0].slice(5, 7)} – ${chartDays[chartDays.length - 1].slice(8)}/${chartDays[chartDays.length - 1].slice(5, 7)}`} icon={<ChartPie />} actions={<Link href={`${base}/appx-analytics`} className="btn btn-sm">Analytics</Link>}>
            {byDay.size === 0 ? <Empty title="No app activity yet" desc="Sales and signups from your Appx webhooks show here." /> : <AreaChart height={220} per="day" labels={chartDays.map((d) => d.slice(8) + "/" + d.slice(5, 7))} series={[{ name: "Sales (₹)", color: "#10b981", values: chartDays.map((d) => byDay.get(d)?.revenue ?? 0), money: true }, { name: "Signups", color: "#5a63ea", values: chartDays.map((d) => byDay.get(d)?.signups ?? 0), axis: "right" }]} />}
          </Card>
          <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-1">
            <Stat href={`${base}/enrollments?${per}`} label="Sales" change={chg(sum("revenue"), pSum("revenue"))} value={money(sum("revenue"))} sub={`${sum("purchases")} orders · ${span.label}`} icon={<BadgeIndianRupee />} tone="green" />
            <Stat href={`${base}/leads?source=appx_signup&${per}`} label="App signups" change={chg(sum("signups"), pSum("signups"))} value={String(sum("signups"))} sub={span.label} icon={<ShoppingCart />} tone="blue" />
            <Stat href={`${base}/leads?smart=cancelled_not_bought&${per}`} label="Cancelled payments" invert change={chg(sum("cancelled"), pSum("cancelled"))} value={String(sum("cancelled"))} sub={`Payment recovery follows up · ${span.label}`} icon={<XCircle />} tone="orange" />
          </div>
        </div>
      )}
      {canLeads && cohort && Number(cohort.leads) > 0 && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <Card title="From new lead to student" icon={<Users />} sub={`The ${Number(cohort.leads).toLocaleString("en-IN")} leads added ${span.label.toLowerCase()}`} info={<ul><li>Follows only the leads added in this period, each counted once.</li><li><b>Emailed</b>: got at least one delivered email, at any time. <b>Clicked</b>: clicked a link in one of them.</li><li><b>Enrolled</b>: has an enrollment that was not refunded, including ones made after the period ended.</li></ul>}>
            <Funnel steps={[{ label: "Leads added", value: Number(cohort.leads) }, { label: "Emailed at least once", value: Number(cohort.emailed) }, { label: "Clicked a link", value: Number(cohort.clicked) }, { label: "Enrolled", value: Number(cohort.enrolled), color: "#10b981" }]} />
          </Card>
          <Card title="Where the leads came from" icon={<ChartPie />} sub={span.label} info={<p>Leads added in this period by their source: a landing page&apos;s UTM source, the Appx event that created them, an import or manual entry. Top 12 sources.</p>}>
            <Donut data={bySource.map((r) => ({ label: sentence(r.source), value: Number(r.n) }))} sub="leads" />
          </Card>
        </div>
      )}
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
        <Card title="Recent leads" pad={false} info={<p>The 10 newest leads added in the period picked above. Click a name to open the student; View all opens the full lead list with filters.</p>} actions={canLeads && <Link href={`${base}/leads`} className="btn btn-sm">View all</Link>}>
          {!canLeads ? <Empty title="Leads are hidden for your role" desc="Ask an admin if you need access to lead records." />
          : recent.length === 0 ? <Empty title="No leads in this period" desc="Pick a longer period above, or publish a landing page or import a CSV to bring in enquiries.">{ctx.can("leads.edit") && <Link href={`${base}/leads/import`} className="btn btn-sm">Import CSV</Link>}</Empty>
          : (
            <Table head={["Lead", "Course", "Source", "Status", "Added"]}>
              {recent.map((l) => (
                <tr key={l.id}>
                  <td className="max-w-[220px]"><Link href={`${base}/leads/${l.id}`} className="block truncate font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><span className="block truncate text-xs text-mute">{l.email}</span></td>
                  <td className="max-w-[160px] truncate">{l.course ?? "—"}</td><td>{sentence(l.source)}</td><td><Badge>{l.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(l.created_at, ws.timezone)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <div className="min-w-0 space-y-3">
          {callList.length > 0 && (
            <Card title="Call these students today" icon={<Phone />} info={<ul><li>Up to 6 unpaid students with a phone number whose intent score is hot (10 or more), hottest first.</li><li>The intent score adds points for videos, demos, tests, cancelled payments and website contacts, and halves every week (Settings, Intent scoring).</li><li>Tap the phone or WA button to reach them; All hot opens Hot leads.</li></ul>} pad={false}
              actions={<Link href={`${base}/hot-leads`} className="btn btn-sm">All hot</Link>}>
              <ul className="divide-y divide-line/70">
                {callList.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1"><Link href={`${base}/leads/${l.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><span className="chip tone-red px-2 py-0.5 text-[11px]">{heatWord(Number(l.score))} · {Number(l.score)}</span></div>
                    <a href={`tel:${l.phone}`} aria-label={`Call ${l.name || l.email}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full ico ico-sky text-white hover:brightness-110"><Phone className="h-4 w-4" strokeWidth={2.3} /></a>
                    <a href={`https://wa.me/${String(l.phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name || l.email}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white shadow-sm hover:bg-green-700">WA</a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Plan usage" info={<p><b>Emails this month</b> counts sends since the 1st and resets on the date shown. The others count what you have now: contacts, team seats (pending invitations included), published pages, active workflows and storage. When a limit is full, adding more of that kind is blocked until you upgrade.</p>} actions={ctx.can("billing.manage") && <Link href={`${base}/billing`} className="btn btn-sm">Billing</Link>}>
            <div className="space-y-2.5">
              {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((key) => <Meter key={key} mb={key === "storage"} label={LIMIT_LABELS[key]} used={usage[key]} limit={limits[key]} sub={key === "sends" ? `Resets ${fmtDate(resetDate(), ws.timezone)}` : undefined} />)}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
