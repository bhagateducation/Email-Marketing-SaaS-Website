import Link from "@/components/panel-link";
import { CheckCircle2, Eye, FileText, LayoutTemplate, Users } from "@/components/ico";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { CopyButton } from "@/components/client";
import { one, q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { PAGE_TYPES, pageUrl } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";

export async function PageDirectory({ id, slug, tz, status, page }: {
  id: number; slug: string; tz: string; status: string; page: number;
}) {
  const per = 30;
  const [summary, pages] = await Promise.all([
    memo(`page-directory|${id}`, 10_000, async () => {
      const [counts, submissions] = await Promise.all([
        one("SELECT COUNT(*) total, COALESCE(SUM(status='published'),0) published, COALESCE(SUM(status='draft'),0) drafts FROM pages WHERE workspace_id=?", [id]),
        one("SELECT COUNT(*) n FROM lead_activities a JOIN pages p ON p.workspace_id=a.workspace_id AND a.detail=CONCAT('Page: ',p.title) WHERE a.workspace_id=? AND a.type='form.submitted'", [id]),
      ]);
      return { total: Number(counts?.total ?? 0), published: Number(counts?.published ?? 0), drafts: Number(counts?.drafts ?? 0), submissions: Number(submissions?.n ?? 0) };
    }, 30_000),
    q(`SELECT p.id, p.title, p.slug, p.type, p.status, p.preview_token, p.published_at, c.name course,
      (SELECT COUNT(*) FROM lead_activities a WHERE a.workspace_id=p.workspace_id AND a.type='form.submitted' AND a.detail=CONCAT('Page: ',p.title)) submissions
      FROM pages p LEFT JOIN courses c ON c.id=p.course_id AND c.workspace_id=p.workspace_id
      WHERE p.workspace_id=?${status ? " AND p.status=?" : ""} ORDER BY p.id DESC LIMIT ? OFFSET ?`, [id, ...(status ? [status] : []), per, (page - 1) * per]),
  ]);
  const total = status === "published" ? summary.published : status === "draft" ? summary.drafts : summary.total;
  const pagesCount = Math.max(1, Math.ceil(total / per));
  const link = (filter: string, p = 1) => `/${slug}/pages?${new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  return <>
    <div className="metric-grid mb-3">
      <Stat label="Total pages" value={summary.total} icon={<FileText />} />
      <Stat label="Published" value={summary.published} icon={<CheckCircle2 />} tone="green" />
      <Stat label="Drafts" value={summary.drafts} tone="orange" />
      <Stat label="Submissions" value={summary.submissions.toLocaleString("en-IN")} icon={<Users />} tone="purple" />
    </div>
    <nav className="seg-tabs" aria-label="Landing page status">
      {([["", "All pages"], ["published", "Published"], ["draft", "Drafts"]] as const).map(([key, label]) =>
        <Link key={key} href={link(key)} className="seg-tab" aria-current={status === key ? "page" : undefined}>{label}</Link>)}
    </nav>
    <Card title="Landing pages" icon={<LayoutTemplate />} sub={`${total} ${total === 1 ? "page" : "pages"}`} pad={false}>
      {pages.length === 0 ? <Empty title={status ? "No pages with this status" : "No landing pages yet"} desc="Create a course, batch, demo, scholarship or offer page to capture enquiries." /> :
        <Table head={["Page", "Type", "Status", "Submissions", "Published", ""]}>
          {pages.map((p) => <tr key={p.id}>
            <td className="max-w-[260px]"><Link href={`/${slug}/pages/${p.id}`} className="block break-words font-semibold text-ink hover:text-brand">{p.title}</Link><span className="block break-words text-[11px] text-mute">/{p.slug}{p.course ? ` · ${p.course}` : ""}</span></td>
            <td>{PAGE_TYPES[p.type]}</td><td><Badge>{p.status}</Badge></td><td>{p.submissions}</td>
            <td className="whitespace-nowrap">{p.published_at ? fmtDate(p.published_at, tz) : <span className="text-mute">Not yet</span>}</td>
            <td><div className="flex flex-wrap justify-end gap-1.5">
              <a href={p.status === "published" ? pageUrl(slug, p.slug) : `${pageUrl(slug, p.slug)}?preview=${p.preview_token}`} target="_blank" rel="noreferrer" className="btn btn-sm"><Eye className="size-3.5" />{p.status === "published" ? "View" : "Preview"}</a>
              {p.status === "published" && <CopyButton text={pageUrl(slug, p.slug)} />}
              <Link href={`/${slug}/pages/${p.id}`} className="btn btn-sm">Edit</Link>
            </div></td>
          </tr>)}
        </Table>}
      {pagesCount > 1 && <nav aria-label="Landing page results" className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs">
        <span>Page {page} of {pagesCount}</span><div className="flex gap-2">
          {page > 1 && <Link href={link(status, page - 1)} className="btn btn-sm">Previous</Link>}
          {page < pagesCount && <Link href={link(status, page + 1)} className="btn btn-sm">Next</Link>}
        </div>
      </nav>}
    </Card>
  </>;
}
