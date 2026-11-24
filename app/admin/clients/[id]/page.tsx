import Link from "next/link";
import { Building2 as Building2Icon } from "lucide-react";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeIndianRupee, CalendarClock, ExternalLink, KeyRound, Mail, Settings2, StickyNote, Trash2, Users } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { getSetting, one, pj, q } from "@/lib/db";
import { LIMIT_LABELS, limitsFor, money, providerName, usageFor, type Limits } from "@/lib/billing";
import { ROLES } from "@/lib/perm";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Field, ImagePick, Meter, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { clientAction, startSupport } from "@/app/actions/admin";

export const metadata = { title: "Client" };
const Reason = () => <Field label="Reason (kept in the audit log)" name="reason" required minLength={5} maxLength={250} />;

export default async function Client({ params }: { params: Promise<{ id: string }> }) {
  const { can } = await adminCtx("clients.view");
  const id = Number((await params).id) || 0;
  const ws = await one("SELECT w.*, p.name plan, p.currency FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id WHERE w.id=?", [id]);
  if (!ws) notFound();
  const [lim, use] = [await limitsFor(id), await usageFor(id)];
  const members = await q("SELECT m.role, m.status, COALESCE(u.email, m.invited_email) email, u.name, u.phone FROM memberships m LEFT JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.status<>'revoked'", [id]);
  const history = can("billing.manage") ? await q("SELECT * FROM subscription_events WHERE workspace_id=? ORDER BY id DESC LIMIT 30", [id]) : [];
  const invoices = can("billing.manage") ? await q("SELECT * FROM invoices WHERE workspace_id=? ORDER BY id DESC LIMIT 20", [id]) : [];
  const audit = can("audit.view") ? await q("SELECT a.*, u.email actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.workspace_id=? ORDER BY a.id DESC LIMIT 30", [id]) : [];
  const plans = (await q("SELECT id, name FROM plans WHERE active=1 ORDER BY sort")).map((p) => [p.id, p.name] as [number, string]);
  const act = clientAction.bind(null, id);
  const lifetimeId = (await one("SELECT id FROM plans WHERE code='lifetime'"))?.id ?? ws.plan_id ?? "";
  const people = (await q("SELECT u.email, u.disabled FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.status<>'revoked' AND u.is_platform=0", [id]));
  const emails = people.map((p) => [String(p.email), `${p.email}${p.disabled ? " (blocked)" : ""}`] as [string, string]);
  const note = await getSetting<{ text?: string; by?: string; at?: string }>(`client_note:${id}`, {});
  const k = (await one(`SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=?) leads,
      (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND amount>0) sales, (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND amount>0 AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) rev30,
      (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) mails30,
      (SELECT MAX(created_at) FROM inbound_events WHERE workspace_id=?) lastEvent,
      (SELECT MAX(s.created_at) FROM sessions s JOIN memberships m ON m.user_id=s.user_id WHERE m.workspace_id=?) lastLogin,
      (SELECT COALESCE(SUM(amount),0) FROM invoices WHERE workspace_id=? AND status='paid') paid`, [id, id, id, id, id, id, id]))!;
  const R = <Reason />;
  const live = !!ws.provider_subscription_id;

  return (
    <>
      <Link href="/admin/clients" className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All clients</Link>
      <PageHeader icon={<Building2Icon />} tone="blue" title={ws.name} desc={`/${ws.slug} · joined ${fmtDate(ws.created_at)}`}>
        <Badge>{ws.status}</Badge>
        <a href={`/${ws.slug}`} target="_blank" rel="noreferrer" className="btn btn-sm"><ExternalLink className="h-3.5 w-3.5" />Open panel URL</a>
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
      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={<Users />} tone="blue" label="Students & leads" value={Number(k.leads).toLocaleString("en-IN")} />
        <Stat icon={<BadgeIndianRupee />} tone="green" label="Their sales (30 days)" value={money(Number(k.rev30))} sub={`${Number(k.sales).toLocaleString("en-IN")} paid enrollments in all`} />
        <Stat icon={<Mail />} tone="pink" label="Emails (30 days)" value={Number(k.mails30).toLocaleString("en-IN")} />
        <Stat icon={<BadgeIndianRupee />} tone="purple" label="Paid to you" value={money(Number(k.paid))} sub="All invoices" />
        <Stat icon={<CalendarClock />} tone="orange" label="Last sign-in" value={k.lastLogin ? fmtDate(k.lastLogin, "Asia/Kolkata") : "Never"} />
        <Stat icon={<CalendarClock />} tone="teal" label="Last app event" value={k.lastEvent ? fmtDate(k.lastEvent, "Asia/Kolkata") : "None"} sub="From Appx webhooks" />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <Card title="Subscription">
            <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-[12.5px]">
              <dt className="text-mute">Plan</dt><dd>{ws.plan ?? "None"} · {ws.billing_interval}</dd>
              <dt className="text-mute">Provider ref</dt><dd className="font-mono text-[11.5px]">{ws.provider_subscription_id ?? "—"} ({providerName()})</dd>
              <dt className="text-mute">Period ends</dt><dd>{fmtDate(ws.current_period_end, "Asia/Kolkata", true)}{ws.cancel_at_period_end ? " (cancels)" : ""}</dd>
              <dt className="text-mute">Trial ends</dt><dd>{fmtDate(ws.trial_ends_at, "Asia/Kolkata", true)}</dd>
              <dt className="text-mute">Grace ends</dt><dd>{fmtDate(ws.grace_ends_at, "Asia/Kolkata", true)}</dd>
              <dt className="text-mute">Access override</dt><dd>{ws.billing_interval === "lifetime" ? <><Badge tone={ws.override_until && new Date(ws.override_until) > new Date() ? "green" : "red"}>Unlimited Use</Badge> valid until {fmtDate(ws.override_until, "Asia/Kolkata")}</> : ws.override_until && new Date(ws.override_until).getFullYear() >= 2099 ? <><Badge tone="green">No end date</Badge> {ws.override_reason}</> : ws.override_until ? `until ${fmtDate(ws.override_until, "Asia/Kolkata", true)}: ${ws.override_reason}` : "—"}</dd>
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
                <Modal label="Upgrade to Unlimited Use" title="Upgrade to Unlimited Use (3 years)" className="btn-primary btn-sm">
                  <ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="lifetime" /><Select label="Plan" name="plan_id" defaultValue={lifetimeId} options={plans} hint="Full access with this plan's limits for 3 years from today (granting again restarts the 3 years). No online billing: record the payment with Mark paid. Any running subscription is cancelled." /><Reason /><Submit>Grant Unlimited Use</Submit></ActionForm>
                </Modal>
              )}
              {can("billing.manage") && (
                <>
                  <Modal label="Mark paid (offline)" title="Payment received outside the gateway" className="btn btn-sm">
                    <ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="mark_paid" />
                      <p className="text-[12.5px]">For UPI, bank transfer or cash. Gives full access for the months paid and records an invoice.</p>
                      <Select label="Plan" name="plan_id" defaultValue={ws.plan_id ?? ""} options={plans} />
                      <div className="grid grid-cols-2 gap-2"><Field label="Months" name="months" type="number" min={1} max={36} defaultValue={1} /><Field label="Amount received (₹)" name="amount" type="number" min={0} defaultValue={0} /></div>
                      <Reason /><Submit>Activate</Submit></ActionForm>
                  </Modal>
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
          <Card title="Usage"><div className="space-y-2.5">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <Meter key={k} mb={k === "storage"} label={LIMIT_LABELS[k]} used={use[k]} limit={lim[k]} />)}</div></Card>
          {can("clients.manage") && (
            <Card title="Logins & passwords" icon={<KeyRound />}>
              {emails.length === 0 ? <p className="text-[12.5px] text-mute">No members with an account yet.</p> : (
                <div className="flex flex-wrap gap-1.5">
                  <Modal label="Edit profile" title="Edit a member's profile" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="edit_member" /><Select label="Member" name="email" options={emails} /><Field label="Name" name="name" maxLength={120} hint="Leave a field blank to keep it." /><Field label="New sign-in email" name="new_email" type="email" autoComplete="off" hint="They are signed out and the old address is told." /><Field label="Mobile number" name="phone" type="tel" maxLength={20} placeholder="+91 98765 43210" />{R}<Submit>Save profile</Submit></ActionForm></Modal>
                  <Modal label="Send reset link" title="Email a password reset link" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="reset_link" /><Select label="Member" name="email" options={emails} />{R}<Submit>Send link</Submit></ActionForm></Modal>
                  <Modal label="Set new password" title="Set a new password" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="set_password" /><Select label="Member" name="email" options={emails} /><Field label="New password" name="password" type="text" required minLength={10} autoComplete="off" hint="At least 10 characters with letters and numbers. They are signed out everywhere." />{R}<Submit>Set password</Submit></ActionForm></Modal>
                  <Modal label="Block / unblock login" title="Block or unblock a login" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><Select label="Member" name="email" options={emails} />{R}<div className="flex gap-2"><button name="intent" value="block_login" className="btn-danger">Block</button><button name="intent" value="unblock_login" className="btn">Unblock</button></div></ActionForm></Modal>
                  <Modal label="Make owner" title="Transfer ownership" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="transfer_owner" /><Select label="New owner" name="email" options={emails} hint="The current owner becomes an admin." />{R}<Submit>Transfer</Submit></ActionForm></Modal>
                  <Modal label="Sign out everyone" title="Sign out all members" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="signout_all" /><p className="text-[12.5px]">Every member must sign in again.</p>{R}<Submit>Sign out all</Submit></ActionForm></Modal>
                </div>
              )}
            </Card>
          )}
          {can("clients.manage") && (
            <Card title="Client tools" icon={<Settings2 />}>
              <div className="flex flex-wrap gap-1.5">
                <Modal label="Name, logo & URL" title="Business name, logo and panel address" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="rename" /><Field label="Business name" name="name" defaultValue={ws.name} required maxLength={120} /><ImagePick label="Logo" name="logo" value={pj<{ logo?: string }>(ws.brand, {}).logo} hint="Square PNG, JPG or WebP, up to 500 KB. Shown in their sidebar and on landing pages." /><Field label="Panel address" name="slug" defaultValue={ws.slug} required maxLength={60} hint="Letters, numbers and dashes. Old links stop working." />{R}<Submit>Save</Submit></ActionForm></Modal>
                <ActionButton action={act} fields={{ intent: "platform_mail", on: pj<Record<string, unknown>>(ws.sender, {}).platform_ok ? "0" : "1" }} className="btn btn-sm" confirm={pj<Record<string, unknown>>(ws.sender, {}).platform_ok ? "Stop this workspace from using the platform mailbox?" : "Let this workspace send through the platform mailbox?"}>{pj<Record<string, unknown>>(ws.sender, {}).platform_ok ? "Platform mailbox: on" : "Platform mailbox: off"}</ActionButton>
                <Modal label="Bonus emails" title="Give extra emails this month" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="bonus_emails" /><Field label="Extra emails" name="emails" type="number" min={1} defaultValue={500} />{R}<Submit>Add</Submit></ActionForm></Modal>
                <Modal label="Email the owner" title="Write to the owner and admins" className="btn btn-sm"><ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="email_owner" /><Field label="Subject" name="subject" required maxLength={150} /><label className="block"><span className="label">Message</span><textarea name="message" rows={6} required maxLength={5000} className="input h-auto py-2" /></label>{R}<Submit>Send</Submit></ActionForm></Modal>
              </div>
              <ActionForm action={act} className="mt-3 space-y-2 border-t border-line pt-3"><input type="hidden" name="intent" value="note" /><input type="hidden" name="reason" value="Internal note" />
                <label className="block"><span className="label inline-flex items-center gap-1"><StickyNote className="h-3.5 w-3.5" />Internal note (only staff see it)</span><textarea name="note" rows={3} defaultValue={note.text ?? ""} maxLength={4000} className="input h-auto py-2" /></label>
                {note.at && <p className="text-[11px] text-mute">Last saved by {note.by} · {fmtDate(note.at, "Asia/Kolkata", true)}</p>}
                <Submit className="btn btn-sm">Save note</Submit>
              </ActionForm>
            </Card>
          )}
          <Card title="Members">
            <ul className="space-y-1.5 text-[12px]">{members.map((m, i) => <li key={i} className="flex justify-between gap-2"><span className="min-w-0"><span className="block truncate text-ink" title={m.email}>{m.name || m.email}</span><span className="block truncate text-[11px] text-mute">{m.email}{m.phone ? ` · ${m.phone}` : ""}</span></span><span className="whitespace-nowrap text-mute">{ROLES[m.role]?.label}{m.status === "invited" ? " · invited" : ""}</span></li>)}</ul>
          </Card>
          {can("clients.manage") && (
            <Card title="Danger zone" icon={<Trash2 />}>
              <p className="text-[12px] text-copy">Deletes the client and all its students, emails, pages and settings. Invoices and the audit log are kept. This cannot be undone.</p>
              <Modal label="Delete client" title={`Delete ${ws.name}?`} className="btn-danger btn-sm mt-2">
                <ActionForm action={act} className="space-y-3"><input type="hidden" name="intent" value="delete" />
                  <p className="text-[12.5px]">Everything in this workspace is removed for good. Any running subscription is cancelled.</p>
                  <Field label={`Type ${ws.slug} to confirm`} name="confirm" required autoComplete="off" />{R}<Submit className="btn-danger">Delete permanently</Submit>
                </ActionForm>
              </Modal>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
