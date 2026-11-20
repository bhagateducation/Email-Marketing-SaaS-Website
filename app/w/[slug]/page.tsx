import Link from "next/link";
import { HELP } from "@/components/help";
import { LayoutDashboard as LayoutDashboardIcon } from "lucide-react";
import { GraduationCap, Mail, MousePointerClick, Rocket, UserPlus, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { LIMIT_LABELS, limitsFor, resetDate, usageFor, type Limits } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Meter, NewBadge, PageHeader, ScoreBadge, Stat, Table } from "@/components/ui";
import { SCORE_SQL } from "@/lib/domain";
import { Phone } from "lucide-react";
import { AreaChart } from "@/components/charts";
import { appxStats, type EventRow } from "@/lib/appx-map";
import { money } from "@/lib/billing";
import { ChartPie, Contact, Megaphone, Rocket as RocketI, ShoppingCart, BadgeIndianRupee, XCircle } from "lucide-react";
import { LabelIcon } from "@/components/icons";
import { sentence } from "@/lib/fmt";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, base = `/${slug}`;
  const canLeads = ctx.can("leads.view");
  const [kRow, limits, usage, recent, ev, callList] = await Promise.all([one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=?) leads,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)) new7,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) enr30,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) sent30,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) clicks30,
            (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') pendingApps`,
    [id, id, id, id, id, id],
  ), limitsFor(id), usageFor(id),
  canLeads ? q("SELECT l.id, l.name, l.email, l.status, l.source, l.created_at, c.name course FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE l.workspace_id=? ORDER BY l.id DESC LIMIT 6", [id]) : [],
  // Last 14 days of app activity for the trend chart and today's numbers.
  ctx.can("reports.view") ? (q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND event IN ('purchase','refund','signup','payment-cancelled') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 14 DAY) ORDER BY id LIMIT 50000", [id]) as Promise<EventRow[]>) : [],
  // Who to call today: unpaid students most likely to buy, with a phone number.
  canLeads ? q(`SELECT l.id, l.name, l.email, l.phone, ${SCORE_SQL} score FROM leads l WHERE l.workspace_id=? AND l.phone IS NOT NULL AND l.phone <> ''
      AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') AND l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY)
      ORDER BY score DESC, l.id DESC LIMIT 6`, [id]) : [],
  ]);
  const k = kRow!;
  const st = appxStats(ev, { tz: ws.timezone });
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: ws.timezone }).format(new Date());
  const today = st.series.find((d) => d.label === todayKey);
  const days = Array.from({ length: 14 }, (_, i) => new Intl.DateTimeFormat("en-CA", { timeZone: ws.timezone }).format(new Date(Date.now() - (13 - i) * 864e5)));
  const byDay = new Map(st.series.map((d) => [d.label, d]));
  const setupLeft = ws.onboarding_step < 6 && ctx.can("settings.manage") && ctx.access === "full";

  return (
    <>
      <PageHeader info={HELP.dashboard} icon={<LayoutDashboardIcon />} tone="blue" title={`Welcome, ${ctx.user.name.split(" ")[0]}`} desc={`${ws.name} · ${ws.timezone}`}>
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-3.5 w-3.5" />Add lead</Link>}
      </PageHeader>
      {setupLeft && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><Rocket className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink"><LabelIcon text="Launch" />Finish setting up your workspace</div><div className="text-[12px]">Step {Math.min(5, ws.onboarding_step + 1)} of 5: branding, team, sender, first page and first workflow.</div></div>
          <Link href={`${base}/onboarding`} className="btn-primary btn-sm">Continue setup</Link>
        </div>
      )}
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href={`${base}/leads`} label="Total leads" value={Number(k.leads).toLocaleString("en-IN")} sub={`${k.new7} new in 7 days`} icon={<Users />} tone="blue" />
        <Stat href={`${base}/enrollments`} label="Enrollments (30 days)" value={k.enr30} sub={k.leads ? `${Math.round((k.enr30 / k.leads) * 100)}% of all leads` : "No leads yet"} icon={<GraduationCap />} tone="green" />
        <Stat href={`${base}/emails?tab=log&status=sent`} label="Emails sent (30 days)" value={Number(k.sent30).toLocaleString("en-IN")} icon={<Mail />} tone="purple" />
        <Stat href={`${base}/emails?tab=log&status=clicked`} label="Email clicks (30 days)" value={k.clicks30} sub={k.sent30 ? `${Math.round((k.clicks30 / k.sent30) * 100)}% click rate` : undefined} icon={<MousePointerClick />} tone="orange" />
      </div>
      {ctx.can("reports.view") && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
          <Card title="Your app, last 14 days" icon={<ChartPie />} actions={<Link href={`${base}/appx-analytics`} className="btn btn-sm">Analytics</Link>}>
            {ev.length === 0 ? <Empty title="No app activity yet" desc="Sales and signups from your Appx webhooks show here." /> : <AreaChart independent height={160} labels={days.map((d) => d.slice(8) + "/" + d.slice(5, 7))} series={[{ name: "Sales (₹)", color: "#10b981", values: days.map((d) => byDay.get(d)?.revenue ?? 0), money: true }, { name: "Signups", color: "#6366f1", values: days.map((d) => byDay.get(d)?.signups ?? 0) }]} />}
          </Card>
          <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-1">
            <Stat href={`${base}/enrollments`} label="Sales today" value={money(today?.revenue ?? 0)} sub={`${today?.purchases ?? 0} orders`} icon={<BadgeIndianRupee />} tone="green" />
            <Stat href={`${base}/leads?source=appx_signup`} label="Signups today" value={String(today?.signups ?? 0)} icon={<ShoppingCart />} tone="blue" />
            <Stat href={`${base}/leads?smart=cancelled_not_bought`} label="Cancelled today" value={String(today?.cancelled ?? 0)} sub="Payment recovery follows up" icon={<XCircle />} tone="orange" />
          </div>
        </div>
      )}
      <div className="stagger mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["/growth", "Growth plan", "Ranked next steps", RocketI, "from-pink-500 to-rose-500", false], ["/emails", "Email hub", "Delivery, opens and sales", Contact, "from-emerald-500 to-teal-500", false], ["/campaigns", "New campaign", "Email a non-paid batch", Megaphone, "from-indigo-500 to-violet-500", false], ["/appx-analytics?tab=ads", "Ads & ROI", "See what ads return", ChartPie, "from-amber-500 to-orange-500", false]] as const).map(([href, l, d, Icon, g, isNew]) => (
          <Link key={href} href={base + href} className="card lift group flex items-center gap-3 p-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm transition group-hover:scale-105 ${g}`}><Icon className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0"><span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">{l}{isNew && <NewBadge />}</span><span className="block truncate text-[11.5px] text-mute">{d}</span></span>
          </Link>
        ))}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
        <Card title="Recent leads" pad={false} actions={canLeads && <Link href={`${base}/leads`} className="btn btn-sm">View all</Link>}>
          {!canLeads ? <Empty title="Leads are hidden for your role" desc="Ask an admin if you need access to lead records." />
          : recent.length === 0 ? <Empty title="No leads yet" desc="Publish a landing page or import a CSV to bring in your first enquiries.">{ctx.can("leads.edit") && <Link href={`${base}/leads/import`} className="btn btn-sm">Import CSV</Link>}</Empty>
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
            <Card title="Call these students today" icon={<Phone />} info={<p>Unpaid students from the last 60 days with the highest lead score: demos, cancelled payments, top test scores and recent email clicks. A call within a day converts far better than email alone.</p>} pad={false}
              actions={<Link href={`${base}/customers?bought=hot`} className="btn btn-sm">All hot</Link>}>
              <ul className="divide-y divide-line/70">
                {callList.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1"><Link href={`${base}/leads/${l.id}`} className="block truncate text-[12.5px] font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><ScoreBadge score={Number(l.score)} /></div>
                    <a href={`tel:${l.phone}`} aria-label={`Call ${l.name || l.email}`} className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100"><Phone className="h-4 w-4" /></a>
                    <a href={`https://wa.me/${String(l.phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name || l.email}`} className="flex h-8 w-8 items-center justify-center rounded-full bg-green-50 text-[11px] font-bold text-green-700 hover:bg-green-100">WA</a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Plan usage" actions={ctx.can("billing.manage") && <Link href={`${base}/billing`} className="btn btn-sm">Billing</Link>}>
            <div className="space-y-2.5">
              {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((key) => <Meter key={key} mb={key === "storage"} label={LIMIT_LABELS[key]} used={usage[key]} limit={limits[key]} sub={key === "sends" ? `Resets ${fmtDate(resetDate(), ws.timezone)}` : undefined} />)}
            </div>
          </Card>
          {k.pendingApps > 0 && ctx.can("scholarships.review") && (
            <Card title="Needs review"><p className="text-[12.5px]">{k.pendingApps} scholarship application{k.pendingApps > 1 ? "s" : ""} waiting.</p><Link href={`${base}/offers?tab=scholarships`} className="btn btn-sm mt-2">Open review queue</Link></Card>
          )}
        </div>
      </div>
    </>
  );
}
