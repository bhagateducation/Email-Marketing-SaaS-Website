import Link from "next/link";
import { CircleAlert, Database, HardDrive, Image as ImageIcon, RefreshCw } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { getSetting, q } from "@/lib/db";
import { isUnlimited, limitsFor } from "@/lib/billing";
import { fmtBytes, fmtMb, storageAll, usedMb } from "@/lib/storage";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { setClientStorage } from "@/app/actions/storage";

export const metadata = { title: "Storage" };

export default async function AdminStorage({ searchParams }: { searchParams: Promise<{ fresh?: string; f?: string }> }) {
  const { can } = await adminCtx("clients.view");
  const sp = await searchParams;
  const all = await storageAll(sp.fresh === "1");
  const clients = await q("SELECT w.id, w.name, w.slug, w.status, p.name plan FROM workspaces w LEFT JOIN plans p ON p.id=w.plan_id ORDER BY w.id DESC LIMIT 500");
  const rows = await Promise.all(clients.map(async (w) => {
    const u = all.get(Number(w.id)) ?? { files: 0, fileCount: 0, data: 0, parts: {} };
    const [lim, own] = await Promise.all([limitsFor(Number(w.id)), getSetting<number | null>(`storage_mb:${w.id}`, null)]);
    const used = usedMb(u), max = lim.storage, pct = isUnlimited(max) || !max ? 0 : Math.round((used / max) * 100);
    return { id: Number(w.id), name: String(w.name), slug: String(w.slug), status: String(w.status), plan: w.plan as string | null, u, used, max, pct, own };
  }));
  const list = rows.filter((r) => sp.f === "full" ? r.pct >= 80 : true).sort((a, b) => b.pct - a.pct || b.used - a.used);
  const sum = (k: "files" | "data") => rows.reduce((t, r) => t + r.u[k], 0);
  const near = rows.filter((r) => r.pct >= 80 && r.pct < 100).length, full = rows.filter((r) => r.pct >= 100).length;
  return (
    <>
      <PageHeader icon={<HardDrive />} tone="slate" title="Storage" desc="Every client's storage, their limit, and controls to change it"
        info={<><p>Limits come from the plan (Storage in Plans). Lifetime clients get unlimited. A size you set here wins over both.</p><p>Files are counted exactly; saved data is estimated from row counts and refreshed every 10 minutes.</p></>}>
        <Link href="/admin/storage?fresh=1" prefetch={false} className="btn btn-sm !flex-none"><RefreshCw className="h-3.5 w-3.5" />Recount now</Link>
      </PageHeader>
      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat icon={<HardDrive />} tone="blue" label="All clients use" value={fmtBytes(sum("files") + sum("data"))} sub={`${rows.length} clients`} />
        <Stat icon={<ImageIcon />} tone="pink" label="Uploaded files" value={fmtBytes(sum("files"))} />
        <Stat icon={<Database />} tone="purple" label="Saved data" value={fmtBytes(sum("data"))} />
        <Stat href="/admin/storage?f=full" icon={<CircleAlert />} tone="orange" label="Almost or fully used" value={`${near + full}`} sub={`${full} full · ${near} over 80%`} />
      </div>
      <Card title={sp.f === "full" ? "Clients over 80%" : "Clients"} icon={<HardDrive />} pad={false} sub="Fullest first"
        actions={sp.f === "full" ? <Link href="/admin/storage" className="btn btn-sm">Show all</Link> : undefined}>
        {list.length === 0 ? <Empty title="No clients here" /> : (
          <Table head={["Client", "Plan", "Used", "Storage", "Usage", "Files", "Data", ""]}>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="max-w-[220px]"><Link href={`/admin/clients/${r.id}`} className="block truncate font-semibold text-ink hover:text-brand">{r.name}</Link><div className="truncate text-[11px] text-mute">/{r.slug} · {r.status}</div></td>
                <td className="whitespace-nowrap">{r.plan ?? "—"}</td>
                <td className="tabular-nums font-semibold text-ink">{fmtMb(r.used)}</td>
                <td className="whitespace-nowrap">{fmtMb(r.max)} {r.own != null ? <Badge tone="purple">custom</Badge> : isUnlimited(r.max) ? <Badge tone="green">lifetime</Badge> : null}</td>
                <td className="min-w-[120px]">{isUnlimited(r.max) ? <span className="text-mute">—</span> : <div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100"><div className={`h-full rounded-full ${r.pct >= 100 ? "bg-red-500" : r.pct >= 80 ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${Math.min(100, Math.max(2, r.pct))}%` }} /></div><span className="w-9 text-right text-[11.5px] tabular-nums">{r.pct}%</span></div>}</td>
                <td className="tabular-nums">{fmtBytes(r.u.files)} <span className="text-mute">· {r.u.fileCount}</span></td>
                <td className="tabular-nums">{fmtBytes(r.u.data)}</td>
                <td>{can("clients.manage") && (
                  <Modal label="Change" title={`Storage for ${r.name}`} className="btn btn-sm">
                    <ActionForm action={setClientStorage.bind(null, Number(r.id))} className="space-y-3">
                      <p className="text-[12.5px]">Now: <b className="text-ink">{fmtMb(r.used)}</b> used of <b className="text-ink">{fmtMb(r.max)}</b>.</p>
                      <Select label="Storage" name="mode" defaultValue={r.own == null ? "plan" : isUnlimited(r.own) ? "unlimited" : "custom"} options={[["plan", "Follow the plan (lifetime = unlimited)"], ["custom", "Custom size"], ["unlimited", "Unlimited"]]} />
                      <Field label="Custom size (GB)" name="gb" type="number" step="0.1" min={0.1} defaultValue={r.own != null && !isUnlimited(r.own) ? String(Math.round((r.own / 1024) * 10) / 10) : "5"} hint="Used only with Custom size. 1 = 1 GB, 0.5 = 512 MB." />
                      <Field label="Reason" name="reason" required minLength={5} maxLength={250} placeholder="Why, for the audit log" />
                      <Submit>Save storage</Submit>
                    </ActionForm>
                  </Modal>
                )}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
