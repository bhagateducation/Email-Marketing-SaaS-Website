import { Suspense } from "react";
import { CampaignList } from "./campaign-list";
import Link from "@/components/panel-link";
import { LabelIcon } from "@/components/icons";
import { EmailNav } from "@/components/email-nav";
import { HELP } from "@/components/help";
import { LayoutTemplate, Megaphone, Plus } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { layoutOverrides } from "@/lib/email-layouts";
import { q, type Row } from "@/lib/db";
import { Card, Empty, Field, PageHeader, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, Modal, MoreMenu, Submit } from "@/components/client";
import { TemplateForm } from "@/components/template-form";
import { Shot, TemplateGallery } from "@/components/template-gallery";
import { addStarterTemplates, createCampaign, loadTemplate, saveTemplate, uploadEmailImage } from "@/app/actions/email";
import { autoMailAllowed } from "@/lib/pure";
import { pj } from "@/lib/db";
import { SegmentOptions } from "@/components/segments";

export const metadata = { title: "Campaigns" };
const HINT = "Personalise with {{first_name|there}}, {{course}}, {{institute}}. Text after the | is used when the value is missing.";

export default async function Campaigns({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; page?: string; new?: string; template?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = sp.tab === "templates" ? "templates" : "campaigns";
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  const ctx = await wsPage(slug, "campaigns.manage");
  const id = ctx.ws.id, base = `/${slug}/campaigns`;
  // Campaign creation only needs template names. Avoid sending every saved email body on this page.
  const [layouts, templates, flows, courses, segs] = await Promise.all([
    tab === "templates" ? layoutOverrides() : {},
    q(`SELECT id, name, subject${tab === "templates" ? ", LOCATE('ep-design', html) > 0 designed" : ""} FROM templates WHERE workspace_id=? ORDER BY name`, [id]),
    // Only the subjects of each automation's emails are needed to see which template it uses.
    tab === "templates" ? q("SELECT id, name, status, trigger_type, JSON_EXTRACT(steps, '$[*].subject') subjects FROM workflows WHERE workspace_id=?", [id]) : [],
    tab === "campaigns" ? q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [id]) : [],
    tab === "campaigns" ? q("SELECT id, name FROM segments WHERE workspace_id=? ORDER BY name", [id]) : [],
  ]);
  const usedBy = (subject: string) => flows.filter((w) => pj<string[]>(w.subjects, []).includes(subject));
  const isOn = (w: Row) => w.status === "active" && autoMailAllowed(ctx.ws.automail, String(w.trigger_type));
  const editor = { upload: uploadEmailImage.bind(null, slug), color: ctx.brand.color, brand: { name: ctx.ws.name, logo: ctx.brand.logo || ctx.brand.icon, phone: ctx.brand.phone, website: ctx.brand.website, tagline: ctx.brand.mail?.foot?.tagline || ctx.brand.tagline }, layouts, hint: HINT };
  const cards = templates.map((t) => { const used = usedBy(String(t.subject)); return { t, used, w: used.find(isOn) ?? used[0] }; });

  return (
    <>
      <PageHeader info={HELP.campaigns} icon={tab === "templates" ? <LayoutTemplate /> : <Megaphone />} tone="violet" title={tab === "templates" ? "Email templates" : "Campaigns"} desc={tab === "templates" ? "Ready emails to start a campaign from. Change one here and use it as often as you like." : "One email to a group you choose, sent now or at a set time."}>
        {tab === "templates" && <ActionButton action={addStarterTemplates.bind(null, slug)} className="btn"><Plus className="h-3.5 w-3.5" />Add ready-made</ActionButton>}
        {tab === "templates"
          ? <Modal label={<><Plus className="h-3.5 w-3.5" />New template</>} title="New template" className="btn-primary" wide="xl"><TemplateForm action={saveTemplate.bind(null, slug)} editor={editor} /></Modal>
          : (
            <Modal label={<><Plus className="h-3.5 w-3.5" />New campaign</>} title="New campaign" className="btn-primary" autoOpen={sp.new === "1" || !!Number(sp.template)}>
              <ActionForm action={createCampaign.bind(null, slug)} className="space-y-3">
                <Field label="Campaign name" name="name" required maxLength={160} hint="Only your team sees this." />
                <label className="block">
                  <span className="label"><LabelIcon text="Send to" />Send to <Note title="Who receives it">Only leads with marketing consent who have not unsubscribed or bounced receive it. You see the exact count before sending.</Note></span>
                  <select name="audience" className="input" defaultValue="">
                    <option value="">Everyone who can be emailed</option>
                    <optgroup label="Non-paid batch for a course">
                      {courses.map((c) => <option key={`o${c.id}`} value={`course_open:${c.id}`}>{c.name}: interested, not paid</option>)}
                      {courses.map((c) => <option key={`n${c.id}`} value={`course_not:${c.id}`}>{c.name}: everyone not enrolled</option>)}
                    </optgroup>
                    <optgroup label="Paid students">
                      {courses.map((c) => <option key={`y${c.id}`} value={`course_yes:${c.id}`}>{c.name}: enrolled students</option>)}
                    </optgroup>
                    <SegmentOptions prefix="smart:" mailableOnly />
                    {segs.length > 0 && <optgroup label="Saved segments">{segs.map((g) => <option key={g.id} value={`seg:${g.id}`}>{g.name}</option>)}</optgroup>}
                  </select>
                </label>
                <Select label="Start from" name="template_id" blank="Blank email" defaultValue={sp.template ?? ""} options={templates.map((t) => [t.id, t.name] as [number, string])} />
                <Submit>Create draft</Submit>
              </ActionForm>
            </Modal>
          )}
      </PageHeader>
      <EmailNav slug={slug} section={tab === "templates" ? "templates" : "campaigns"} current="campaigns" can={ctx.can} />
      {tab === "campaigns" ? <Suspense key={page} fallback={<Card title="Campaign directory"><p role="status" className="text-sm text-mute">Loading campaigns…</p></Card>}>
        <CampaignList id={id} slug={slug} tz={ctx.ws.timezone} page={page} />
      </Suspense> : <Card pad={false}>
        {templates.length === 0 ? <Empty title="No templates yet" desc="Add the ready-made set, or make your own once and reuse it for every campaign." /> : (
          <TemplateGallery rows={cards.map(({ t, w }) => ({ id: Number(t.id), name: String(t.name), subject: String(t.subject), used: String(w?.name ?? ""), on: !!w && isOn(w), designed: !!Number(t.designed) }))}
            cards={cards.map(({ t, used, w }) => (
              <article key={t.id} className="tpl">
                <Shot src={`/${slug}/campaigns/template/${t.id}`} title={String(t.name)} />
                <div className="tpl__body"><b>{t.name}</b><p title={t.subject}>{t.subject}</p>
                  {w && <Link href={`/${slug}/automations/${w.id}`} className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-copy hover:text-ink" title={`Used in ${w.name}`}><span className={`h-2 w-2 shrink-0 rounded-full ${isOn(w) ? "bg-emerald-600" : "bg-gray-300"}`} /><span className="truncate">{w.name}</span>{used.length > 1 && <span className="shrink-0 text-mute">+{used.length - 1}</span>}</Link>}
                </div>
                <div className="tpl__foot">
                  <Link href={`/${slug}/campaigns?template=${t.id}`} className="btn-primary btn-sm">Use</Link>
                  <Modal label="Edit" title="Edit template" wide="xl" resetOnClose><TemplateForm action={saveTemplate.bind(null, slug)} load={loadTemplate.bind(null, slug, Number(t.id))} t={{ id: Number(t.id), name: String(t.name), subject: String(t.subject) }} editor={editor} /></Modal>
                  <span className="ml-auto"><MoreMenu><ActionButton action={saveTemplate.bind(null, slug)} fields={{ id: t.id, intent: "delete" }} confirm={`Delete “${t.name}”? Campaigns and automations that already use it keep their email.`} className="text-red-700">Delete template</ActionButton></MoreMenu></span>
                </div>
              </article>
            ))} />
        )}
      </Card>}
    </>
  );
}
