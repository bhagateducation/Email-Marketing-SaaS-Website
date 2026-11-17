import Link from "next/link";
import { GraduationCap, Mail, MousePointerClick, Rocket, UserPlus, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { LIMIT_LABELS, limitsFor, resetDate, usageFor, type Limits } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Meter, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, base = `/w/${slug}`;
  const k = (await one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=?) leads,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)) new7,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) enr30,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) sent30,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) clicks30,
            (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') pendingApps`,
    [id, id, id, id, id, id],
  ))!;
  const [limits, usage] = [await limitsFor(id), await usageFor(id)];
  const canLeads = ctx.can("leads.view");
  const recent = canLeads ? await q("SELECT l.id, l.name, l.email, l.status, l.source, l.created_at, c.name course FROM leads l LEFT JOIN courses c ON c.id=l.course_id WHERE l.workspace_id=? ORDER BY l.id DESC LIMIT 6", [id]) : [];
  const setupLeft = ws.onboarding_step < 6 && ctx.can("settings.manage") && ctx.access === "full";

  return (
    <>
      <PageHeader title={`Welcome, ${ctx.user.name.split(" ")[0]}`} desc={`${ws.name} · ${ws.timezone}`}>
        {ctx.can("leads.edit") && <Link href={`${base}/leads?new=1`} className="btn-primary"><UserPlus className="h-3.5 w-3.5" />Add lead</Link>}
      </PageHeader>
      {setupLeft && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><Rocket className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-ink">Finish setting up your workspace</div><div className="text-[12px]">Step {Math.min(5, ws.onboarding_step + 1)} of 5: branding, team, sender, first page and first workflow.</div></div>
          <Link href={`${base}/onboarding`} className="btn-primary btn-sm">Continue setup</Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Total leads" value={Number(k.leads).toLocaleString("en-IN")} sub={`${k.new7} new in 7 days`} icon={<Users />} tone="blue" />
        <Stat label="Enrollments (30 days)" value={k.enr30} sub={k.leads ? `${Math.round((k.enr30 / k.leads) * 100)}% of all leads` : "No leads yet"} icon={<GraduationCap />} tone="green" />
        <Stat label="Emails sent (30 days)" value={Number(k.sent30).toLocaleString("en-IN")} icon={<Mail />} tone="purple" />
        <Stat label="Email clicks (30 days)" value={k.clicks30} sub={k.sent30 ? `${Math.round((k.clicks30 / k.sent30) * 100)}% click rate` : undefined} icon={<MousePointerClick />} tone="orange" />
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
                  <td className="max-w-[160px] truncate">{l.course ?? "—"}</td><td>{String(l.source).replace(/_/g, " ")}</td><td><Badge>{l.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(l.created_at, ws.timezone)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <div className="min-w-0 space-y-3">
          <Card title="Plan usage" actions={ctx.can("billing.manage") && <Link href={`${base}/billing`} className="btn btn-sm">Billing</Link>}>
            <div className="space-y-2.5">
              {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((key) => <Meter key={key} label={LIMIT_LABELS[key]} used={usage[key]} limit={limits[key]} sub={key === "sends" ? `Resets ${fmtDate(resetDate(), ws.timezone)}` : undefined} />)}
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
