import Link from "next/link";
import { Upload as UploadIcon } from "@/components/ico";
import { ArrowLeft, Download, History } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { fmtDate } from "@/lib/pure";
import { Card, Empty, PageHeader, Table } from "@/components/ui";
import { Notice } from "@/components/client";
import { ImportWizard } from "@/components/import-wizard";
import { importLeads } from "@/app/actions/leads";

export const metadata = { title: "Import leads" };

export default async function Import({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ done?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "leads.edit");
  const done = Number((await searchParams).done) || 0;
  const [last, history, courseRows] = await Promise.all([
    done ? one("SELECT * FROM imports WHERE id=? AND workspace_id=?", [done, ctx.ws.id]) : null,
    q("SELECT i.*, u.name user FROM imports i LEFT JOIN users u ON u.id=i.user_id WHERE i.workspace_id=? ORDER BY i.id DESC LIMIT 10", [ctx.ws.id]),
    q("SELECT id, name FROM courses WHERE workspace_id=? AND active=1 ORDER BY name", [ctx.ws.id]),
  ]);
  const courses = courseRows.map((c) => [c.id, c.name] as [number, string]);
  const base = `/${slug}/leads`;
  return (
    <>
      <Link href={base} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All leads</Link>
      <PageHeader icon={<UploadIcon />} tone="blue" title="Import leads" desc="Upload a CSV, match the columns, check the preview, then import." />
      {last && (
        <div className="mb-3 space-y-1.5">
          <Notice r={{ ok: `Import finished: ${last.created_n} new, ${last.updated_n} updated, ${last.invalid_n} skipped.` }} />
          {last.invalid_n > 0 && <a className="btn" href={`${base}/import/invalid?id=${last.id}`}><Download className="h-3.5 w-3.5" />Download skipped-rows report</a>}
        </div>
      )}
      <div className="grid items-start gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]">
        <Card title="New import" sub="CSV upload, column matching and preview" icon={<UploadIcon />}><ImportWizard action={importLeads.bind(null, slug)} courses={courses} /></Card>
        <Card title="Recent imports" icon={<History />} pad={false}>
          {history.length === 0 ? <Empty title="No imports yet" /> : (
            <Table head={["File", "New", "Updated", "Skipped"]}>
              {history.map((h) => (
                <tr key={h.id}>
                  <td><span className="block max-w-[130px] break-words font-semibold text-ink" title={h.filename}>{h.filename || "CSV"}</span><span className="block max-w-[130px] break-words text-[11px] text-mute">{fmtDate(h.created_at, ctx.ws.timezone)}{h.user ? ` · ${h.user}` : ""}</span></td>
                  <td className="tabular-nums">{h.created_n}</td><td className="tabular-nums">{h.updated_n}</td>
                  <td className="tabular-nums">{h.invalid_n > 0 ? <a className="font-semibold text-brand underline" href={`${base}/import/invalid?id=${h.id}`}>{h.invalid_n}</a> : 0}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
