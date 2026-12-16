import { Plus, ShieldCheck, UsersRound as UsersRoundIcon } from "lucide-react";
import { HELP } from "@/components/help";
import { wsPage } from "@/lib/auth";
import { q, pj, type Row } from "@/lib/db";
import { limitsFor, usageFor, fmtLimit } from "@/lib/billing";
import { PERMS, ROLES } from "@/lib/perm";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, Field, PageHeader, Select, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { inviteMember, saveGroup, updateMember } from "@/app/actions/account";
import { LabelIcon } from "@/components/icons";

export const metadata = { title: "Team" };

export default async function Team({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "team.manage");
  const id = ctx.ws.id;
  // Members, roles, plan limits and usage are independent reads: side by side.
  const [members, groups, lim, use] = await Promise.all([
    q("SELECT m.*, u.name, COALESCE(u.email, m.invited_email) email, g.name grp FROM memberships m LEFT JOIN users u ON u.id=m.user_id LEFT JOIN permission_groups g ON g.id=m.group_id WHERE m.workspace_id=? AND m.status<>'revoked' ORDER BY m.status, m.id", [id]),
    q("SELECT * FROM permission_groups WHERE workspace_id=? ORDER BY name", [id]),
    limitsFor(id), usageFor(id),
  ]);
  const roleOpts = Object.entries(ROLES).filter(([k]) => (k !== "owner" || ctx.role === "owner") && (k !== "custom" || groups.length > 0)).map(([k, v]) => [k, v.label] as [string, string]);
  const groupOpts = groups.map((g) => [g.id, g.name] as [number, string]);

  const RoleFields = ({ m }: { m?: Row }) => (
    <>
      <Select label="Role" name="role" defaultValue={m?.role ?? "admissions"} options={roleOpts} />
      {groups.length > 0 && <Select label="Permission group" name="group_id" defaultValue={m?.group_id ?? ""} options={groupOpts} hint="Used only when the role is Custom group." />}
    </>
  );
  const GroupForm = ({ g }: { g?: Row }) => {
    const has = pj<string[]>(g?.permissions, []);
    return (
      <ActionForm action={saveGroup.bind(null, slug)} reset={!g} className="space-y-3">
        {g && <input type="hidden" name="id" value={g.id} />}
        <Field label="Group name" name="name" required defaultValue={g?.name} maxLength={80} />
        <fieldset className="grid gap-1.5 sm:grid-cols-2"><legend className="label"><LabelIcon text="Permissions" />Permissions</legend>
          {Object.entries(PERMS).map(([k, label]) => <Check key={k} name={`perm:${k}`} defaultChecked={has.includes(k)} label={label} disabled={k === "billing.manage" && ctx.role !== "owner"} />)}
        </fieldset>
        <div className="flex gap-2"><Submit>{g ? "Save group" : "Create group"}</Submit>{g && <button name="intent" value="delete" className="btn-danger">Delete</button>}</div>
      </ActionForm>
    );
  };

  return (
    <>
      <PageHeader info={HELP.team} icon={<UsersRoundIcon />} tone="purple" title="Team" desc={`${use.seats} of ${fmtLimit(lim.seats)} seats used, including pending invitations`}>
        <Modal label="New permission group" title="New permission group" className="btn" wide><GroupForm /></Modal>
        <Modal label={<><Plus className="h-3.5 w-3.5" />Invite member</>} title="Invite member" className="btn-primary">
          <ActionForm action={inviteMember.bind(null, slug)} reset className="space-y-3">
            <Field label="Email" name="email" type="email" required />
            <RoleFields />
            <div className="flex items-center gap-2"><Submit>Send invitation</Submit><Note title="Invitations">Invitations expire after 7 days and can be withdrawn at any time.</Note></div>
          </ActionForm>
        </Modal>
      </PageHeader>
      <div className="grid items-start gap-3 xl:grid-cols-[1fr_340px]">
        <div className="space-y-3">
        <Card title="Members" pad={false}>
          <Table head={["Member", "Role", "Status", "Since", ""]}>
            {members.map((m) => (
              <tr key={m.id}>
                <td className="max-w-[240px]"><span className="block truncate font-semibold text-ink">{m.name || "Invited"}{m.user_id === ctx.user.id && " (you)"}</span><span className="block truncate text-xs text-mute">{m.email}</span></td>
                <td>{m.role === "custom" ? m.grp ?? "Custom" : ROLES[m.role]?.label}</td>
                <td><Badge>{m.status}</Badge></td><td className="whitespace-nowrap">{fmtDate(m.created_at, ctx.ws.timezone)}</td>
                <td><div className="flex justify-end gap-1.5">
                  {m.status === "active" && m.user_id !== ctx.user.id && (
                    <Modal label="Change role" title={`Role for ${m.name || m.email}`}>
                      <ActionForm action={updateMember.bind(null, slug)} className="space-y-3"><input type="hidden" name="id" value={m.id} /><RoleFields m={m} /><Submit>Save role</Submit></ActionForm>
                    </Modal>
                  )}
                  {m.user_id !== ctx.user.id && <ActionButton action={updateMember.bind(null, slug)} fields={{ id: m.id, intent: "remove" }} confirm={m.status === "invited" ? "Withdraw this invitation?" : "Remove this person? They lose access immediately."} className="btn-danger btn-sm">{m.status === "invited" ? "Withdraw" : "Remove"}</ActionButton>}
                </div></td>
              </tr>
            ))}
          </Table>
        </Card>
      <Card title="Built-in roles">
        <dl className="grid gap-x-6 gap-y-2.5 text-xs sm:grid-cols-2">
          {Object.entries(ROLES).filter(([k]) => k !== "custom").map(([k, r]) => <div key={k}><dt className="flex items-center gap-1.5 font-semibold text-ink"><ShieldCheck className="h-3.5 w-3.5 text-ink" strokeWidth={2.2} aria-hidden />{r.label}</dt><dd className="text-mute">{k === "owner" ? "Everything, including billing." : k === "admin" ? "Everything except billing." : r.perms.map((p) => PERMS[p].toLowerCase()).join("; ")}</dd></div>)}
        </dl>
      </Card>
        </div>
        <div className="space-y-3">
          <Card title="Custom permission groups" pad={false}>
            {groups.length === 0 ? <Empty title="No custom groups" desc="Create a group when the built-in roles do not fit, for example a counsellor who can also review scholarships." /> : (
              <ul className="divide-y divide-line">
                {groups.map((g) => <li key={g.id} className="flex items-center justify-between gap-2 px-3.5 py-2 text-sm"><span className="min-w-0"><b className="block truncate text-ink">{g.name}</b><span className="text-xs text-mute">{pj<string[]>(g.permissions, []).length} permissions</span></span><Modal label="Edit" title="Edit group" wide><GroupForm g={g} /></Modal></li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
