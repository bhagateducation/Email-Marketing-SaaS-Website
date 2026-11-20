import Link from "next/link";
import { HardDrive, Image as ImageIcon, Database, Trash2 } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { limitsFor, isUnlimited } from "@/lib/billing";
import { fmtBytes, fmtMb, storageOf, storageOverride, usedMb } from "@/lib/storage";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Meter, PageHeader, Stat, Table } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { deleteFile } from "@/app/actions/storage";

export const metadata = { title: "Storage" };

export default async function Storage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const id = ctx.ws.id;
  const [use, lim, own, files] = await Promise.all([
    storageOf(id), limitsFor(id), storageOverride(id),
    q("SELECT hash, mime, LENGTH(data) size, created_at FROM assets WHERE workspace_id=? ORDER BY LENGTH(data) DESC LIMIT 60", [id]),
  ]);
  const used = usedMb(use), max = lim.storage, unl = isUnlimited(max);
  const pct = unl || !max ? 0 : Math.round((used / max) * 100);
  const parts = Object.entries(use.parts).filter(([, b]) => b > 0).sort((a, b) => b[1] - a[1]);
  const total = use.files + use.data || 1;
  const del = deleteFile.bind(null, slug);
  return (
    <>
      <PageHeader icon={<HardDrive />} tone="slate" title="Storage" desc={unl ? "Unlimited storage on your plan" : `${fmtMb(used)} of ${fmtMb(max)} used`}
        info={<><p>Storage counts the images you upload plus everything saved in your panel: students, emails sent, app events, pages and campaigns.</p><ul><li>Uploaded files are counted exactly; saved data is a close estimate, updated every 10 minutes.</li><li>When storage is full, new uploads and new records are blocked. Nothing is ever deleted for you.</li></ul></>} />

      <div className="stagger mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat icon={<HardDrive />} tone="blue" label="Used" value={fmtMb(used)} sub={unl ? "No limit" : `${pct}% of ${fmtMb(max)}`} />
        <Stat icon={<HardDrive />} tone="green" label="Your storage" value={fmtMb(max)} sub={own != null ? "Set for you by our team" : unl ? "Lifetime / unlimited" : "From your plan"} />
        <Stat icon={<ImageIcon />} tone="pink" label="Uploaded files" value={fmtBytes(use.files)} sub={`${use.fileCount.toLocaleString("en-IN")} files`} />
        <Stat icon={<Database />} tone="purple" label="Saved data" value={fmtBytes(use.data)} sub="Students, emails, events" />
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Card title="Storage used" icon={<HardDrive />}>
          <Meter mb label="Storage" used={used} limit={max} sub={unl ? "Unlimited on your plan" : pct >= 100 ? "Full: uploads and new records are blocked." : pct >= 80 ? "Almost full." : "Plenty of room."} />
          {!unl && pct >= 80 && <Link href={`/${slug}/billing`} className="btn-primary btn-sm mt-3">Upgrade for more storage</Link>}
          <ul className="mt-4 space-y-2 text-[12.5px]">
            {parts.length === 0 ? <li className="text-mute">Nothing stored yet.</li> : parts.map(([k, b]) => (
              <li key={k}>
                <div className="flex justify-between gap-2"><span className="font-medium text-ink">{k}</span><span className="tabular-nums text-mute">{fmtBytes(b)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, Math.round((b / total) * 100))}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Uploaded files" icon={<ImageIcon />} pad={false} className="lg:col-span-2" sub="Largest first · delete files you no longer use to free space">
          {files.length === 0 ? <Empty title="No uploaded files" desc="Logos and images you upload for emails and pages show here." /> : (
            <Table head={["File", "Type", "Size", "Uploaded", ""]}>
              {files.map((f) => (
                <tr key={f.hash}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td><a href={`/a/${f.hash}`} target="_blank" rel="noreferrer" className="flex items-center gap-2"><img src={`/a/${f.hash}`} alt="" loading="lazy" className="h-9 w-9 rounded-md bg-gray-100 object-cover ring-1 ring-line" /><span className="text-[11.5px] text-mute">{String(f.hash).slice(0, 10)}…</span></a></td>
                  <td><Badge>{String(f.mime).replace("image/", "").toUpperCase()}</Badge></td>
                  <td className="tabular-nums font-semibold text-ink">{fmtBytes(Number(f.size))}</td>
                  <td className="whitespace-nowrap">{fmtDate(f.created_at, ctx.ws.timezone)}</td>
                  <td><ActionButton action={del} fields={{ hash: String(f.hash) }} className="btn btn-sm text-red-700" confirm="Delete this file? Emails or pages using it will show no image." title="Delete file"><Trash2 className="h-3.5 w-3.5" /></ActionButton></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
