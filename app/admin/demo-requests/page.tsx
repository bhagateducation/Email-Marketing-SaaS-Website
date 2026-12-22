import { adminCtx } from "@/lib/auth";
import { Inbox as InboxIcon } from "@/components/ico";
import { q } from "@/lib/db";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Table } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { setDemoStatus } from "@/app/actions/admin";

export const metadata = { title: "Demo requests" };

export default async function Demos() {
  await adminCtx("site.manage");
  const rows = await q("SELECT * FROM demo_requests ORDER BY status='new' DESC, id DESC LIMIT 300");
  return (
    <>
      <PageHeader icon={<InboxIcon />} tone="teal" title="Demo requests" desc="Submitted from the public Book a demo page." />
      <Card pad={false}>
        {rows.length === 0 ? <Empty title="No demo requests yet" /> : (
          <Table head={["Contact", "Institute", "Message", "Received", "Status", ""]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="max-w-[220px]"><span className="block break-words font-semibold text-ink">{r.name}</span><a href={`mailto:${r.email}`} className="block break-words text-[11px] text-brand">{r.email}</a>{r.phone && <span className="block whitespace-nowrap text-[11px] text-mute">{r.phone}</span>}</td>
                <td className="max-w-[180px] break-words">{r.institute}</td>
                <td className="max-w-[340px]"><p className="break-words text-[12px]" title={r.message}>{r.message || "—"}</p></td>
                <td className="whitespace-nowrap">{fmtDate(r.created_at, "Asia/Kolkata", true)}</td><td><Badge>{r.status}</Badge></td>
                <td><div className="flex justify-end gap-1.5">
                  {r.status !== "contacted" && <ActionButton action={setDemoStatus} fields={{ id: r.id, status: "contacted" }}>Mark contacted</ActionButton>}
                  {r.status !== "closed" && <ActionButton action={setDemoStatus} fields={{ id: r.id, status: "closed" }}>Close</ActionButton>}
                </div></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
