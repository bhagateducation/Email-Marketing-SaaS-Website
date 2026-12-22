import Link from "@/components/panel-link";
import { LayoutTemplate as LayoutTemplateIcon } from "@/components/ico";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye, Info, Share2, SlidersHorizontal } from "@/components/ico";
import { money } from "@/lib/billing";
import { wsPage } from "@/lib/auth";
import { one, pj } from "@/lib/db";
import { PAGE_TYPES, pageUrl, type PageContent } from "@/lib/domain";
import { toLocalInput } from "@/lib/pure";
import { Area, Badge, Card, Check, Field, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton } from "@/components/client";
import { savePage, setPageStatus } from "@/app/actions/content";

export const metadata = { title: "Edit page" };

export default async function EditPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "pages.manage");
  const p = await one("SELECT p.*, c.name course, c.fee, c.purchase_url, o.name offer FROM pages p LEFT JOIN courses c ON c.id=p.course_id LEFT JOIN offers o ON o.id=p.offer_id WHERE p.id=? AND p.workspace_id=?", [Number(id) || 0, ctx.ws.id]);
  if (!p) notFound();
  const d = pj<PageContent>(p.draft, {} as PageContent);
  const tz = ctx.ws.timezone, live = pageUrl(slug, p.slug);
  const dirty = p.status === "published" && p.draft !== p.published;
  return (
    <>
      <Link href={`/${slug}/pages`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All pages</Link>
      <PageHeader icon={<LayoutTemplateIcon />} tone="blue" title={p.title} desc={`${PAGE_TYPES[p.type]} page${p.course ? ` · ${p.course}` : ""}${p.offer ? ` · ${p.offer}` : ""}`}>
        <Badge>{p.status}</Badge>
        {dirty && <Badge tone="orange">unpublished changes</Badge>}
        <a href={`${live}?preview=${p.preview_token}`} target="_blank" rel="noreferrer" className="btn"><Eye className="h-3.5 w-3.5" />Preview draft</a>
        {p.status === "published" && <CopyButton text={live} label="Copy live link" />}
      </PageHeader>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(250px,28%)]">
        <Card title="Content">
          <ActionForm action={savePage.bind(null, slug)} className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <input type="hidden" name="id" value={p.id} />
            <Field label="Internal title" name="title" defaultValue={p.title} maxLength={180} wrap="sm:col-span-2" />
            <Field label="Headline" name="headline" required defaultValue={d.headline} maxLength={160} wrap="sm:col-span-2" />
            <Field label="Sub-headline" name="subheadline" defaultValue={d.subheadline} maxLength={300} wrap="sm:col-span-2" />
            <Area label="Body" name="body" defaultValue={d.body} rows={6} wrap="sm:col-span-2" hint="Basic HTML is allowed (p, h2, ul, li, a, strong). Scripts and unsafe markup are removed on save." />
            <Area label="Highlights" name="highlights" defaultValue={(d.highlights ?? []).join("\n")} rows={4} hint="One per line, up to 8." />
            <div className="space-y-3">
              <Field label="Button label" name="cta" defaultValue={d.cta} maxLength={40} />
              <Field label={`Date and time (${tz})`} name="eventAt" type="datetime-local" defaultValue={toLocalInput(d.eventAt, tz)} hint="Shown on the page and used for reminders." />
            </div>
            <Area label="Consent wording" name="consent" defaultValue={d.consent} rows={2} wrap="sm:col-span-2" hint="Shown next to an unticked checkbox. Leads who do not tick it are saved without marketing consent." />
            <div className="space-y-2 sm:col-span-2">
              <Check toggle name="askPhone" defaultChecked={d.askPhone} label="Ask for phone number" />
              <Check toggle name="checkout" defaultChecked={d.checkout} label={p.purchase_url ? "After the form, send the student to the course purchase link in your app" : "After the form, send the student to the course purchase link (add the link on the course first)"} />
            </div>
            <Field label="Search title" name="seoTitle" defaultValue={d.seoTitle} maxLength={70} />
            <Field label="Search description" name="seoDescription" defaultValue={d.seoDescription} maxLength={160} />
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button name="intent" value="save" className="btn">Save draft</button>
              <button name="intent" value="publish" className="btn-primary">{p.status === "published" ? "Publish changes" : "Publish"}</button>
            </div>
          </ActionForm>
        </Card>
        <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:sticky lg:top-3 lg:grid-cols-1 lg:self-start">
          <Card title="Page details" icon={<Info />}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
              <dt className="text-mute">Type</dt><dd className="text-ink">{PAGE_TYPES[p.type]}</dd>
              <dt className="text-mute">Course</dt><dd className="min-w-0 break-words text-ink" title={p.course ?? ""}>{p.course ?? "None"}{p.course && ` · ${money(p.fee)}`}</dd>
              {p.course && <><dt className="text-mute">Purchase link</dt><dd className="min-w-0 break-words">{p.purchase_url ? <a href={p.purchase_url} target="_blank" rel="noreferrer" className="text-brand" title={p.purchase_url}>{p.purchase_url}</a> : <span className="text-amber-700">Not added</span>}</dd></>}
              <dt className="text-mute">Offer</dt><dd className="min-w-0 break-words text-ink" title={p.offer ?? ""}>{p.offer ?? "None"}</dd>
            </dl>
          </Card>
          <Card title="Sharing" icon={<Share2 />}>
            <p className="text-[12.5px]">{p.status === "published" ? "This page is live. Add UTM parameters to the link to track where leads come from." : "Publish to get a public link. The preview link works for drafts and is private to people you share it with."}</p>
            {p.status === "published" && <><p className="mt-2 break-all rounded-lg bg-gray-50 p-2 text-[11.5px] text-ink">{live}?utm_source=instagram&amp;utm_campaign=jan</p><div className="mt-2"><CopyButton text={`${live}?utm_source=instagram&utm_campaign=jan`} label="Copy this link" /></div></>}
          </Card>
          <Card title="Page actions" icon={<SlidersHorizontal />}>
            <div className="flex flex-wrap gap-2">
              {p.status === "published" && <ActionButton action={setPageStatus.bind(null, slug)} fields={{ id: p.id, to: "draft" }} confirm="Unpublish this page? The public link will stop working.">Unpublish</ActionButton>}
              <ActionButton action={setPageStatus.bind(null, slug)} fields={{ id: p.id, to: "delete" }} confirm="Delete this page permanently?" className="btn-danger btn-sm">Delete page</ActionButton>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
