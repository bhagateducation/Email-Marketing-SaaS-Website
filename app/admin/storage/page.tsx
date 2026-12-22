import Link from "@/components/panel-link";
import { Cloud, CircleAlert, Database, HardDrive, Image as ImageIcon, RefreshCw } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { getSetting, one, q } from "@/lib/db";
import { isUnlimited, limitsFor } from "@/lib/billing";
import { fmtBytes, fmtMb, storageAll, usedMb } from "@/lib/storage";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { moveImagesToCloud, setClientStorage, testCloud } from "@/app/actions/storage";
import { r2Missing, r2Ready, r2Where } from "@/lib/r2";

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
        info={<><p>Limits come from the plan (Storage in Plans; Unlimited Use has 3 GB). A size you set here wins over the plan.</p><p>Files are counted exactly; saved data is estimated from row counts and refreshed every 10 minutes.</p></>}>
        <Link href="/admin/storage?fresh=1" prefetch={false} className="btn btn-sm !flex-none"><RefreshCw className="h-3.5 w-3.5" />Recount now</Link>
      </PageHeader>
      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat icon={<HardDrive />} tone="blue" label="All clients use" value={fmtBytes(sum("files") + sum("data"))} sub={`${rows.length} clients`} />
        <Stat icon={<ImageIcon />} tone="pink" label="Uploaded files" value={fmtBytes(sum("files"))} />
        <Stat icon={<Database />} tone="purple" label="Saved data" value={fmtBytes(sum("data"))} />
        <Stat href="/admin/storage?f=full" icon={<CircleAlert />} tone="orange" label="Almost or fully used" value={`${near + full}`} sub={`${full} full · ${near} over 80%`} />
      </div>
      <CloudCard canManage={can("clients.manage")} />
      <Card title={sp.f === "full" ? "Clients over 80%" : "Clients"} icon={<HardDrive />} pad={false} sub="Fullest first"
        actions={sp.f === "full" ? <Link href="/admin/storage" className="btn btn-sm">Show all</Link> : undefined}>
        {list.length === 0 ? <Empty title="No clients here" /> : (
          <Table head={["Client", "Plan", "Used", "Storage", "Usage", "Files", "Data", ""]}>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="max-w-[220px]"><Link href={`/admin/clients/${r.id}`} className="block break-words font-semibold text-ink hover:text-brand">{r.name}</Link><div className="break-words text-[11px] text-mute">/{r.slug} · {r.status}</div></td>
                <td className="whitespace-nowrap">{r.plan ?? "—"}</td>
                <td className="tabular-nums font-semibold text-ink">{fmtMb(r.used)}</td>
                <td className="whitespace-nowrap">{fmtMb(r.max)} {r.own != null ? <Badge tone="purple">custom</Badge> : null}</td>
                <td className="min-w-[120px]">{isUnlimited(r.max) ? <span className="text-mute">—</span> : <div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100"><div className={`h-full rounded-full ${r.pct >= 100 ? "bg-red-500" : r.pct >= 80 ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${Math.min(100, Math.max(2, r.pct))}%` }} /></div><span className="w-9 text-right text-[11.5px] tabular-nums">{r.pct}%</span></div>}</td>
                <td className="tabular-nums">{fmtBytes(r.u.files)} <span className="text-mute">· {r.u.fileCount}</span></td>
                <td className="tabular-nums">{fmtBytes(r.u.data)}</td>
                <td>{can("clients.manage") && (
                  <Modal label="Change" title={`Storage for ${r.name}`} className="btn btn-sm">
                    <ActionForm action={setClientStorage.bind(null, Number(r.id))} className="space-y-3">
                      <p className="text-[12.5px]">Now: <b className="text-ink">{fmtMb(r.used)}</b> used of <b className="text-ink">{fmtMb(r.max)}</b>.</p>
                      <Select label="Storage" name="mode" defaultValue={r.own == null ? "plan" : isUnlimited(r.own) ? "unlimited" : "custom"} options={[["plan", "Follow the plan"], ["custom", "Custom size"], ["unlimited", "Unlimited"]]} />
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

/** Cloud storage (Cloudflare R2): connection status, a test, and moving images out of the hosting database. */
async function CloudCard({ canManage }: { canManage: boolean }) {
  const ready = r2Ready(), where = r2Where();
  const c = await one(`SELECT COALESCE(SUM(in_r2=0 AND LENGTH(data) > 0), 0) dbn, COALESCE(SUM(IF(in_r2=0, LENGTH(data), 0)), 0) dbb,
    COALESCE(SUM(in_r2=1), 0) cn, COALESCE(SUM(IF(in_r2=1, bytes, 0)), 0) cb FROM assets`);
  const dbn = Number(c?.dbn ?? 0), cn = Number(c?.cn ?? 0), missing = r2Missing();
  return (
    <Card title="Cloud storage (Cloudflare R2)" icon={<Cloud />} className="mb-3" sub={ready ? "Connected: new images and archived years go here, not into the hosting database" : "Not connected: everything is still saved in the hosting database"}
      info={<ul><li>Uploaded images and old years of emails and app events can live in Cloudflare R2 instead of the hosting database, so the database stays small.</li><li>The connection is set in the hosting environment (four settings) and is never stored in the database or shown here.</li><li>Students, enrollments, sales and the latest data always stay in the database, so everything stays fast.</li></ul>}>
      {ready && where ? (
        <div className="space-y-3 text-[12.5px]">
          <p>Bucket <b className="text-ink">{where.bucket}</b> <span className="text-mute">· {where.host}</span></p>
          <p>Images in cloud storage: <b className="text-ink">{cn.toLocaleString("en-IN")}</b> ({fmtBytes(Number(c?.cb ?? 0))}) · still in the database: <b className="text-ink">{dbn.toLocaleString("en-IN")}</b> ({fmtBytes(Number(c?.dbb ?? 0))})</p>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <ActionForm action={testCloud} className="!w-auto"><Submit className="btn btn-sm">Test connection</Submit></ActionForm>
              {dbn > 0 && <ActionForm action={moveImagesToCloud} className="!w-auto"><Submit className="btn-primary btn-sm">Move {dbn.toLocaleString("en-IN")} images to cloud</Submit></ActionForm>}
            </div>
          )}
          {dbn > 0 && <p className="text-mute">Each image is checked in the cloud before it leaves the database. Up to 100 per click; press again until none are left.</p>}
        </div>
      ) : (
        <div className="space-y-2 text-[12.5px]">
          <p>To connect: in Cloudflare create a bucket and an <b className="text-ink">API token with Object Read &amp; Write</b> for it, then add these settings in Hostinger (Node.js app → Environment variables) and restart the app:</p>
          <ul className="space-y-1 font-mono text-[11.5px]">
            {["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"].map((k) => <li key={k}><code>{k}</code> {missing.includes(k) ? <Badge tone="orange">missing</Badge> : <Badge tone="green">set</Badge>}</li>)}
          </ul>
          <p className="text-mute">Never paste these keys in a chat or an email. {missing.length === 0 && "All four are set but not valid: check the Account ID (32 letters and digits) and the bucket name."}</p>
        </div>
      )}
    </Card>
  );
}
