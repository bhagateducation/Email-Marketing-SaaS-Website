import { Plus } from "lucide-react";
import { Tag as TagIcon } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { q, pj, type Row } from "@/lib/db";
import { LIMIT_LABELS, fmtLimit, money, planLimits, type Limits } from "@/lib/billing";
import { Area, Badge, Card, Check, Empty, Field, PageHeader, Table, Note } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { savePlan } from "@/app/actions/admin";

export const metadata = { title: "Plans" };

export default async function Plans() {
  await adminCtx("plans.manage");
  const plans = await q("SELECT p.*, (SELECT COUNT(*) FROM workspaces w WHERE w.plan_id=p.id) clients FROM plans p ORDER BY sort, id");
  const PlanForm = ({ p }: { p?: Row }) => {
    const l = pj<Limits & { unlimited?: boolean }>(p?.limits, { contacts: 1000, seats: 2, sends: 5000, pages: 3, workflows: 2, storage: 1024 });
    return (
      <ActionForm action={savePlan} reset={!p} className="grid gap-3 sm:grid-cols-3">
        {p && <input type="hidden" name="id" value={p.id} />}
        <Field label="Code" name="code" required defaultValue={p?.code} disabled={!!p} maxLength={40} hint="Used in links. Cannot change." />
        <Field label="Name" name="name" required defaultValue={p?.name} maxLength={80} />
        <Field label="Currency" name="currency" defaultValue={p?.currency ?? "INR"} maxLength={3} />
        <Field label="Description" name="description" defaultValue={p?.description} maxLength={250} wrap="sm:col-span-3" />
        <Field label="Monthly price" name="price_monthly" type="number" min={0} defaultValue={p?.price_monthly ?? 0} />
        <Field label="Yearly price" name="price_annual" type="number" min={0} defaultValue={p?.price_annual ?? 0} />
        <Field label="Trial days" name="trial_days" type="number" min={0} defaultValue={p?.trial_days ?? 0} hint="0 = no trial" />
        <Field label="Unlimited Use price (one-time, 3 years)" name="price_lifetime" type="number" min={0} defaultValue={p?.price_lifetime ?? 0} hint="Final price, paid once for 3 years. No tax is added. 0 = not sold this way; such a plan shows as its own card." />
        <div className="flex items-end sm:col-span-2"><Check toggle name="unlimited" defaultChecked={!!l.unlimited} label={<><b>Unlimited everything</b>: no limit on contacts, seats, emails, pages or workflows. Customers see “Unlimited”. Off: use the numbers below.</>} /></div>
        {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).filter(k => k !== "sends").map((k) => <Field key={k} label={k === "storage" ? "Storage (MB)" : LIMIT_LABELS[k]} name={k} type="number" min={0} defaultValue={l[k] ?? (k === "storage" ? 1024 : 0)} hint={k === "storage" ? "1024 = 1 GB, 5120 = 5 GB. Also used when Unlimited everything is on (0 = unlimited storage)." : undefined} />)}
        <p className="hint sm:col-span-3">Email sending has no plan cap. Each workspace sets its daily quota and sending hours in Email settings.</p>
        <Field label="Sort order" name="sort" type="number" defaultValue={p?.sort ?? 0} />
        <Area label="Feature bullets" name="features" rows={4} defaultValue={pj<string[]>(p?.features, []).join("\n")} wrap="sm:col-span-3" hint="One per line. Shown on pricing pages." />
        <div className="flex items-center gap-4 sm:col-span-3"><Check toggle name="is_public" defaultChecked={p ? !!p.is_public : true} label="Shown on public pricing" /><Check name="active" defaultChecked={p ? !!p.active : true} label="Available for new subscriptions" /><Note title="Prices">Changing a price creates a new price at the payment provider for new sign-ups. Existing subscribers keep their current price.</Note></div>
        <div className="sm:col-span-3"><Submit>{p ? "Save plan" : "Create plan"}</Submit></div>
      </ActionForm>
    );
  };
  return (
    <>
      <PageHeader icon={<TagIcon />} tone="orange" title="Plan catalog" desc="The public site, signup and billing pages read prices and limits from here.">
        <Modal label={<><Plus className="h-3.5 w-3.5" />New plan</>} title="New plan" className="btn-primary" wide><PlanForm /></Modal>
      </PageHeader>
      <Card pad={false}>
        <Table head={["Plan", "Monthly / one-time", "Yearly", "Trial", "Limits", "Clients", "Status", ""]} empty={plans.length ? null : <Empty title="No plans yet" desc="Add the first plan with the form on this page; clients pick from these plans." />}>
          {plans.map((p) => {
            const l = planLimits(p.limits);
            return (
              <tr key={p.id}>
                <td><span className="font-semibold text-ink">{p.name}</span><span className="block text-[11px] text-mute">{p.code}</span></td>
                <td className="whitespace-nowrap">{p.price_lifetime ? <><b>{money(p.price_lifetime, p.currency)}</b><span className="block text-[11px] text-mute">one-time · 3 years</span></> : money(p.price_monthly, p.currency)}</td><td className="whitespace-nowrap">{p.price_lifetime ? "—" : money(p.price_annual, p.currency)}</td><td>{p.trial_days ? `${p.trial_days} days` : "—"}</td>
                <td className="text-[11.5px]">{l.contacts >= 1e9 ? <b className="text-emerald-700">Everything unlimited</b> : <>{fmtLimit(l.contacts)} contacts · {fmtLimit(l.seats)} seats · {fmtLimit(l.sends)} sends · {fmtLimit(l.pages)} pages · {fmtLimit(l.workflows)} workflows · {fmtLimit(l.storage ?? 1024, "storage")} storage</>}</td>
                <td>{p.clients}</td><td>{p.active ? <Badge tone="green">{p.is_public ? "public" : "hidden"}</Badge> : <Badge tone="gray">retired</Badge>}</td>
                <td className="text-right"><Modal label="Edit" title={`Edit ${p.name}`} wide><PlanForm p={p} /></Modal></td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
