import Link from "@/components/panel-link";
import { ScrollText as ScrollTextIcon } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { q } from "@/lib/db";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Table } from "@/components/ui";

export const metadata = { title: "Audit log" };

export default async function Audit({ searchParams }: { searchParams: Promise<{ action?: string; type?: string }> }) {
  await adminCtx("audit.view");
  const sp = await searchParams;
  const w: string[] = [], p: unknown[] = [];
  if (sp.action) { w.push("a.action LIKE ?"); p.push(`${sp.action}%`); }
  if (sp.type) { w.push("a.actor_type=?"); p.push(sp.type); }
  const rows = await q(`SELECT a.*, u.email actor, ws.name wsname FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN workspaces ws ON ws.id=a.workspace_id ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY a.id DESC LIMIT 300`, p);
  return (
    <>
      <PageHeader icon={<ScrollTextIcon />} tone="gray" title="Audit log" desc="Sensitive actions by institute users, platform staff and the system. Entries cannot be edited." />
      <Card pad={false}>
        <form className="flex flex-wrap gap-2 border-b border-line p-2.5">
          <input name="action" defaultValue={sp.action} placeholder="Action starts with, e.g. support." aria-label="Action" className="input max-w-[260px]" />
          <select name="type" defaultValue={sp.type ?? ""} aria-label="Actor type" className="input w-auto"><option value="">Anyone</option><option value="platform">Platform staff</option><option value="user">Institute users</option><option value="system">System</option></select>
          <button className="btn">Filter</button>
        </form>
        {rows.length === 0 ? <Empty title="No entries" /> : (
          <Table head={["When (IST)", "Actor", "Workspace", "Action", "Target", "Reason", "IP"]}>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap">{fmtDate(a.created_at, "Asia/Kolkata", true)}</td>
                <td className="max-w-[190px]"><span className="block break-words">{a.actor ?? "system"}</span><Badge tone={a.actor_type === "platform" ? "purple" : a.actor_type === "system" ? "gray" : "blue"}>{a.actor_type}</Badge></td>
                <td className="max-w-[160px] break-words">{a.workspace_id ? <Link href={`/admin/clients/${a.workspace_id}`} className="hover:text-brand">{a.wsname ?? `#${a.workspace_id}`}</Link> : "—"}</td>
                <td className="font-mono text-[11.5px] text-ink">{a.action}</td><td className="max-w-[180px] break-words">{a.target ?? "—"}</td>
                <td className="max-w-[220px] break-words" title={a.reason ?? ""}>{a.reason ?? "—"}</td><td className="font-mono text-[11px]">{a.ip}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
