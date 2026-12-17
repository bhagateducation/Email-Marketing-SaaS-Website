import { Suspense } from "react";
import Link from "@/components/panel-link";
import { redirect } from "next/navigation";
import { LayoutDashboard, MessageCircle, Phone, ShoppingBag, UserPlus } from "lucide-react";
import { HELP } from "@/components/help";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { fast } from "@/lib/fast";
import { memoTime } from "@/lib/memo";
import { limitsFor, money, usageFor } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { fmtMb, sentence } from "@/lib/fmt";
import { HOT_BASE, JOINED_BASE, JOINED_SCORE } from "@/lib/domain";
import { CALL_DUE_SQL } from "@/lib/call-log";
import { SCORED_FROM, waNumber } from "@/lib/hot-leads";
import { appActivity, type DayActivity } from "@/lib/app-activity";
import { clickSales } from "@/lib/email-sales";
import { latestSales } from "@/lib/sales-report";
import { daysOf, spanOf, spanQuery } from "@/lib/range";
import { Card, Empty, PageHeader, ScoreBadge, Badge, Table } from "@/components/ui";
import { OverviewSkeleton } from "@/components/overview-skeleton";
import { OverviewGrid } from "@/components/overview-grid";
import { DateRange } from "@/components/date-range";
import { SaleEmailCell, SaleType } from "@/components/sale-cells";

export const metadata = { title: "Dashboard" };
const num = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const Wait = ({ h, label }: { h: string; label: string }) => <div className={`skeleton ${h}`} role="status" aria-label={label} />;

/**
 * The overview: money, new students and email for one period, who to call, and the newest sales. Everything else has its own page.
 * Each part is drawn as soon as its own numbers are ready, opens from the last known answer, and corrects itself (lib/fast.ts).
 */
export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, tz = ws.timezone, base = `/${slug}`;
  if (ws.onboarding_step < 6 && ctx.can("settings.manage") && ctx.access === "full" && !ctx.support) redirect(`${base}/onboarding`);
  // Everything follows the period picked in the date bar (default: today). Longer than 92 days: the newest 92.
  const span = spanOf(sp, tz, "today") ?? spanOf({}, tz, "today")!, capped = +span.to - +span.from > 92 * 864e5;
  const from = capped ? new Date(+span.to - 92 * 864e5) : span.from, to = span.to, per = spanQuery(span), when = span.label.toLowerCase();
  const before = new Date(+from - (+to - +from)); // the period just before, the same length: every number shows its change against it
  const key = (part: string) => `ov|${id}|${tz}|${part}|${memoTime(from)}|${memoTime(to)}`;
  const canLeads = ctx.can("leads.view"), canReports = ctx.can("reports.view"), canMail = ctx.can("campaigns.manage");

  const counts = (a: Date, b: Date) => one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks`, [id, a, b, id, a, b, id, a, b, id, a, b]);

  const attention = async () => {
    const [r, use, lim] = await fast(`ov|${id}|todo`, id, () => Promise.all([
      one(`SELECT (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)) failed,
                  (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') apps`, [id, id]), usageFor(id), limitsFor(id)]));
    const items: [string, string, string][] = [];
    if (canMail && Number(r?.failed)) items.push([`${num(r!.failed)} emails failed in 24 hours`, `${base}/reports?range=today`, "See why"]);
    if (ctx.can("scholarships.review") && Number(r?.apps)) items.push([`${num(r!.apps)} scholarship application${Number(r!.apps) > 1 ? "s" : ""} waiting`, `${base}/offers?tab=scholarships`, "Review"]);
    if (ctx.can("settings.manage") && use.storage >= lim.storage * 0.8) items.push([`Storage is ${Math.min(100, Math.round((use.storage / lim.storage) * 100))}% full (${fmtMb(use.storage)} of ${fmtMb(lim.storage)})`, `${base}/storage`, "Free up space"]);
    return { items, contacts: use.contacts };
  };

  // Unpaid students most likely to buy, with a phone number and due a call. Emails add at most 20 points, so under HOT_BASE nobody reaches 50.
  const Calls = async () => {
    const list = await fast(`dcall|${id}`, id, () => q(`SELECT l.id, l.name, l.email, l.phone, ${JOINED_SCORE} score, h.top_course FROM ${SCORED_FROM} WHERE l.workspace_id=?
      AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') AND l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY)
      AND ${CALL_DUE_SQL} AND ${JOINED_BASE} >= ${HOT_BASE} HAVING score >= 50 ORDER BY score DESC, h.seen_at DESC, l.id DESC LIMIT 6`, [id]));
    return (
      <Card title="Call these students" icon={<Phone />} pad={false} actions={<Link href={`${base}/hot-leads`} className="btn btn-sm">All hot leads</Link>} info={<p>The 6 students added in the last 60 days who have not bought yet and have the highest score, with a phone number. Someone called recently is left out until their next call is due.</p>}>
        {list.length === 0 ? <Empty title="Nobody is due a call" desc="Students who cancel a payment, book demos or watch videos show here." /> : (
          <ul className="divide-y divide-line/70">
            {list.map((l) => (
              <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1"><Link href={`${base}/hot-leads?student=${l.id}`} className="break-words text-[13px] font-semibold text-ink hover:text-brand">{l.name || l.email}</Link> <ScoreBadge score={Number(l.score)} />{l.top_course && <div className="break-words text-[12px] text-mute">{l.top_course}</div>}</div>
                <a href={`tel:${l.phone}`} aria-label={`Call ${l.name || l.email}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] tone-blue"><Phone className="h-4 w-4" /></a>
                <a href={`https://wa.me/${waNumber(String(l.phone))}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name || l.email}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] tone-green"><MessageCircle className="h-4 w-4" /></a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  };

  const Numbers = async () => {
    const chartFrom = new Date(Math.min(+from, +to - 7 * 864e5)), days = daysOf(chartFrom, to, tz), inPeriod = new Set(daysOf(from, to, tz)), none = new Map<string, DayActivity>();
    const [now, was, act, actWas, mail, cohort, sources, alerts] = await Promise.all([
      fast(key("now"), id, () => counts(from, to)), fast(key("was"), id, () => counts(before, from)),
      canReports ? fast(key("act"), id, () => appActivity(id, tz, chartFrom, to)) : none,
      canReports ? fast(key("actwas"), id, () => appActivity(id, tz, before, from)) : none,
      canReports && canMail ? fast(key("mail"), id, () => clickSales(id, { from, to })) : null,
      canLeads ? fast(key("cohort"), id, () => one(
        `SELECT COUNT(*) leads, COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.status='sent')),0) emailed,
            COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.clicked_at IS NOT NULL)),0) clicked,
            COALESCE(SUM(EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')),0) enrolled
         FROM leads l WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ?`, [id, from, to])) : null,
      canLeads ? fast(key("sources"), id, () => q("SELECT source, COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ? GROUP BY source ORDER BY n DESC LIMIT 12", [id, from, to])) : [],
      attention(),
    ]);
    const sum = (k: keyof DayActivity) => [...act].reduce((a, [day, d]) => a + (inPeriod.has(day) ? d[k] : 0), 0);
    const sumWas = (k: keyof DayActivity) => [...actWas.values()].reduce((a, d) => a + d[k], 0);
    const totals = (row: NonNullable<typeof now>, count: typeof sum) => ({
      leads: Number(row.leads), enrollments: Number(row.enr), sent: Number(row.sent), clicks: Number(row.clicks),
      revenue: count("revenue"), purchases: count("purchases"), signups: count("signups"), cancelled: count("cancelled"),
    });
    return <OverviewGrid base={base} query={per} period={span.label} attention={alerts.items}
      days={canReports ? days.map(date => ({ date, ...(act.get(date) ?? { revenue: 0, purchases: 0, signups: 0, cancelled: 0 }) })) : []}
      totals={totals(now!, sum)} previous={totals(was!, sumWas)}
      emailSales={mail ? { amount: money(mail.revenue), count: mail.purchases } : null}
      allLeads={Number(alerts.contacts)} sources={sources.map(r => ({ name: sentence(r.source), n: Number(r.n) }))}
      cohort={cohort ? [Number(cohort.leads), Number(cohort.emailed), Number(cohort.clicked), Number(cohort.enrolled)] : null}
      access={{ leads: canLeads, reports: canReports, email: canMail, enrollments: ctx.can("enrollments.manage") }} />;
  };

  const Latest = async () => {
    const sales = await fast(key("sales"), id, () => latestSales(id, from, to));
    return (
      <Card title="Latest sales" icon={<ShoppingBag />} pad={false} sub={`The newest paid enrollments, ${when}, and the email clicked before each one`} actions={<Link href={`${base}/sales?${per}`} className="btn btn-sm">All email sales</Link>}>
        {sales.length === 0 ? <Empty title="No sales in this period" desc="Pick a longer period above." /> : (
          <Table head={[...(canLeads ? ["Student"] : []), "Amount", "Course", "Type", "Email that was sent", "Purchased"]}>
            {sales.map((r) => (
              <tr key={r.id}>
                {canLeads && <td className="max-w-[180px] break-words">{r.lead_id ? <Link href={`${base}/leads/${r.lead_id}`} className="font-semibold text-ink hover:text-brand">{r.student || r.email}</Link> : "Deleted student"}</td>}
                <td className="font-bold tabular-nums text-[var(--ok-ink)]">{money(Number(r.amount))}</td>
                <td className="max-w-[220px] break-words">{r.product ?? "Archived course"}</td>
                <td><SaleType sale={r} /></td>
                <td><SaleEmailCell sale={r} tz={tz} subject={canLeads} /></td>
                <td className="whitespace-nowrap">{fmtDate(r.purchased, tz, true)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    );
  };

  const Recent = async () => {
    const recent = await q("SELECT l.id, l.name, l.email, l.status, l.source, l.created_at, c.name course FROM leads l LEFT JOIN courses c ON c.id=l.course_id AND c.workspace_id=l.workspace_id WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? ORDER BY l.id DESC LIMIT 10", [id, from, to]);
    return (
        <Card title="Recent leads" pad={false} info={<p>The 10 newest leads added in the period picked above. Click a name to open the student; View all opens the full lead list with filters.</p>} actions={canLeads && <Link href={`${base}/leads`} className="btn btn-sm">View all</Link>}>
          {!canLeads ? <Empty title="Leads are hidden for your role" desc="Ask an admin if you need access to lead records." />
          : recent.length === 0 ? <Empty title="No leads in this period" desc="Pick a longer period above, or publish a landing page or import a CSV to bring in enquiries.">{ctx.can("leads.edit") && <Link href={`${base}/leads/import`} className="btn btn-sm">Import CSV</Link>}</Empty>
          : (
            <Table head={["Lead", "Course", "Source", "Status", "Added"]}>
              {recent.map((l) => (
                <tr key={l.id}>
                  <td className="max-w-[220px]"><Link href={`${base}/leads/${l.id}`} className="block break-words font-semibold text-ink hover:text-brand">{l.name || l.email}</Link><span className="block break-words text-[11px] text-mute">{l.email}</span></td>
                  <td className="max-w-[160px] break-words">{l.course ?? "—"}</td><td>{sentence(l.source)}</td><td><Badge>{l.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(l.created_at, ws.timezone)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
    );
  };

  return (
    <>
      <PageHeader info={HELP.dashboard} icon={<LayoutDashboard />} tone="blue" title="Overview" desc={`${ws.name}, ${when}${capped ? " (the newest 92 days)" : ""}`}>
        <DateRange href={base} span={span} />
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-4 w-4" />Add lead</Link>}
      </PageHeader>
      <div className="grid gap-3">
        <Suspense fallback={<OverviewSkeleton leads={canLeads} reports={canReports} />}>{Numbers()}</Suspense>
        {canReports && <Suspense fallback={<Wait h="h-80" label="Loading the latest sales" />}>{Latest()}</Suspense>}
        {canLeads && <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Suspense fallback={<Wait h="h-80" label="Loading new leads" />}>{Recent()}</Suspense>
          <Suspense fallback={<Wait h="h-80" label="Loading who to call" />}>{Calls()}</Suspense>
        </div>}
      </div>
    </>
  );
}
