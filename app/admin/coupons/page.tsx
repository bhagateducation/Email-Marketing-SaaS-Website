import { Plus } from "@/components/ico";
import { Ticket as TicketIcon } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate, toLocalInput } from "@/lib/pure";
import { Badge, Card, Check, Empty, Field, PageHeader, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { saveCoupon } from "@/app/actions/admin";

export const metadata = { title: "SaaS coupons" };

export default async function Coupons() {
  await adminCtx("billing.manage");
  const rows = await q("SELECT * FROM saas_coupons ORDER BY active DESC, id DESC");
  const Form = ({ c }: { c?: Row }) => (
    <ActionForm action={saveCoupon} reset={!c} className="grid gap-3 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Code" name="code" required defaultValue={c?.code} disabled={!!c} maxLength={40} wrap="sm:col-span-2" />
      <Field label="Percent off" name="percent_off" type="number" min={0} max={100} defaultValue={c?.percent_off ?? 0} />
      <Field label="Amount off (₹)" name="amount_off" type="number" min={0} defaultValue={c?.amount_off ?? 0} />
      <Field label="Max redemptions" name="max_redemptions" type="number" min={1} defaultValue={c?.max_redemptions ?? ""} hint="Empty = unlimited" />
      <Field label="Expires (UTC)" name="expires_at" type="datetime-local" defaultValue={toLocalInput(c?.expires_at, "UTC")} />
      <Field label="Razorpay offer ID" name="provider_offer_id" defaultValue={c?.provider_offer_id ?? ""} maxLength={80} wrap="sm:col-span-2" hint="Live mode only: the matching offer created in the Razorpay dashboard, so the provider charges the discounted amount." />
      <div className="sm:col-span-2"><Check toggle name="active" defaultChecked={c ? !!c.active : true} label="Active" /></div>
      <div className="sm:col-span-2"><Submit>{c ? "Save coupon" : "Create coupon"}</Submit></div>
    </ActionForm>
  );
  return (
    <>
      <PageHeader icon={<TicketIcon />} tone="pink" title="SaaS coupons" desc="Discounts on institute subscriptions. Student offers are managed inside each workspace.">
        <Modal label={<><Plus className="h-3.5 w-3.5" />New coupon</>} title="New coupon" className="btn-primary"><Form /></Modal>
      </PageHeader>
      <Card pad={false}>
        {rows.length === 0 ? <Empty title="No coupons" /> : (
          <Table head={["Code", "Discount", "Redeemed", "Expires", "Status", ""]}>
            {rows.map((c) => (
              <tr key={c.id}>
                <td className="font-mono font-semibold text-ink">{c.code}</td>
                <td>{[c.percent_off ? `${c.percent_off}%` : "", c.amount_off ? money(c.amount_off) : ""].filter(Boolean).join(" + ")}</td>
                <td>{c.redeemed}{c.max_redemptions ? ` / ${c.max_redemptions}` : ""}</td><td className="whitespace-nowrap">{fmtDate(c.expires_at, "UTC")}</td>
                <td><Badge tone={c.active ? "green" : "gray"}>{c.active ? "active" : "inactive"}</Badge></td>
                <td className="text-right"><Modal label="Edit" title={`Edit ${c.code}`}><Form c={c} /></Modal></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
