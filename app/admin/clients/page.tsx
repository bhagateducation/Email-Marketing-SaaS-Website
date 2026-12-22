import Link from "@/components/panel-link";
import { Building2 as Building2Icon } from "@/components/ico";
import { Plus } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { onboardClient } from "@/app/actions/admin";

export const metadata = { title: "Clients" };
const STATUSES = ["pending", "trialing", "active", "past_due", "cancelled", "expired", "suspended"];

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; deleted?: string }> }) {
  const { can } = await adminCtx("clients.view");
  const sp = await searchParams;
  const where: string[] = [], p: unknown[] = [];
  if (sp.q) { where.push("(w.name LIKE ? OR w.slug LIKE ? OR EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=w.id AND u.email LIKE ?))"); const s = `%${sp.q}%`; p.push(s, s, s); }
  if (sp.status && STATUSES.includes(sp.status)) { where.push("w.status=?"); p.push(sp.status); }
  const rows = await q(
    `SELECT w.id, w.name, w.slug, w.status, w.created_at, w.current_period_end, w.trial_ends_at, p.name plan,
       (SELECT COUNT(*) FROM leads l WHERE l.workspace_id=w.id) leads, (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id=w.id AND m.status='active') seats,
       (SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=w.id AND m.role='owner' ORDER BY m.id LIMIT 1) owner
     FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY w.id DESC LIMIT 200`, p);
  const plans = (await q("SELECT id, name FROM plans WHERE active=1 ORDER BY sort")).map((x) => [x.id, x.name] as [number, string]);
  return (
    <>
      <PageHeader icon={<Building2Icon />} tone="blue" title="Clients" desc={`${rows.length} shown`}>
        {can("clients.manage") && (
          <Modal label={<><Plus className="h-3.5 w-3.5" />Onboard client</>} title="Onboard a client" className="btn-primary">
            <ActionForm action={onboardClient} className="space-y-3">
              <Field label="Business name" name="name" required maxLength={120} />
              <Field label="Owner email" name="email" type="email" required hint="They receive an invitation to set a password and sign in." />
              <div className="grid grid-cols-2 gap-2"><Select label="Plan" name="plan_id" options={plans} /><Field label="Trial days" name="trial_days" type="number" min={0} max={90} defaultValue={14} hint="0 = must pay first" /></div>
              <Field label="Note for the audit log" name="reason" maxLength={250} placeholder="Signed after demo call" />
              <Submit>Create and invite</Submit>
            </ActionForm>
          </Modal>
        )}
      </PageHeader>
      {sp.deleted && <p role="status" className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800">Client deleted.</p>}
      <Card pad={false}>
        <form className="flex flex-wrap gap-2 border-b border-line p-2.5" role="search" aria-label="Search clients">
          <label className="min-w-[180px] flex-1"><span className="sr-only">Search clients</span><input name="q" defaultValue={sp.q} placeholder="Search by institute, URL name or member email" className="input" /></label>
          <select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="input w-auto"><option value="">Any status</option>{STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
          <button className="btn">Search</button>{(sp.q || sp.status) && <Link href="/admin/clients" className="btn">Clear</Link>}
        </form>
        {rows.length === 0 ? <Empty title="No clients match" desc="Try a different search." /> : (
          <Table head={["Client", "Owner", "Plan", "Status", "Leads", "Seats", "Renews / trial ends", "Joined"]}>
            {rows.map((w) => (
              <tr key={w.id}>
                <td className="max-w-[220px]"><Link href={`/admin/clients/${w.id}`} className="block break-words font-semibold text-ink hover:text-brand">{w.name}</Link><span className="block break-words text-[11px] text-mute">/{w.slug}</span></td>
                <td className="max-w-[200px] break-words">{w.owner ?? "—"}</td><td>{w.plan ?? "—"}</td><td><Badge>{w.status}</Badge></td><td>{w.leads}</td><td>{w.seats}</td>
                <td className="whitespace-nowrap">{fmtDate(w.status === "trialing" ? w.trial_ends_at : w.current_period_end)}</td><td className="whitespace-nowrap">{fmtDate(w.created_at)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
