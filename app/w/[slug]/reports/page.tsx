import { wsPage } from "@/lib/auth";
import { HELP } from "@/components/help";
import { BarChart3 as BarChart3Icon } from "lucide-react";
import { one, q } from "@/lib/db";
import { money } from "@/lib/billing";
import { Bars, Card, Empty, PageHeader, Stat, Note } from "@/components/ui";

export const metadata = { title: "Reports" };
const RANGES: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "12 months"]];

export default async function Reports({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ days?: string }> }) {
  const { slug } = await params;
  const want = (await searchParams).days;
  const days = RANGES.some(([d]) => d === want) ? Number(want) : 30;
  const ctx = await wsPage(slug, "reports.view");
  const id = ctx.ws.id;
  const since = new Date(Date.now() - days * 864e5);
  // Conversion = of the leads created in the period, how many have an enrollment.
  const by = async (label: string, join: string, group: string) =>
    (await q(`SELECT ${label} label, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l ${join} LEFT JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? GROUP BY ${group} ORDER BY a DESC LIMIT 12`, [id, since]))
      .map((r) => ({ label: String(r.label ?? "Not set").replace(/_/g, " "), a: Number(r.a), b: Number(r.b) }));
  const bySource = await by("l.source", "", "l.source");
  const byCourse = await by("c.name", "LEFT JOIN courses c ON c.id=l.course_id", "c.id, c.name");
  const bucket = days <= 30 ? "%d %b" : days <= 90 ? "Week %v" : "%b %Y";
  const byDate = (await q(`SELECT DATE_FORMAT(l.created_at, ?) label, MIN(l.created_at) t, COUNT(DISTINCT l.id) a, COUNT(DISTINCT e.lead_id) b FROM leads l LEFT JOIN enrollments e ON e.lead_id=l.id AND e.status='active' WHERE l.workspace_id=? AND l.created_at >= ? GROUP BY label ORDER BY t`, [bucket, id, since])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const byCampaign = (await q(`SELECT c.name label, (SELECT COUNT(*) FROM messages m WHERE m.campaign_id=c.id AND m.status='sent') a, (SELECT COUNT(*) FROM enrollments e WHERE e.campaign_id=c.id AND e.created_at >= ?) b FROM campaigns c WHERE c.workspace_id=? AND c.status='sent' ORDER BY c.id DESC LIMIT 10`, [since, id])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const byOffer = (await q("SELECT name label, claimed_count a, redeemed_count b FROM offers WHERE workspace_id=? AND claimed_count > 0 ORDER BY claimed_count DESC LIMIT 10", [id])).map((r) => ({ label: r.label, a: Number(r.a), b: Number(r.b) }));
  const k = (await one("SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ?) leads, (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND status='active') enr, (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND created_at >= ? AND status='active') revenue", [id, since, id, since, id, since]))!;
  const Block = ({ title, rows, note }: { title: string; rows: { label: string; a: number; b: number }[]; note: string }) => (
    <Card title={title}>{rows.length === 0 ? <Empty title="No data in this period" /> : <><Bars rows={rows} /><Note className="mt-2">{note}</Note></>}</Card>
  );
  return (
    <>
      <PageHeader info={HELP.reports} icon={<BarChart3Icon />} tone="teal" title="Reports" desc="Enquiry-to-enrollment conversion">
        <div className="inline-flex rounded-full border border-line bg-white p-0.5" role="group" aria-label="Date range">
          {RANGES.map(([d, l]) => <a key={d} href={`?days=${d}`} aria-current={Number(d) === days ? "true" : undefined} className={`rounded-full px-3 py-1 text-[12px] font-semibold ${Number(d) === days ? "bg-ink text-white" : "text-copy"}`}>{l}</a>)}
        </div>
      </PageHeader>
      <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat label="New leads" value={Number(k.leads).toLocaleString("en-IN")} />
        <Stat label="Enrollments" value={k.enr} />
        <Stat label="Conversion" value={`${k.leads ? Math.round((k.enr / k.leads) * 100) : 0}%`} />
        <Stat label="Sales in app (net of refunds)" value={money(Number(k.revenue))} />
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
