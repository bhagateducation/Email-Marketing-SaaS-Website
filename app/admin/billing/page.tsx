import Link from "@/components/panel-link";
import { CreditCard as CreditCardIcon } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Revenue & invoices" };

export default async function AdminBilling() {
  await adminCtx("billing.manage");
  const byCurrency = await q("SELECT currency, SUM(amount) total, SUM(IF(paid_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY), amount, 0)) last30, COUNT(*) n FROM invoices WHERE status='paid' GROUP BY currency");
  const invoices = await q("SELECT i.*, w.name ws FROM invoices i JOIN workspaces w ON w.id=i.workspace_id ORDER BY i.id DESC LIMIT 200");
  const events = await q("SELECT e.*, w.name ws FROM webhook_events e LEFT JOIN workspaces w ON w.id=e.workspace_id ORDER BY e.id DESC LIMIT 50");
  return (
    <>
      <PageHeader icon={<CreditCardIcon />} tone="green" title="Revenue & invoices" desc="Totals are kept separate per currency." />
      <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {byCurrency.length === 0 ? <Stat label="Revenue" value="—" sub="No paid invoices yet" /> : byCurrency.map((c) => <Stat key={c.currency} label={`Total ${c.currency}`} value={money(Number(c.total), c.currency)} sub={`${money(Number(c.last30), c.currency)} in last 30 days · ${c.n} invoices`} />)}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        <Card title="Invoices" pad={false}>
          {invoices.length === 0 ? <Empty title="No invoices" /> : (
            <Table head={["Date", "Client", "Amount", "Status", "Reference"]}>
              {invoices.map((i) => <tr key={i.id}><td className="whitespace-nowrap">{fmtDate(i.paid_at ?? i.created_at)}</td><td className="max-w-[180px] break-words"><Link href={`/admin/clients/${i.workspace_id}`} className="font-semibold text-ink hover:text-brand">{i.ws}</Link></td><td className="whitespace-nowrap">{money(i.amount, i.currency)}</td><td><Badge>{i.status}</Badge></td><td className="font-mono text-[11px]">{i.provider_invoice_id}</td></tr>)}
            </Table>
          )}
        </Card>
        <Card title="Payment webhooks (latest 50)" pad={false}>
          {events.length === 0 ? <Empty title="No webhook events yet" /> : (
            <Table head={["Received", "Event", "Client", "Result"]}>
              {events.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{fmtDate(e.created_at, "Asia/Kolkata", true)}</td><td className="font-mono text-[11px]">{e.type}</td><td className="max-w-[150px] break-words">{e.ws ?? "—"}</td><td><Badge>{e.status}</Badge>{e.note && e.note !== e.type && <span className="ml-1 text-[11px] text-mute">{e.note}</span>}</td></tr>)}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
