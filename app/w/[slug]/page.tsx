import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeIndianRupee, ChartPie, GraduationCap, LayoutDashboard, Mail, MessageCircle, MousePointerClick, Phone, ShoppingBag, TriangleAlert, UserPlus, Users, XCircle } from "lucide-react";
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
import { Card, Empty, PageHeader, ScoreBadge, Stat, Table } from "@/components/ui";
import { AreaChart, Donut, Spark } from "@/components/charts";
import { DateRange } from "@/components/date-range";
import { SaleEmailCell, SaleType } from "@/components/sale-cells";

export const metadata = { title: "Dashboard" };
const num = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const chg = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : a > 0 ? Infinity : null);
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
  const key = (part: string) => `ov|${id}|${part}|${memoTime(from)}|${memoTime(to)}`;
  const canLeads = ctx.can("leads.view"), canReports = ctx.can("reports.view"), canMail = ctx.can("campaigns.manage");

  const counts = (a: Date, b: Date) => one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks`, [id, a, b, id, a, b, id, a, b, id, a, b]);

  const Attention = async () => {
    const [r, use, lim] = await fast(`ov|${id}|todo`, id, () => Promise.all([
      one(`SELECT (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)) failed,
                  (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') apps`, [id, id]), usageFor(id), limitsFor(id)]));
    const items: [string, string, string][] = [];
    if (canMail && Number(r?.failed)) items.push([`${num(r!.failed)} emails failed in 24 hours`, `${base}/reports?range=today`, "See why"]);
    if (ctx.can("scholarships.review") && Number(r?.apps)) items.push([`${num(r!.apps)} scholarship application${Number(r!.apps) > 1 ? "s" : ""} waiting`, `${base}/offers?tab=scholarships`, "Review"]);
    if (ctx.can("settings.manage") && use.storage >= lim.storage * 0.8) items.push([`Storage is ${Math.min(100, Math.round((use.storage / lim.storage) * 100))}% full (${fmtMb(use.storage)} of ${fmtMb(lim.storage)})`, `${base}/storage`, "Free up space"]);
    return items.length ? (
      <div className="mb-3 flex flex-wrap gap-2" aria-label="Needs attention">
        {items.map(([text, href, cta]) => <Link key={href} href={href} className="flex min-w-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 hover:bg-amber-100"><TriangleAlert className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0">{text}</span><b className="shrink-0 underline">{cta}</b></Link>)}
      </div>
    ) : null;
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
    const [now, was, act, actWas, mail] = await Promise.all([
      fast(key("now"), id, () => counts(from, to)), fast(key("was"), id, () => counts(before, from)),
      canReports ? fast(key("act"), id, () => appActivity(id, tz, chartFrom, to)) : none,
      canReports ? fast(key("actwas"), id, () => appActivity(id, tz, before, from)) : none,
      canReports && canMail ? fast(key("mail"), id, () => clickSales(id, { from, to })) : null,
    ]);
    const sum = (k: keyof DayActivity) => [...act].reduce((a, [day, d]) => a + (inPeriod.has(day) ? d[k] : 0), 0);
    const sumWas = (k: keyof DayActivity) => [...actWas.values()].reduce((a, d) => a + d[k], 0);
    const line = (k: keyof DayActivity, color: string) => <Spark color={color} values={days.map((d) => act.get(d)?.[k] ?? 0)} />;
    const sent = Number(now!.sent), clicks = Number(now!.clicks);
    return (
      <div>
        <div className={`mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 ${canReports ? "xl:grid-cols-6" : ""}`}>
          {canReports && <>
            <Stat href={`${base}/enrollments?${per}`} label="Sales" value={money(sum("revenue"))} change={chg(sum("revenue"), sumWas("revenue"))} sub={`${num(sum("purchases"))} orders`} icon={<BadgeIndianRupee />} tone="green" spark={line("revenue", "var(--ok)")} />
            <Stat href={`${base}/leads?source=appx_signup&${per}`} label="App signups" value={num(sum("signups"))} change={chg(sum("signups"), sumWas("signups"))} icon={<UserPlus />} tone="blue" spark={line("signups", "var(--primary)")} />
            <Stat href={`${base}/leads?smart=cancelled_not_bought&${per}`} label="Cancelled payments" invert value={num(sum("cancelled"))} change={chg(sum("cancelled"), sumWas("cancelled"))} icon={<XCircle />} tone="red" spark={line("cancelled", "var(--bad)")} />
          </>}
          <Stat href={`${base}/leads?${per}`} label="New leads" value={num(now!.leads)} change={chg(Number(now!.leads), Number(was!.leads))} icon={<Users />} tone="blue" />
          {!canReports && <Stat href={`${base}/enrollments?${per}`} label="Enrollments" value={num(now!.enr)} change={chg(Number(now!.enr), Number(was!.enr))} icon={<GraduationCap />} tone="green" />}
          <Stat href={`${base}/emails?tab=log&status=sent&${per}`} label="Emails sent" value={num(sent)} change={chg(sent, Number(was!.sent))} sub={sent ? `${num(clicks)} clicks` : undefined} icon={<Mail />} tone="purple" />
          {mail && <Stat href={`${base}/sales?${per}`} label="Sales from email" value={money(mail.revenue)} sub={`${num(mail.purchases)} ${mail.purchases === 1 ? "sale" : "sales"} after a click`} icon={<MousePointerClick />} tone="orange" />}
        </div>
        <div className={`grid items-start gap-3 ${canReports && canLeads ? "xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
          {canReports && (
            <Card title="Sales and signups" icon={<BadgeIndianRupee />} sub={`Each day from ${fmtDate(chartFrom, tz)}. Hover a day for its numbers.`} info={<p>From your Appx webhooks, per day in your timezone: purchase amounts before refunds, and new app signups. It covers the period picked above and at least the last 7 days.</p>}>
              {act.size === 0 ? <Empty title="No app activity yet" desc="Sales and signups from your Appx webhooks show here." />
                : <AreaChart height={220} per="day" labels={days.map((d) => d.slice(8) + "/" + d.slice(5, 7))} series={[{ name: "Sales (₹)", color: "#10b981", values: days.map((d) => act.get(d)?.revenue ?? 0), money: true }, { name: "Signups", color: "#5a63ea", values: days.map((d) => act.get(d)?.signups ?? 0), axis: "right" }]} />}
            </Card>
          )}
          {canLeads && <Suspense fallback={<Wait h="h-80" label="Loading who to call" />}>{Calls()}</Suspense>}
        </div>
      </div>
    );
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

  const Sources = async () => {
    const rows = await fast(key("sources"), id, () => q("SELECT source, COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ? GROUP BY source ORDER BY n DESC LIMIT 12", [id, from, to]));
    return (
      <Card title="Where new leads came from" icon={<ChartPie />} sub={span.label}>
        {rows.length === 0 ? <Empty title="No new leads in this period" /> : <div className="max-w-2xl"><Donut data={rows.map((r) => ({ label: sentence(r.source), value: Number(r.n) }))} sub="leads" /></div>}
      </Card>
    );
  };

  return (
    <>
      <PageHeader info={HELP.dashboard} icon={<LayoutDashboard />} tone="blue" title="Overview" desc={`${ws.name}, ${when}${capped ? " (the newest 92 days)" : ""}`}>
        <DateRange href={base} span={span} />
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-4 w-4" />Add lead</Link>}
      </PageHeader>
      <Suspense fallback={null}>{Attention()}</Suspense>
      <div className="grid gap-3">
        <Suspense fallback={<Wait h="h-[640px]" label="Loading the numbers" />}>{Numbers()}</Suspense>
        {canReports && <Suspense fallback={<Wait h="h-80" label="Loading the latest sales" />}>{Latest()}</Suspense>}
        {canLeads && <Suspense fallback={<Wait h="h-56" label="Loading lead sources" />}>{Sources()}</Suspense>}
      </div>
    </>
  );
}
