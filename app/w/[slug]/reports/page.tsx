import { wsPage } from "@/lib/auth";
import { HELP } from "@/components/help";
import Link from "@/components/panel-link";
import { Suspense, type ReactNode } from "react";
import { BadgeIndianRupee, BarChart3 as BarChart3Icon, BookOpen, CalendarDays, Filter, Gift, GraduationCap, Mail, Megaphone, Percent, Share2, UserPlus } from "@/components/ico";
import { one, q } from "@/lib/db";
import { money } from "@/lib/billing";
import { zoneOffsetSql } from "@/lib/pure";
import { Bars, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { LinkSpinner, FilterMenu } from "@/components/client";
import { EmailReport } from "./email-report";
import { EmailNav } from "@/components/email-nav";
import { readScope } from "@/lib/scope";
import { DateRange } from "@/components/date-range";
import { spanParams, spanQuery } from "@/lib/range";
import { LONG_PRESETS, spanOf } from "@/lib/range";

export const metadata = { title: "Reports" };

export default async function Reports({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  const id = ctx.ws.id;
  const span = spanOf(sp, ctx.ws.timezone, "today")!, since = span.from, until = span.to;
  const tab = sp.tab === "conversion" ? "conversion" : "email", base = `/${slug}/reports`, kind = sp.kind === "campaign" || sp.kind === "auto" ? sp.kind : "";
  const tabs = <EmailNav slug={slug} section="reports" current={tab === "conversion" ? "conversion" : "performance"} can={ctx.can} />;
  if (tab === "email") {
    return (
      <>
        <PageHeader info={HELP.reports} icon={<BarChart3Icon />} tone="teal" title="Email reports" desc={`Delivery, opens, clicks and sales of every email you sent · ${span.label}`}>
          <DateRange href={base} span={span} presets={LONG_PRESETS} />
                <form className="filters" role="search" aria-label="Filter reports">
            {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <FilterMenu count={kind ? 1 : 0} clearHref={base}>
              <label className="block"><span className="label"><Mail className="h-3.5 w-3.5" strokeWidth={2.3} aria-hidden />Email type</span><select name="kind" defaultValue={kind} className="input" aria-label="Email type"><option value="">All emails</option><option value="campaign">Campaign emails</option><option value="auto">Automatic emails</option></select></label>
            </FilterMenu>
          </form>
      </PageHeader>
        {tabs}
        <EmailReport ws={ctx.ws} span={span} scope={await readScope()} slug={slug} kind={kind} canAct={ctx.can("campaigns.manage")} />
      </>
    );
  }
  return (
    <>
      <PageHeader info={<ul><li><b>New leads</b>: leads added in the period. <b>Enrollments</b> and <b>Sales</b>: enrollments recorded in the period that were not refunded.</li><li><b>Conversion</b>: enrollments ÷ new leads, each counted on its own date, so it can pass 100% when old leads buy.</li><li>The charts below follow only the leads added in the period and show how many of them have enrolled so far.</li><li>Click a tile to open the matching leads or enrollments.</li></ul>} icon={<BarChart3Icon />} tone="teal" title="Enquiry to enrollment" desc="Enquiry-to-enrollment conversion: of the leads in the period, how many enrolled">
        <DateRange href={`/${slug}/reports`} span={span} presets={LONG_PRESETS} keep={{ tab: "conversion" }} />
              <FilterMenu bare />
      </PageHeader>
      {tabs}
      <Suspense key={span.from.toISOString() + span.to.toISOString()} fallback={<Card title="Conversion report"><p role="status" className="text-sm text-mute">Loading conversion report…</p></Card>}>
        <ConversionReport id={id} slug={slug} span={span} tz={ctx.ws.timezone} />
      </Suspense>
    </>
  );
}

async function ConversionReport({ id, slug, span, tz }: { id: number; slug: string; span: NonNullable<ReturnType<typeof spanOf>>; tz: string }) {
  const since = span.from, until = span.to, days = Math.ceil((+until - +since) / 864e5);
  // Conversion = of the leads created in the period, how many have an enrollment.
  const by = async (label: string, join: string, group: string) =>
    (await q(`SELECT ${label} label, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l ${join} LEFT JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? GROUP BY ${group} ORDER BY a DESC LIMIT 12`, [id, since, until]))
      .map((r) => ({ label: String(r.label ?? "Not set").replace(/_/g, " "), a: Number(r.a), b: Number(r.b) }));
  const bucket = days <= 30 ? "%d %b" : days <= 90 ? "Week %v" : "%b %Y";
  const pf = new Date(+since - (+until - +since));
  const totals = async (from: Date, to: Date) => (await one(`SELECT
      (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads,
      COUNT(*) enr, COALESCE(SUM(amount),0) revenue
    FROM enrollments WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND status='active'`,
    [id, from, to, id, from, to]))!;
  const rows = async (sql: string, params: unknown[]) => (await q(sql, params)).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const [bySource, byCourse, byDate, byCampaign, byOffer, k, pk] = await Promise.all([
    by("l.source", "", "l.source"),
    by("c.name", "LEFT JOIN courses c ON c.id=l.course_id AND c.workspace_id=l.workspace_id", "c.id, c.name"),
    rows(`SELECT DATE_FORMAT(CONVERT_TZ(l.created_at, '+00:00', ${zoneOffsetSql(tz, "l.created_at", since, until)}), ?) label, MIN(l.created_at) t, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l LEFT JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? GROUP BY label ORDER BY t`, [bucket, id, since, until]),
    // Aggregate each period once. Joining raw messages to enrollments would multiply both counts.
    rows(`SELECT c.name label, COALESCE(m.sent,0) a, COALESCE(e.enr,0) b FROM campaigns c
      LEFT JOIN (SELECT campaign_id, COUNT(*) sent FROM messages
        WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ? AND campaign_id IS NOT NULL
        GROUP BY campaign_id) m ON m.campaign_id=c.id
      LEFT JOIN (SELECT campaign_id, COUNT(*) enr FROM enrollments
        WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ? AND campaign_id IS NOT NULL
        GROUP BY campaign_id) e ON e.campaign_id=c.id
      WHERE c.workspace_id=? AND c.status IN ('sent','sending') AND (m.sent>0 OR e.enr>0)
      ORDER BY a DESC LIMIT 10`, [id, since, until, id, since, until, id]),
    rows("SELECT name label, claimed_count a, redeemed_count b FROM offers WHERE workspace_id=? AND claimed_count > 0 ORDER BY claimed_count DESC LIMIT 10", [id]),
    totals(since, until), totals(pf, since).catch(() => null),
  ]);
  const chg = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : a > 0 ? Infinity : null);
  const conv = (e: number, l: number) => (l ? Math.round((e / l) * 100) : 0);
  const Block = ({ title, rows, note, icon, wide }: { title: string; rows: { label: string; a: number; b: number }[]; note: string; icon: ReactNode; wide?: boolean }) => (
    <Card title={title} icon={icon} info={<p>{note}</p>} className={wide ? "lg:col-span-2" : undefined}>{rows.length === 0 ? <Empty title="No data in this period" /> : <Bars rows={rows} />}</Card>
  );
  return (
    <>
      <div className="metric-grid mb-3">
        <Stat href={`/${slug}/leads?${spanQuery(span)}`} icon={<UserPlus />} tone="blue" label="New leads" change={pk ? chg(Number(k.leads), Number(pk.leads)) : null} value={Number(k.leads).toLocaleString("en-IN")} />
        <Stat href={`/${slug}/enrollments?${spanQuery(span)}`} icon={<GraduationCap />} tone="green" label="Enrollments" change={pk ? chg(Number(k.enr), Number(pk.enr)) : null} value={Number(k.enr).toLocaleString("en-IN")} />
        <Stat icon={<Percent />} tone="teal" label="Conversion" change={pk && conv(Number(pk.enr), Number(pk.leads)) > 0 ? chg(conv(Number(k.enr), Number(k.leads)), conv(Number(pk.enr), Number(pk.leads))) : null} value={`${conv(Number(k.enr), Number(k.leads))}%`} />
        <Stat href={`/${slug}/enrollments?${spanQuery(span)}`} icon={<BadgeIndianRupee />} tone="green" label="Sales in app (net of refunds)" change={pk ? chg(Number(k.revenue), Number(pk.revenue)) : null} value={money(Number(k.revenue))} />
      </div>
      <div className="insight-grid">
        <Block wide icon={<CalendarDays />} title="By date" rows={byDate} note="Leads added on each day, week or month of the period (light bar) and how many of those leads have an enrollment that was not refunded (dark bar), at any time so far." />
        <Block icon={<Share2 />} title="By source" rows={bySource} note="Leads added in the period grouped by source (a landing page's UTM source, the Appx event, an import column or manual entry), with how many of them have enrolled so far. Top 12." />
        <Block icon={<BookOpen />} title="By course" rows={byCourse} note="Leads added in the period grouped by the course on the lead record, with how many of them have enrolled so far. Top 12. A long light bar with a short dark one is interest that is not turning into sales." />
        <Block icon={<Megaphone />} title="By campaign" rows={byCampaign} note="Light: campaign emails delivered in this period. Dark: enrollments in this period that carry this campaign (recorded with it, not refunded). Top 10 sent or sending campaigns." />
        <Block icon={<Gift />} title="By offer" rows={byOffer} note="All time, not only this period. Light: times the offer was claimed. Dark: times it was redeemed in a confirmed enrollment. Top 10 offers by claims." />
      </div>
    </>
  );
}
