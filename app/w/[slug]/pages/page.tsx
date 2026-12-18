import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { LayoutTemplate as LayoutTemplateIcon } from "lucide-react";
import { Eye, Plus, CheckCircle2, FileText, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { limitsFor, usageFor, fmtLimit } from "@/lib/billing";
import { PAGE_TYPES, pageUrl } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionForm, CopyButton, Modal, Submit } from "@/components/client";
import { createPage } from "@/app/actions/content";

export const metadata = { title: "Landing pages" };

export default async function Pages({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "pages.manage");
  const id = ctx.ws.id;
  const pages = await q("SELECT p.*, c.name course, (SELECT COUNT(*) FROM lead_activities a WHERE a.workspace_id=p.workspace_id AND a.type='form.submitted' AND a.detail = CONCAT('Page: ', p.title)) submissions FROM pages p LEFT JOIN courses c ON c.id=p.course_id WHERE p.workspace_id=? ORDER BY p.id DESC", [id]);
  const opt = async (t: string) => (await q(`SELECT id, name FROM ${t} WHERE workspace_id=? ORDER BY name`, [id])).map((r) => [r.id, r.name] as [number, string]);
  const [courses, batches, offers, lim, use] = await Promise.all([opt("courses"), opt("batches"), opt("offers"), limitsFor(id), usageFor(id)]);

  return (
    <>
      <PageHeader info={HELP.pages} icon={<LayoutTemplateIcon />} tone="blue" title="Landing pages" desc={`${use.pages} of ${fmtLimit(lim.pages)} published pages used`}>
        <Modal label={<><Plus className="h-3.5 w-3.5" />New page</>} title="New landing page" className="btn-primary">
          <ActionForm action={createPage.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Select label="Page type" name="type" required options={Object.entries(PAGE_TYPES)} />
            <Select label="Course" name="course_id" blank="None" options={courses} />
            <Field label="Title" name="title" required maxLength={180} wrap="sm:col-span-2" placeholder="Foundation Course: January batch" />
            <Select label="Batch" name="batch_id" blank="None" options={batches} hint="Sets the date for reminders." />
            <Select label="Offer" name="offer_id" blank="None" options={offers} hint="Required for offer and scholarship pages." />
            <div className="sm:col-span-2"><Submit>Create draft</Submit></div>
          </ActionForm>
        </Modal>
      </PageHeader>
      <div className="metric-grid mb-3">
        <Stat label="Total pages" value={pages.length} icon={<FileText />} />
        <Stat label="Published" value={pages.filter((p) => p.status === "published").length} icon={<CheckCircle2 />} tone="green" />
        <Stat label="Drafts" value={pages.filter((p) => p.status === "draft").length} tone="orange" />
        <Stat label="Submissions" value={pages.reduce((n, p) => n + Number(p.submissions), 0).toLocaleString("en-IN")} icon={<Users />} tone="purple" />
      </div>
      <Card title="All landing pages" icon={<LayoutTemplateIcon />} sub={`${pages.length} ${pages.length === 1 ? "page" : "pages"}`} pad={false}>
        {pages.length === 0 ? <Empty title="No landing pages yet" desc="Create a course, batch, demo, scholarship or offer page and share the link to capture enquiries." /> : (
          <Table head={["Page", "Type", "Status", "Submissions", "Published", ""]}>
            {pages.map((p) => (
              <tr key={p.id}>
                <td className="max-w-[260px]"><Link href={`/${slug}/pages/${p.id}`} className="block break-words font-semibold text-ink hover:text-brand" title={p.title}>{p.title}</Link><span className="block break-words text-[11px] text-mute">/{p.slug}{p.course ? ` · ${p.course}` : ""}</span></td>
                <td>{PAGE_TYPES[p.type]}</td><td><Badge>{p.status}</Badge></td><td>{p.submissions}</td>
                <td className="whitespace-nowrap">{p.published_at ? fmtDate(p.published_at, ctx.ws.timezone) : <span className="text-mute">Not yet</span>}</td>
                <td><div className="flex justify-end gap-1.5">
                  <a href={p.status === "published" ? pageUrl(slug, p.slug) : `${pageUrl(slug, p.slug)}?preview=${p.preview_token}`} target="_blank" rel="noreferrer" className="btn btn-sm" title={p.status === "published" ? "Open the live page" : "Open a private preview of this draft"}><Eye className="h-3.5 w-3.5" />{p.status === "published" ? "View" : "Preview"}</a>
                  {p.status === "published" && <CopyButton text={pageUrl(slug, p.slug)} />}
                  <Link href={`/${slug}/pages/${p.id}`} className="btn btn-sm">Edit</Link>
                </div></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
