import Link from "next/link";
import { Building2 as Building2Icon } from "lucide-react";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { LIMIT_LABELS, limitsFor, money, providerName, usageFor, type Limits } from "@/lib/billing";
import { ROLES } from "@/lib/perm";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Field, Meter, PageHeader, Select, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { clientAction, startSupport } from "@/app/actions/admin";

export const metadata = { title: "Client" };
const Reason = () => <Field label="Reason (kept in the audit log)" name="reason" required minLength={5} maxLength={250} />;

export default async function Client({ params }: { params: Promise<{ id: string }> }) {
  const { can } = await adminCtx("clients.view");
  const id = Number((await params).id) || 0;
  const ws = await one("SELECT w.*, p.name plan, p.currency FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id WHERE w.id=?", [id]);
  if (!ws) notFound();
  const [lim, use] = [await limitsFor(id), await usageFor(id)];
  const members = await q("SELECT m.role, m.status, COALESCE(u.email, m.invited_email) email, u.name FROM memberships m LEFT JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.status<>'revoked'", [id]);
  const history = can("billing.manage") ? await q("SELECT * FROM subscription_events WHERE workspace_id=? ORDER BY id DESC LIMIT 30", [id]) : [];
  const invoices = can("billing.manage") ? await q("SELECT * FROM invoices WHERE workspace_id=? ORDER BY id DESC LIMIT 20", [id]) : [];
  const audit = can("audit.view") ? await q("SELECT a.*, u.email actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.workspace_id=? ORDER BY a.id DESC LIMIT 30", [id]) : [];
  const plans = (await q("SELECT id, name FROM plans WHERE active=1 ORDER BY sort")).map((p) => [p.id, p.name] as [number, string]);
  const act = clientAction.bind(null, id);
  const live = !!ws.provider_subscription_id;

  return (
    <>
      <Link href="/admin/clients" className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All clients</Link>
      <PageHeader icon={<Building2Icon />} tone="blue" title={ws.name} desc={`/w/${ws.slug} · joined ${fmtDate(ws.created_at)}`}>
        <Badge>{ws.status}</Badge>
        {can("support.view") && (
          <Modal label="Open support view" title="Open scoped support view" className="btn-primary">
            <ActionForm action={startSupport.bind(null, id)} className="space-y-3">
              <p className="text-[12.5px]">You will see this workspace as a {can("support.edit") ? "support editor" : "read-only viewer"}. A banner shows throughout, and every page and action is logged with your reason.</p>
              <Reason />
              <Select label="Duration" name="minutes" defaultValue="60" options={[["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["240", "4 hours"]]} />
              <Submit>Start support view</Submit>
            </ActionForm>
          </Modal>
        )}
      </PageHeader>
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <Card title="Subscription">
            <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-[12.5px]">
              <dt className="text-mute">Plan</dt><dd>{ws.plan ?? "None"} · {ws.billing_interval}</dd>
              <dt className="text-mute">Provider ref</dt><dd className="font-mono text-[11.5px]">{ws.provider_subscription_id ?? "—"} ({providerName()})</dd>
              <dt className="text-mute">Period ends</dt><dd>{fmtDate(ws.current_period_end, "Asia/Kolkata", true)}{ws.cancel_at_period_end ? " (cancels)" : ""}</dd>
              <dt className="text-mute">Trial ends</dt><dd>{fmtDate(ws.trial_ends_at, "Asia/Kolkata", true)}</dd>
              <dt className="text-mute">Grace ends</dt><dd>{fmtDate(ws.grace_ends_at, "Asia/Kolkata", true)}</dd>
              <dt className="text-mute">Access override</dt><dd>{ws.override_until && new Date(ws.override_until).getFullYear() >= 2099 ? <><Badge tone="green">Lifetime</Badge> {ws.override_reason}</> : ws.override_until ? `until ${fmtDate(ws.override_until, "Asia/Kolkata", true)}: ${ws.override_reason}` : "—"}</dd>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {can("clients.manage") && (ws.status === "suspended" ? (
                <Modal label="Reactivate" title="Reactivate workspace" className="btn-primary btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="reactivate" /><Reason /><Submit>Reactivate</Submit></ActionForm></Modal>
              ) : (
                <Modal label="Suspend" title="Suspend workspace" className="btn-danger btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="suspend" /><p className="text-[12.5px]">Members are locked out, public pages go offline and sending stops. Data is kept.</p><Reason /><Submit className="btn-danger">Suspend</Submit></ActionForm></Modal>
              ))}
              {can("clients.manage") && (
                <Modal label="Time-limited access" title="Grant temporary full access" className="btn btn-sm">
                  <ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="override" /><Field label="Full access until" name="until" type="datetime-local" required hint="Up to 90 days. Overrides read-only states, not suspension." /><Reason /><Submit>Grant access</Submit></ActionForm>
                  {ws.override_until && <ActionForm action={act} className="mt-3 space-y-2 border-t border-line pt-3"><input type="hidden" name="intent" value="clear_override" /><Reason /><Submit className="btn">Remove override</Submit></ActionForm>}
                </Modal>
              )}
              {can("clients.manage") && (
                <Modal label="Lifetime subscription" title="Grant lifetime subscription" className="btn btn-sm">
                  <ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="lifetime" /><Select label="Plan" name="plan_id" defaultValue={ws.plan_id ?? ""} options={plans} hint="Full access with this plan's limits, with no end date and no further billing. Any running subscription is cancelled. Remove it later with “Remove override”." /><Reason /><Submit>Grant lifetime</Submit></ActionForm>
                </Modal>
              )}
              {can("billing.manage") && (
                <>
                  <Modal label="Extend trial" title="Extend or start trial" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="extend_trial" /><Field label="Days" name="days" type="number" min={1} max={60} defaultValue={7} />{!ws.plan_id && <Select label="Plan" name="plan_id" options={plans} />}<Reason /><Submit>Extend</Submit></ActionForm></Modal>
                  <Modal label="Change plan" title="Change plan" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="change_plan" /><Select label="New plan" name="plan_id" defaultValue={ws.plan_id ?? ""} options={plans} hint={live ? "Applied through the payment provider." : "No live subscription: changes limits only."} /><Reason /><Submit>Change plan</Submit></ActionForm></Modal>
                  {live && <Modal label="Cancel at period end" title="Cancel subscription" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="cancel" /><Reason /><Submit className="btn-danger">Schedule cancellation</Submit></ActionForm></Modal>}
                  {live && <Modal label="Re-sync from provider" title="Reconcile" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="reconcile" /><Reason /><Submit>Re-sync</Submit></ActionForm></Modal>}
                  {live && providerName() === "sandbox" && (
                    <Modal label="Sandbox: simulate renewal" title="Simulate a renewal charge" className="btn btn-sm">
                      <ActionForm action={act} className="space-y-3"><Reason /><div className="flex gap-2"><button name="intent" value="sim_renew" className="btn-primary">Renewal succeeds</button><button name="intent" value="sim_fail" className="btn-danger">Renewal fails</button></div></ActionForm>
                    </Modal>
                  )}
                </>
              )}
            </div>
          </Card>
          {can("billing.manage") && (
            <Card title="Subscription history and invoices" pad={false}>
              <Table head={["When", "Event", "Detail"]}>
                {invoices.map((i) => <tr key={`i${i.id}`}><td className="whitespace-nowrap">{fmtDate(i.paid_at ?? i.created_at, "Asia/Kolkata", true)}</td><td><Badge tone="green">invoice {i.status}</Badge></td><td>{money(i.amount, i.currency)} · <span className="font-mono text-[11px]">{i.provider_invoice_id}</span></td></tr>)}
                {history.map((h) => <tr key={h.id}><td className="whitespace-nowrap">{fmtDate(h.created_at, "Asia/Kolkata", true)}</td><td className="font-semibold text-ink">{String(h.type).replace(/[._]/g, " ")}</td><td className="max-w-[320px] truncate font-mono text-[11px]">{h.detail}</td></tr>)}
              </Table>
            </Card>
          )}
          {can("audit.view") && (
            <Card title="Audit trail" pad={false}>
              <Table head={["When", "Actor", "Action", "Reason"]}>
                {audit.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{fmtDate(a.created_at, "Asia/Kolkata", true)}</td><td className="max-w-[180px] truncate">{a.actor ?? a.actor_type}</td><td className="font-semibold text-ink">{a.action}</td><td className="max-w-[240px] truncate">{a.reason ?? "—"}</td></tr>)}
              </Table>
            </Card>
          )}
        </div>
        <div className="space-y-3">
          <Card title="Usage"><div className="space-y-2.5">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <Meter key={k} label={LIMIT_LABELS[k]} used={use[k]} limit={lim[k]} />)}</div></Card>
          <Card title="Members">
            <ul className="space-y-1.5 text-[12px]">{members.map((m, i) => <li key={i} className="flex justify-between gap-2"><span className="min-w-0 truncate">{m.name || m.email}</span><span className="whitespace-nowrap text-mute">{ROLES[m.role]?.label}{m.status === "invited" ? " · invited" : ""}</span></li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
