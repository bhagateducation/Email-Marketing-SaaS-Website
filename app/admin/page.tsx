import Link from "next/link";
import { LayoutDashboard as LayoutDashboardIcon } from "lucide-react";
import { Building2, CreditCard, Inbox, TriangleAlert } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { money, providerName } from "@/lib/billing";
import { smtpConfigured } from "@/lib/mail";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Overview" };

export default async function AdminHome() {
  const { can } = await adminCtx();
  const k = (await one(
    `SELECT (SELECT COUNT(*) FROM workspaces) clients, (SELECT COUNT(*) FROM workspaces WHERE status='active') active, (SELECT COUNT(*) FROM workspaces WHERE status='trialing') trials,
            (SELECT COUNT(*) FROM workspaces WHERE status IN ('past_due','expired')) atrisk, (SELECT COUNT(*) FROM demo_requests WHERE status='new') demos,
            (SELECT COUNT(*) FROM jobs WHERE status='failed') failed`))!;
  const revenue = can("billing.manage") ? await q("SELECT currency, SUM(amount) total, COUNT(*) n, SUM(IF(paid_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY), amount, 0)) last30 FROM invoices WHERE status='paid' GROUP BY currency") : [];
  const recent = can("clients.view") ? await q("SELECT w.id, w.name, w.status, w.created_at, p.name plan FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id ORDER BY w.id DESC LIMIT 8") : [];
  return (
    <>
      <PageHeader icon={<LayoutDashboardIcon />} tone="purple" title="Platform overview" desc={`Payments: ${{ razorpay: "Razorpay", sandbox: "sandbox (test only)", none: "off (add Razorpay keys)" }[providerName()]} · Email: ${smtpConfigured() ? "SMTP connected" : "simulated (no SMTP set)"}`} />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Clients" value={k.clients} sub={`${k.active} paying · ${k.trials} on trial`} icon={<Building2 />} tone="blue" />
        <Stat label="Past due or expired" value={k.atrisk} icon={<TriangleAlert />} tone="orange" />
        <Stat label="New demo requests" value={k.demos} icon={<Inbox />} tone="purple" />
        <Stat label="Failed jobs" value={k.failed} icon={<CreditCard />} tone="pink" />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_320px]">
        <Card title="Newest clients" pad={false} actions={can("clients.view") && <Link href="/admin/clients" className="btn btn-sm">All clients</Link>}>
          {recent.length === 0 ? <Empty title={can("clients.view") ? "No clients yet" : "Client list is hidden for your role"} /> : (
            <Table head={["Client", "Plan", "Status", "Joined"]}>
              {recent.map((w) => <tr key={w.id}><td className="max-w-[240px]"><Link href={`/admin/clients/${w.id}`} className="block truncate font-semibold text-ink hover:text-brand">{w.name}</Link></td><td>{w.plan ?? "—"}</td><td><Badge>{w.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(w.created_at)}</td></tr>)}
            </Table>
          )}
        </Card>
        <Card title="Revenue by currency">
          {revenue.length === 0 ? <p className="text-[12.5px] text-mute">{can("billing.manage") ? "No paid invoices yet." : "Hidden for your role."}</p> : (
            <ul className="space-y-2">{revenue.map((r) => <li key={r.currency} className="flex items-baseline justify-between gap-2 text-[12.5px]"><span><b className="text-[15px] text-ink">{money(Number(r.total), r.currency)}</b> <span className="text-mute">{r.currency} · {r.n} invoices</span></span><span className="text-mute">{money(Number(r.last30), r.currency)} in 30 days</span></li>)}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
