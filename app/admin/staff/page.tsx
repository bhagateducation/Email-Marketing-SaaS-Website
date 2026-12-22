import { Plus } from "@/components/ico";
import { ShieldCheck as ShieldCheckIcon } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { q, pj, type Row } from "@/lib/db";
import { PLATFORM_PERMS } from "@/lib/perm";
import { Badge, Card, Check, Empty, Field, PageHeader, Table } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { saveStaff } from "@/app/actions/admin";
import { LabelIcon } from "@/components/icons";

export const metadata = { title: "Staff" };

export default async function Staff() {
  const { user } = await adminCtx("staff.manage");
  const staff = await q("SELECT id, name, email, platform_perms, totp_enabled, disabled FROM users WHERE is_platform=1 ORDER BY disabled, name");
  const Perms = ({ s }: { s?: Row }) => {
    const has = pj<string[]>(s?.platform_perms, []);
    return <fieldset className="grid gap-1.5 sm:grid-cols-2"><legend className="label"><LabelIcon text="Permissions" />Permissions</legend>{Object.entries(PLATFORM_PERMS).map(([k, l]) => <Check key={k} name={`perm:${k}`} defaultChecked={has.includes(k)} label={l} />)}</fieldset>;
  };
  return (
    <>
      <PageHeader icon={<ShieldCheckIcon />} tone="purple" title="Platform staff" desc="Every staff account must use an authenticator app. Billing, client management, plans, support, exports and audit are separate permissions.">
        <Modal label={<><Plus className="h-3.5 w-3.5" />Add staff</>} title="Add staff member" className="btn-primary" wide>
          <ActionForm action={saveStaff} reset className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Name" name="name" required /><Field label="Email" name="email" type="email" required /></div>
            <Perms />
            <Submit>Create and email set-password link</Submit>
          </ActionForm>
        </Modal>
      </PageHeader>
      <Card pad={false}>
        <Table head={["Staff member", "Permissions", "MFA", "Status", ""]} empty={staff.length ? null : <Empty title="No staff yet" desc="Invite a staff member with the form on this page." />}>
          {staff.map((s) => (
            <tr key={s.id}>
              <td className="max-w-[220px]"><span className="block break-words font-semibold text-ink">{s.name}{s.id === user.id && " (you)"}</span><span className="block break-words text-[11px] text-mute">{s.email}</span></td>
              <td className="max-w-[360px]"><div className="flex flex-wrap gap-1">{pj<string[]>(s.platform_perms, []).map((p) => <Badge key={p} tone="gray">{p}</Badge>)}</div></td>
              <td>{s.totp_enabled ? <Badge tone="green">enrolled</Badge> : <Badge tone="orange">at next sign-in</Badge>}</td>
              <td><Badge tone={s.disabled ? "red" : "green"}>{s.disabled ? "disabled" : "active"}</Badge></td>
              <td><div className="flex justify-end gap-1.5">
                <Modal label="Permissions" title={`Permissions for ${s.name}`} wide><ActionForm action={saveStaff} className="space-y-3"><input type="hidden" name="id" value={s.id} /><Perms s={s} /><Submit>Save</Submit></ActionForm></Modal>
                {s.id !== user.id && <ActionButton action={saveStaff} fields={{ id: s.id, intent: "reset_mfa" }} confirm="Reset this person's authenticator? They must enrol again and are signed out.">Reset MFA</ActionButton>}
                {s.id !== user.id && <ActionButton action={saveStaff} fields={{ id: s.id, intent: s.disabled ? "enable" : "disable" }} confirm={s.disabled ? undefined : "Disable this account? They are signed out immediately."} className={s.disabled ? "btn btn-sm" : "btn-danger btn-sm"}>{s.disabled ? "Enable" : "Disable"}</ActionButton>}
                {s.id !== user.id && !!s.disabled && <ActionButton action={saveStaff} fields={{ id: s.id, intent: "remove" }} confirm={`Remove ${s.email} from staff? This cannot be undone. Client workspaces and a client login with the same email stay as they are.`} className="btn-danger btn-sm">Remove</ActionButton>}
              </div></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
