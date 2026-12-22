import Link from "@/components/panel-link";
import { BadgeIndianRupee, Building2, CalendarClock, CircleAlert, Crown, Inbox, LayoutDashboard as LayoutDashboardIcon, Repeat, TriangleAlert, UserPlus, Wallet } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { money, providerName } from "@/lib/billing";
import { smtpConfigured } from "@/lib/mail";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table, change } from "@/components/ui";
import { AreaChart, Columns, Donut } from "@/components/charts";

export const metadata = { title: "Overview" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

export default async function AdminHome() {
  const { can } = await adminCtx();
  const overview = one(
    `SELECT (SELECT COUNT(*) FROM workspaces) clients, (SELECT COUNT(*) FROM workspaces WHERE status='active') active, (SELECT COUNT(*) FROM workspaces WHERE status='trialing') trials,
            (SELECT COUNT(*) FROM workspaces WHERE status IN ('past_due','expired')) atrisk, (SELECT COUNT(*) FROM workspaces WHERE status IN ('pending','expired','cancelled')) free,
            (SELECT COUNT(*) FROM workspaces WHERE billing_interval='lifetime' AND override_until > UTC_TIMESTAMP()) lifetime, (SELECT COUNT(*) FROM demo_requests WHERE status='new') demos,
            (SELECT COUNT(*) FROM jobs WHERE status='failed') failed,
            (SELECT COUNT(*) FROM workspaces WHERE created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) new30, (SELECT COUNT(*) FROM workspaces WHERE created_at BETWEEN DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY) AND DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) new60,
            (SELECT COALESCE(SUM(IF(w.billing_interval='annual', p.price_annual/12, p.price_monthly)),0) FROM workspaces w JOIN plans p ON p.id=w.plan_id WHERE w.status='active' AND w.billing_interval<>'lifetime' AND (w.override_until IS NULL OR w.override_until < '2099-01-01')) mrr,
            (SELECT COUNT(*) FROM leads) leads`);
  const billing = can("billing.manage");
  const [summary, recent, rev, months, signups, plans, statuses, ending, risk] = await Promise.all([
    overview,
    can("clients.view") ? q("SELECT w.id, w.name, w.status, w.created_at, p.name plan FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id ORDER BY w.id DESC LIMIT 8") : [],
    billing ? one("SELECT COALESCE(SUM(IF(paid_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY), amount, 0)),0) r30, COALESCE(SUM(IF(paid_at BETWEEN DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY) AND DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY), amount, 0)),0) r60, COALESCE(SUM(amount),0) total FROM invoices WHERE status='paid'") : null,
    billing ? q("SELECT DATE_FORMAT(paid_at, '%Y-%m') m, SUM(amount) v FROM invoices WHERE status='paid' AND paid_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 12 MONTH) GROUP BY m ORDER BY m") : [],
    q("SELECT DATE_FORMAT(created_at, '%Y-%m-%d') d, COUNT(*) v FROM workspaces WHERE created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) GROUP BY d"),
    q("SELECT COALESCE(p.name, 'No plan') label, COUNT(*) value FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id GROUP BY label ORDER BY value DESC"),
    q("SELECT status label, COUNT(*) value FROM workspaces GROUP BY status ORDER BY value DESC"),
    can("clients.view") ? q("SELECT id, name, status, trial_ends_at, current_period_end FROM workspaces WHERE (status='trialing' AND trial_ends_at BETWEEN UTC_TIMESTAMP() AND DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY)) OR (status='active' AND cancel_at_period_end=1 AND current_period_end BETWEEN UTC_TIMESTAMP() AND DATE_ADD(UTC_TIMESTAMP(), INTERVAL 14 DAY)) ORDER BY COALESCE(trial_ends_at, current_period_end) LIMIT 10") : [],
    can("clients.view") ? q("SELECT id, name, status, grace_ends_at FROM workspaces WHERE status IN ('past_due','expired') ORDER BY id DESC LIMIT 10") : [],
  ]);
  const k = summary!;
  const days = [...Array(30)].map((_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
  const sMap = new Map(signups.map((r) => [String(r.d), Number(r.v)]));
  return (
    <>
      <PageHeader icon={<LayoutDashboardIcon />} tone="purple" title="Platform overview" desc={`Payments: ${{ razorpay: "Razorpay", sandbox: "sandbox (test only)", none: "off (add Razorpay keys)" }[providerName()]} · Email: ${smtpConfigured() ? "SMTP connected" : "simulated (no SMTP set)"}`} />
      <div className="admin-stats grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat href="/admin/clients" label="Clients" value={n(k.clients)} sub={`${n(k.leads)} students in all`} icon={<Building2 />} tone="blue" />
        <Stat href="/admin/clients?status=active" label="Paying" value={n(k.active)} sub={`${n(k.lifetime)} unlimited use`} icon={<Crown />} tone="green" />
        <Stat href="/admin/clients?status=trialing" label="On trial" value={n(k.trials)} icon={<CalendarClock />} tone="teal" />
        <Stat href="/admin/clients?status=pending" label="Free (no plan)" value={n(k.free)} sub="Upgrade candidates" icon={<UserPlus />} tone="gray" />
        <Stat href="/admin/clients?status=past_due" label="Past due or expired" value={n(k.atrisk)} icon={<TriangleAlert />} tone="orange" />
        <Stat label="New clients (30 days)" value={n(k.new30)} change={change(Number(k.new30), Number(k.new60))} sub="vs 30 days before" icon={<UserPlus />} tone="purple" />
        {billing && <Stat label="Monthly recurring" value={money(Math.round(Number(k.mrr)))} sub={`${money(Math.round(Number(k.mrr) * 12))} a year`} icon={<Repeat />} tone="green" />}
        {billing && rev && <Stat href="/admin/billing" label="Revenue (30 days)" value={money(Number(rev.r30))} change={change(Number(rev.r30), Number(rev.r60))} sub="vs 30 days before" icon={<Wallet />} tone="pink" />}
        {billing && rev && <Stat href="/admin/billing" label="Revenue (all time)" value={money(Number(rev.total))} icon={<BadgeIndianRupee />} tone="blue" />}
        <Stat href="/admin/demo-requests" label="New demo requests" value={n(k.demos)} icon={<Inbox />} tone="purple" />
        <Stat href="/admin/system" label="Failed jobs" value={n(k.failed)} icon={<CircleAlert />} tone="red" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card title="New clients per day" sub="Last 30 days" className="lg:col-span-2">
          <AreaChart labels={days.map((d) => d.slice(5))} series={[{ name: "New clients", color: "#5a63ea", values: days.map((d) => sMap.get(d) ?? 0) }]} />
        </Card>
        <Card title="Clients by plan"><Donut data={plans.map((p) => ({ label: String(p.label), value: Number(p.value) }))} /></Card>
      </div>
      <div className={billing ? "mt-3 grid gap-3 lg:grid-cols-3" : "mt-3"}>
        {billing && <Card title="Revenue by month" sub="Paid invoices, last 12 months" className="lg:col-span-2">
          {months.length === 0 ? <Empty title="No paid invoices yet" /> : <Columns money data={months.map((r) => ({ label: String(r.m).slice(2), value: Number(r.v), hint: `${r.m}: ${money(Number(r.v))}` }))} />}
        </Card>}
        <Card title="Clients by status"><Donut data={statuses.map((p) => ({ label: String(p.label).replace("_", " "), value: Number(p.value) }))} /></Card>
      </div>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-3">
        <Card title="Newest clients" pad={false} className="lg:col-span-1" actions={can("clients.view") && <Link href="/admin/clients" className="btn btn-sm">All clients</Link>}>
          {recent.length === 0 ? <Empty title={can("clients.view") ? "No clients yet" : "Client list is hidden for your role"} /> : (
            <Table head={["Client", "Plan", "Status", "Joined"]}>
              {recent.map((w) => <tr key={w.id}><td className="max-w-[200px]"><Link href={`/admin/clients/${w.id}`} className="block break-words font-semibold text-ink hover:text-brand">{w.name}</Link></td><td>{w.plan ?? "—"}</td><td><Badge>{w.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(w.created_at)}</td></tr>)}
            </Table>
          )}
        </Card>
        <Card title="Trials and plans ending soon" pad={false} sub="Call them before they lapse">
          {ending.length === 0 ? <Empty title="Nothing ending in the next 2 weeks" /> : <ul className="divide-y divide-line">{ending.map((w) => <li key={w.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px]"><Link href={`/admin/clients/${w.id}`} className="break-words font-semibold text-ink hover:text-brand">{w.name}</Link><span className="whitespace-nowrap text-mute">{w.status === "trialing" ? "trial" : "plan"} ends {fmtDate(w.trial_ends_at ?? w.current_period_end)}</span></li>)}</ul>}
        </Card>
        <Card title="Payment problems" pad={false} sub="Past due or expired">
          {risk.length === 0 ? <Empty title="No payment problems" /> : <ul className="divide-y divide-line">{risk.map((w) => <li key={w.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px]"><Link href={`/admin/clients/${w.id}`} className="break-words font-semibold text-ink hover:text-brand">{w.name}</Link><Badge>{w.status}</Badge></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}
