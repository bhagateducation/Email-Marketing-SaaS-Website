import { wsPage } from "@/lib/auth";
import { HELP } from "@/components/help";
import { BarChart3 as BarChart3Icon } from "lucide-react";
import { one, q } from "@/lib/db";
import { money } from "@/lib/billing";
import { Bars, Card, Empty, PageHeader, Stat, Tabs } from "@/components/ui";
import { EmailReport } from "./email-report";
import { readScope } from "@/lib/scope";
import { DateRange } from "@/components/date-range";
import { LONG_PRESETS, spanOf } from "@/lib/range";

export const metadata = { title: "Reports" };

export default async function Reports({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  const id = ctx.ws.id;
  const span = spanOf(sp, ctx.ws.timezone, "30")!, since = span.from, until = span.to;
  const days = Math.ceil((+until - +since) / 864e5);
  const tab = sp.tab === "conversion" ? "conversion" : "email", base = `/${slug}/reports`;
  const tabs = <Tabs current={`${base}${tab === "conversion" ? "?tab=conversion" : ""}`} items={[[base, "Email performance"], [`${base}?tab=conversion`, "Enquiry to enrollment"]]} />;
  if (tab === "email") {
    return (
      <>
        <PageHeader info={HELP.reports} icon={<BarChart3Icon />} tone="teal" title="Email reports" desc={`Everything about the emails you sent · ${span.label}`}>
          <DateRange href={base} span={span} presets={LONG_PRESETS} />
        </PageHeader>
        {tabs}
        <EmailReport ws={ctx.ws} span={span} scope={await readScope()} slug={slug} />
      </>
    );
  }
  // Conversion = of the leads created in the period, how many have an enrollment.
  const by = async (label: string, join: string, group: string) =>
    (await q(`SELECT ${label} label, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l ${join} LEFT JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? GROUP BY ${group} ORDER BY a DESC LIMIT 12`, [id, since, until]))
      .map((r) => ({ label: String(r.label ?? "Not set").replace(/_/g, " "), a: Number(r.a), b: Number(r.b) }));
  const bySource = await by("l.source", "", "l.source");
  const byCourse = await by("c.name", "LEFT JOIN courses c ON c.id=l.course_id", "c.id, c.name");
  const bucket = days <= 30 ? "%d %b" : days <= 90 ? "Week %v" : "%b %Y";
  const byDate = (await q(`SELECT DATE_FORMAT(l.created_at, ?) label, MIN(l.created_at) t, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l LEFT JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ? GROUP BY label ORDER BY t`, [bucket, id, since, until])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const byCampaign = (await q(`SELECT c.name label, (SELECT COUNT(*) FROM messages m WHERE m.campaign_id=c.id AND m.status='sent') a, (SELECT COUNT(*) FROM enrollments e WHERE e.campaign_id=c.id AND e.created_at >= ? AND e.created_at < ?) b FROM campaigns c WHERE c.workspace_id=? AND c.status='sent' ORDER BY c.id DESC LIMIT 10`, [since, until, id])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const byOffer = (await q("SELECT name label, claimed_count a, redeemed_count b FROM offers WHERE workspace_id=? AND claimed_count > 0 ORDER BY claimed_count DESC LIMIT 10", [id])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const k = (await one("SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads, (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND status='active') enr, (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND status='active') revenue", [id, since, until, id, since, until, id, since, until]))!;
  const pf = new Date(+since - (+until - +since));
  const pk = await one("SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads, (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND status='active') enr, (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND created_at < ? AND status='active') revenue", [id, pf, since, id, pf, since, id, pf, since]).catch(() => null);
  const chg = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : a > 0 ? Infinity : null);
  const conv = (e: number, l: number) => (l ? Math.round((e / l) * 100) : 0);
  const Block = ({ title, rows, note }: { title: string; rows: { label: string; a: number; b: number }[]; note: string }) => (
    <Card title={title} info={<p>{note}</p>}>{rows.length === 0 ? <Empty title="No data in this period" /> : <Bars rows={rows} />}</Card>
  );
  return (
    <>
      <PageHeader info={HELP.reports} icon={<BarChart3Icon />} tone="teal" title="Reports" desc="Enquiry-to-enrollment conversion">
        <DateRange href={`/${slug}/reports`} span={span} presets={LONG_PRESETS} keep={{ tab: "conversion" }} />
      </PageHeader>
      {tabs}
      <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat label="New leads" change={pk ? chg(Number(k.leads), Number(pk.leads)) : null} value={Number(k.leads).toLocaleString("en-IN")} />
        <Stat label="Enrollments" change={pk ? chg(Number(k.enr), Number(pk.enr)) : null} value={k.enr} />
        <Stat label="Conversion" change={pk && conv(Number(pk.enr), Number(pk.leads)) > 0 ? chg(conv(Number(k.enr), Number(k.leads)), conv(Number(pk.enr), Number(pk.leads))) : null} value={`${k.leads ? Math.round((k.enr / k.leads) * 100) : 0}%`} />
        <Stat label="Sales in app (net of refunds)" change={pk ? chg(Number(k.revenue), Number(pk.revenue)) : null} value={money(Number(k.revenue))} />
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Block title="By date" rows={byDate} note="Light bar: leads created. Dark bar: of those, enrolled." />
        <Block title="By source" rows={bySource} note="Source comes from the form's UTM source, an import column or manual entry." />
        <Block title="By course" rows={byCourse} note="Course interest recorded on the lead." />
        <Block title="By campaign" rows={byCampaign} note="Light: emails sent. Dark: enrollments within 30 days of receiving the campaign." />
        <Block title="By offer" rows={byOffer} note="Light: offers claimed. Dark: redemptions confirmed by enrollment." />
      </div>
    </>
  );
}
