import { adminCtx } from "@/lib/auth";
import { Activity as ActivityIcon } from "lucide-react";
import { one, q } from "@/lib/db";
import { providerName } from "@/lib/billing";
import { smtpConfigured } from "@/lib/mail";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "System" };

export default async function System() {
  await adminCtx("audit.view");
  const j = (await one("SELECT SUM(status='pending') pending, SUM(status='running') running, SUM(status='failed') failed, SUM(status='done' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) done24, MIN(IF(status='pending', run_at, NULL)) oldest FROM jobs"))!;
  const m = (await one("SELECT SUM(status='sent') sent, SUM(status='queued') queued, SUM(status='failed') failed, SUM(status='bounced') bounced FROM messages WHERE created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)"))!;
  const tick = await one("SELECT reset_at FROM rate_limits WHERE k='periodic'");
  const failed = await q("SELECT j.*, w.name ws FROM jobs j LEFT JOIN workspaces w ON w.id=j.workspace_id WHERE j.status='failed' ORDER BY j.id DESC LIMIT 50");
  const lastTick = tick ? new Date(+new Date(tick.reset_at) - 55000) : null;
  const stale = !lastTick || Date.now() - +lastTick > 5 * 60000;
  return (
    <>
      <PageHeader icon={<ActivityIcon />} tone="teal" title="System health" desc="Background jobs, email delivery and integrations." />
      <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Job runner" value={stale ? "Stalled" : "Running"} sub={`Last scan ${lastTick ? fmtDate(lastTick, "Asia/Kolkata", true) : "never"}`} tone={stale ? "orange" : "green"} />
        <Stat label="Jobs waiting" value={Number(j.pending ?? 0)} sub={j.oldest ? `Oldest due ${fmtDate(j.oldest, "Asia/Kolkata", true)}` : "None due"} />
        <Stat label="Emails in 24h" value={Number(m.sent ?? 0)} sub={`${m.queued ?? 0} queued · ${m.bounced ?? 0} bounced · ${m.failed ?? 0} failed`} />
        <Stat label="Failed jobs" value={Number(j.failed ?? 0)} sub={`${j.done24 ?? 0} completed in 24h`} />
      </div>
      <Card title="Integrations" className="mb-3">
        <div className="flex flex-wrap gap-2 text-[12.5px]">
          <span>Payments: <Badge tone={providerName() === "razorpay" ? "green" : "orange"}>{{ razorpay: "Razorpay connected", sandbox: "sandbox (test only)", none: "off: add Razorpay keys" }[providerName()]}</Badge></span>
          <span>Email: <Badge tone={smtpConfigured() ? "green" : "orange"}>{smtpConfigured() ? "SMTP connected" : "simulated"}</Badge></span>
          <span>Cron backstop: <Badge tone={process.env.CRON_SECRET ? "green" : "red"}>{process.env.CRON_SECRET ? "secret set" : "CRON_SECRET missing"}</Badge></span>
        </div>
      </Card>
      <Card title="Failed jobs across all clients" pad={false}>
        {failed.length === 0 ? <Empty title="No failed jobs" /> : (
          <Table head={["Job", "Client", "Attempts", "Error", "Created"]}>
            {failed.map((f) => <tr key={f.id}><td className="font-mono text-[11.5px]">{f.type}</td><td className="max-w-[160px] truncate">{f.ws ?? "—"}</td><td>{f.attempts}</td><td className="max-w-[360px] truncate" title={f.last_error}>{f.last_error}</td><td className="whitespace-nowrap">{fmtDate(f.created_at, "Asia/Kolkata", true)}</td></tr>)}
          </Table>
        )}
      </Card>
    </>
  );
}
