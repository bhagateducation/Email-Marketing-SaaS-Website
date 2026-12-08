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
import { Badge, Card, Empty, Meter, PageHeader, ScoreBadge, Stat, Table } from "@/components/ui";
import { SCORE_SQL } from "@/lib/domain";
import { Phone } from "lucide-react";
import { AreaChart, Donut, Funnel } from "@/components/charts";
import { appxStats, type EventRow } from "@/lib/appx-map";
import { eventPages } from "@/lib/event-pages";
import { money } from "@/lib/billing";
import { ChartPie, Contact, Megaphone, Rocket as RocketI, ShoppingCart, BadgeIndianRupee, TriangleAlert, XCircle } from "lucide-react";
import { sentence } from "@/lib/fmt";
import { daysOf, spanOf, spanQuery } from "@/lib/range";
import { DateRange } from "@/components/date-range";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, base = `/${slug}`;
  // Everything below follows the period picked in the date bar (default: today). Longer than 92 days: the newest 92.
  const span = spanOf(sp, ws.timezone, "today")!, capped = +span.to - +span.from > 92 * 864e5;
  const from = capped ? new Date(+span.to - 92 * 864e5) : span.from, to = span.to, per = spanQuery(span);
  const chartFrom = new Date(Math.min(+from, +to - 7 * 864e5)), chartDays = daysOf(chartFrom, to, ws.timezone), inPeriod = new Set(daysOf(from, to, ws.timezone));
  const canLeads = ctx.can("leads.view");
  const pFrom = new Date(+from - (+to - +from)); // the period just before, the same length: every number shows its change against it
  // Cache keys by the minute: "today" ends at this very moment, so keyed by the millisecond it would never be reused.
  const m = (d: Date) => Math.floor(+d / 60_000);
  const chg = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : a > 0 ? Infinity : null);
  const [kRow, limits, usage, recent, ev, callList, pRow, pEv, cohort, bySource, failed24] = await Promise.all([memo(`dk|${id}|${m(from)}|${m(to)}`, 60_000, () => one(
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
  ctx.can("reports.view") ? (memo(`dash|${id}|${m(chartFrom)}|${m(to)}`, 60_000, () => eventPages("SELECT id,event,created_at,payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND event IN ('purchase','refund','signup','payment-cancelled') AND created_at >= ? AND created_at < ?", [id, chartFrom, to])) as Promise<EventRow[]>) : [],
  // Who to call today: unpaid students most likely to buy, with a phone number.
  canLeads ? memo(`dcall|${id}`, 60_000, () => q(`SELECT l.id, l.name, l.email, l.phone, ${SCORE_SQL} score FROM leads l WHERE l.workspace_id=? AND l.phone IS NOT NULL AND l.phone <> ''
      AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') AND l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY)
      HAVING score >= 50 ORDER BY score DESC, l.id DESC LIMIT 6`, [id])) : [], // "hot" everywhere = lead score 50+
  memo(`dp|${id}|${m(pFrom)}|${m(from)}`, 60_000, () => one(`SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) newLeads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks`,
    [id, pFrom, from, id, pFrom, from, id, pFrom, from, id, pFrom, from])), // a failing query shows the error page (with Retry), never made-up zeros
  ctx.can("reports.view") ? (memo(`dashp|${id}|${m(pFrom)}|${m(from)}`, 60_000, () => eventPages("SELECT id,event,created_at,payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND event IN ('purchase','refund','signup','payment-cancelled') AND created_at >= ? AND created_at < ?", [id, pFrom, from])) as Promise<EventRow[]>) : [],
  // The leads added in this period and how far they have got, so "per 100 new leads" has a picture: emailed, clicked, enrolled (so far).
  canLeads ? memo(`dc|${id}|${m(from)}|${m(to)}`, 60_000, () => one(
    `SELECT COUNT(*) leads, COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.status='sent')),0) emailed,
            COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.clicked_at IS NOT NULL)),0) clicked,
            COALESCE(SUM(EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')),0) enrolled
     FROM leads l WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ?`, [id, from, to])) : null,
  canLeads ? memo(`ds|${id}|${m(from)}|${m(to)}`, 60_000, () => q("SELECT source, COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ? GROUP BY source ORDER BY n DESC LIMIT 12", [id, from, to]).catch(() => [])) : [],
  // Things that need a person today: failed emails in the last 24 h.
  ctx.can("campaigns.manage") ? memo(`df|${id}`, 60_000, () => one("SELECT COUNT(*) n FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)", [id])).then((r) => Number(r?.n ?? 0)) : 0,
  ]);
  const k = kRow!;
  const attention: [string, string, string][] = [];
  if (failed24 > 0) attention.push([`${failed24.toLocaleString("en-IN")} emails failed in 24 hours`, `${base}/reports?range=today`, "Why and retarget"]);
  if (k.pendingApps > 0 && ctx.can("scholarships.review")) attention.push([`${k.pendingApps} scholarship application${k.pendingApps > 1 ? "s" : ""} waiting`, `${base}/offers?tab=scholarships`, "Review"]);
  if (callList.length > 0) attention.push([`${callList.length}+ hot students are waiting for a call`, `${base}/leads?smart=hot_score_not_bought`, "Open list"]);
  const st = appxStats(ev, { tz: ws.timezone });
  const pSt = appxStats(pEv, { tz: ws.timezone }), pSum = (k: "revenue" | "purchases" | "signups" | "cancelled") => pSt.series.reduce((a, d) => a + (d[k] ?? 0), 0);
  const pk = pRow;
  const byDay = new Map(st.series.map((d) => [d.label, d]));
  const sum = (k: "revenue" | "purchases" | "signups" | "cancelled") => st.series.filter((d) => inPeriod.has(d.label)).reduce((a, d) => a + (d[k] ?? 0), 0);
  const setupLeft = ws.onboarding_step < 6 && ctx.can("settings.manage") && ctx.access === "full" && !ctx.support;
  // First visit after choosing a plan: the guided setup comes first. "Skip setup" ends it for good; Settings keeps a link to it.
  if (setupLeft) redirect(`${base}/onboarding`);

  return (
    <>
      <PageHeader info={HELP.dashboard} icon={<LayoutDashboardIcon />} tone="blue" title={`Welcome, ${ctx.user.name.split(" ")[0]}`} desc={`${ws.name} · ${ws.timezone} · ${span.label}${capped ? " (newest 92 days of your range)" : ""}`}>
        <DateRange href={base} span={span} />
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-3.5 w-3.5" />Add lead</Link>}
      </PageHeader>
      {attention.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Needs attention">
          {attention.map(([t, href, cta]) => <Link key={t} href={href} className="flex min-w-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900 hover:bg-amber-100"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500 text-white"><TriangleAlert className="h-3 w-3" strokeWidth={2.5} /></span><span className="min-w-0">{t}</span><b className="shrink-0 underline">{cta}</b></Link>)}
        </div>
      )}
      {setupLeft && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><Rocket className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-ink">Finish setting up your workspace</div><div className="text-[12px]">Step {Math.min(5, ws.onboarding_step + 1)} of 5: branding, team, sender, first page and first workflow.</div></div>
          <Link href={`${base}/onboarding`} className="btn-primary btn-sm">Continue setup</Link>
        </div>
      )}
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href={`${base}/leads?${per}`} label="New leads" change={pk ? chg(k.newLeads, pk.newLeads) : null} value={Number(k.newLeads).toLocaleString("en-IN")} sub={`${Number(k.leads).toLocaleString("en-IN")} leads in total`} icon={<Users />} tone="blue" />
        <Stat href={`${base}/enrollments?${per}`} label="Enrollments" change={pk ? chg(k.enr, pk.enr) : null} value={k.enr} sub={k.newLeads ? `${Math.round((k.enr / k.newLeads) * 100)} per 100 new leads` : "No new leads in this period"} icon={<GraduationCap />} tone="green" />
        <Stat href={`${base}/emails?tab=log&status=sent&${per}`} label="Emails sent" change={pk ? chg(k.sent, pk.sent) : null} value={Number(k.sent).toLocaleString("en-IN")} icon={<Mail />} tone="purple" />
        <Stat href={`${base}/emails?tab=log&status=clicked&${per}`} label="Email clicks" change={pk ? chg(k.clicks, pk.clicks) : null} value={k.clicks} sub={k.sent ? `${((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((k.clicks / k.sent) * 100)}% click rate` : undefined} icon={<MousePointerClick />} tone="orange" />
      </div>
      {ctx.can("reports.view") && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
          <Card title="Your app activity" info={<ul><li>Per day in your timezone, from your Appx webhooks: sales (purchase amounts before refunds) and new app signups.</li><li>Covers the period picked above, and at least the last 7 days.</li><li>The tiles beside it add up the same events for the period only, with the change against the period before.</li></ul>} sub={`${chartDays[0].slice(8)}/${chartDays[0].slice(5, 7)} – ${chartDays[chartDays.length - 1].slice(8)}/${chartDays[chartDays.length - 1].slice(5, 7)}`} icon={<ChartPie />} actions={<Link href={`${base}/appx-analytics`} className="btn btn-sm">Analytics</Link>}>
            {ev.length === 0 ? <Empty title="No app activity yet" desc="Sales and signups from your Appx webhooks show here." /> : <AreaChart height={220} per="day" labels={chartDays.map((d) => d.slice(8) + "/" + d.slice(5, 7))} series={[{ name: "Sales (₹)", color: "#10b981", values: chartDays.map((d) => byDay.get(d)?.revenue ?? 0), money: true }, { name: "Signups", color: "#6366f1", values: chartDays.map((d) => byDay.get(d)?.signups ?? 0), axis: "right" }]} />}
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
      <div className="stagger mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["/growth", "Growth plan", "Ranked next steps", RocketI, "from-pink-500 to-rose-500"], ["/emails", "Email Marketing", "Live sending, reports and campaigns", Contact, "from-emerald-500 to-teal-500"], ["/campaigns", "New campaign", "Email a non-paid batch", Megaphone, "from-sky-500 to-blue-600"], ["/appx-analytics?tab=ads", "Ads & ROI", "See what ads return", ChartPie, "from-amber-500 to-orange-500"]] as const).map(([href, l, d, Icon, g]) => (
          <Link key={href} href={base + href} className="card lift group flex min-w-0 items-center gap-3 p-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm transition group-hover:scale-105 ${g}`}><Icon className="h-[18px] w-[18px]" strokeWidth={2.3} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-semibold text-ink">{l}</span><span className="block truncate text-[11.5px] text-mute">{d}</span></span>
          </Link>
        ))}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
        <Card title="Recent leads" pad={false} info={<p>The 10 newest leads added in the period picked above. Click a name to open the student; View all opens the full lead list with filters.</p>} actions={canLeads && <Link href={`${base}/leads`} className="btn btn-sm">View all</Link>}>
          {!canLeads ? <Empty title="Leads are hidden for your role" desc="Ask an admin if you need access to lead records." />
          : recent.length === 0 ? <Empty title="No leads in this period" desc="Pick a longer period above, or publish a landing page or import a CSV to bring in enquiries.">{ctx.can("leads.edit") && <Link href={`${base}/leads/import`} className="btn btn-sm">Import CSV</Link>}</Empty>
          : (
            <Table head={["Lead", "Course", "Source", "Status", "Added"]}>
              {recent.map((l) => (
                <tr key={l.id}>
                  <td className="max-w-[220px]"><Link href={`${base}/leads/${l.id}`} className="block truncate font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><span className="block truncate text-[11px] text-mute">{l.email}</span></td>
                  <td className="max-w-[160px] truncate">{l.course ?? "—"}</td><td>{sentence(l.source)}</td><td><Badge>{l.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(l.created_at, ws.timezone)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <div className="min-w-0 space-y-3">
          {callList.length > 0 && (
            <Card title="Call these students today" icon={<Phone />} info={<ul><li>The 6 leads added in the last 60 days with a phone number and no enrollment, highest lead score first.</li><li>The score adds points for a cancelled payment, a hot status from Appx, a demo, a good test score, email opens and clicks in the last 30 days, and joining this week.</li><li>Tap the phone or WA button to reach them; All hot lists every unpaid student scoring 50 or more.</li></ul>} pad={false}
              actions={<Link href={`${base}/leads?smart=hot_score_not_bought`} className="btn btn-sm">All hot</Link>}>
              <ul className="divide-y divide-line/70">
                {callList.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1"><Link href={`${base}/leads/${l.id}`} className="block truncate text-[12.5px] font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><ScoreBadge score={Number(l.score)} /></div>
                    <a href={`tel:${l.phone}`} aria-label={`Call ${l.name || l.email}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm hover:brightness-110"><Phone className="h-4 w-4" strokeWidth={2.3} /></a>
                    <a href={`https://wa.me/${String(l.phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name || l.email}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-[11px] font-bold text-white shadow-sm hover:bg-green-700">WA</a>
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
