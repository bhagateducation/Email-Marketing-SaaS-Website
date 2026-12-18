import Link from "@/components/panel-link";
import { LabelIcon } from "@/components/icons";
import { EmailNav } from "@/components/email-nav";
import { HELP } from "@/components/help";
import { LayoutTemplate, Mail as MailIcon, Megaphone, Plus, Sparkles } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { layoutOverrides } from "@/lib/email-layouts";
import { q, type Row } from "@/lib/db";
import { SMART_SEGMENTS } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, LinkSpinner, Modal, Submit, SwitchToggle } from "@/components/client";
import { addStarterTemplates, applyNewDesigns, createCampaign, saveTemplate, toggleWorkflow, uploadEmailImage } from "@/app/actions/email";
import { autoMailAllowed } from "@/lib/pure";
import { isDesigned } from "@/lib/pastel";
import { pj } from "@/lib/db";
import { EmailEditor } from "@/components/email-editor";
import { SegmentOptions } from "@/components/segments";

export const metadata = { title: "Campaigns" };
const HINT = "Personalise with {{first_name|there}}, {{course}}, {{institute}}. Text after the | is used when the value is missing.";

export default async function Campaigns({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const tab = (await searchParams).tab === "templates" ? "templates" : "campaigns";
  const ctx = await wsPage(slug, "campaigns.manage");
  const id = ctx.ws.id, base = `/${slug}/campaigns`;
  // Campaign creation only needs template names. Avoid sending every saved email body on this page.
  const [layouts, templates, flows, courses, segs, campaigns] = await Promise.all([
    layoutOverrides(),
    q(`SELECT ${tab === "templates" ? "*" : "id,name"} FROM templates WHERE workspace_id=? ORDER BY name`, [id]),
    tab === "templates" ? q("SELECT id, name, status, trigger_type, steps FROM workflows WHERE workspace_id=?", [id]) : [],
    q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [id]),
    q("SELECT id, name FROM segments WHERE workspace_id=? ORDER BY name", [id]),
    tab === "campaigns" ? q(
    `SELECT c.*, s.name segment,
       (SELECT COUNT(*) FROM messages m WHERE m.campaign_id=c.id AND m.status='sent') sent,
       (SELECT COUNT(*) FROM messages m WHERE m.campaign_id=c.id AND m.clicked_at IS NOT NULL) clicks,
       (SELECT COUNT(*) FROM messages m WHERE m.campaign_id=c.id AND m.status IN ('bounced','failed')) bad
     FROM campaigns c LEFT JOIN segments s ON s.id=c.segment_id WHERE c.workspace_id=? ORDER BY c.id DESC`, [id]) : [],
  ]);
  const usedBy = (subject: string) => flows.filter((w) => pj<{ type: string; subject?: string }[]>(w.steps, []).some((st) => st.type === "email" && st.subject === subject));
  const isOn = (w: Row) => w.status === "active" && autoMailAllowed(ctx.ws.automail, String(w.trigger_type));

  const TemplateForm = ({ t }: { t?: Row }) => (
    <ActionForm action={saveTemplate.bind(null, slug)} reset={!t} className="space-y-3">
      {t && <input type="hidden" name="id" value={t.id} />}
      <Field label="Template name" name="name" required defaultValue={t?.name} maxLength={120} />
      <Field label="Subject" name="subject" required defaultValue={t?.subject} maxLength={190} />
      <EmailEditor name="html" defaultValue={t?.html ?? "<p>Hi {{first_name|there}},</p>\n<p></p>"} upload={uploadEmailImage.bind(null, slug)} color={ctx.brand.color} brand={{ name: ctx.ws.name, logo: ctx.brand.logo || ctx.brand.icon, phone: ctx.brand.phone, website: ctx.brand.website, tagline: ctx.brand.mail?.foot?.tagline || ctx.brand.tagline }} layouts={layouts} label="Email content" hint={HINT} />
      <div className="flex gap-2"><Submit>{t ? "Save template" : "Create template"}</Submit>{t && <button name="intent" value="delete" className="btn-danger">Delete</button>}</div>
    </ActionForm>
  );

  return (
    <>
      <PageHeader info={HELP.campaigns} icon={<MailIcon />} tone="pink" title="Email campaigns" desc="Manual broadcasts: pick a course’s non-paid batch, paid students, an app audience or any saved segment.">
        {tab === "templates" && <ActionButton action={addStarterTemplates.bind(null, slug)} className="btn"><Sparkles className="h-3.5 w-3.5" />Add ready-made templates</ActionButton>}
        {tab === "templates" && <ActionButton action={applyNewDesigns.bind(null, slug)} className="btn" confirm="सभी templates और automation emails को नए Soft Pastel design में बदलें? Text, subject और links वही रहेंगे; पुराना look बदल जाएगा। जिन emails में आपकी upload की हुई pictures हैं, वो नहीं बदलेंगे।"><LayoutTemplate className="h-3.5 w-3.5" />Apply new designs</ActionButton>}
        {tab === "templates"
          ? <Modal label={<><Plus className="h-3.5 w-3.5" />New template</>} title="New template" className="btn-primary" wide="xl"><TemplateForm /></Modal>
          : (
            <Modal label={<><Plus className="h-3.5 w-3.5" />New campaign</>} title="New campaign" className="btn-primary">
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
                <Select label="Start from" name="template_id" blank="Blank email" options={templates.map((t) => [t.id, t.name] as [number, string])} />
                <Submit>Create draft</Submit>
              </ActionForm>
            </Modal>
          )}
      </PageHeader>
      <EmailNav slug={slug} section="campaigns" current={tab === "templates" ? "templates" : "campaigns"} can={ctx.can} />
      {tab === "campaigns" && <div className="metric-grid mb-3">
        <Stat label="Campaigns" value={campaigns.length} />
        <Stat label="Drafts" value={campaigns.filter((c) => c.status === "draft").length} tone="orange" />
        <Stat label="Sent campaigns" value={campaigns.filter((c) => c.status === "sent").length} tone="green" />
        <Stat label="Email clicks" value={campaigns.reduce((n, c) => n + Number(c.clicks), 0).toLocaleString("en-IN")} tone="purple" />
      </div>}
      <Card pad={false}>
        {tab === "templates" ? (
          templates.length === 0 ? <Empty title="No templates yet" desc="Save a branded layout once and reuse it for every campaign." /> : (
            <Table head={["Template", "Subject", "Design", "Automation", ""]}>
              {templates.map((t) => {
                const used = usedBy(String(t.subject)), on = used.filter(isOn), w = on[0] ?? used[0];
                return (
                  <tr key={t.id}>
                    <td className="max-w-[220px] break-words font-semibold text-ink" title={t.name}>{t.name}</td>
                    <td className="max-w-[300px] break-words" title={t.subject}>{t.subject}</td>
                    <td>{isDesigned(String(t.html ?? "")) ? <Badge tone="green">Soft Pastel</Badge> : <Badge tone="gray">Old design</Badge>}</td>
                    <td>{w ? (
                      <div className="flex items-center gap-2">
                        {ctx.can("automations.manage") && <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: w.id }} on={isOn(w)} label={`${w.name}: ${isOn(w) ? "on" : "off"}`} />}
                        <Link href={`/${slug}/automations/${w.id}`} className="max-w-[180px] break-words text-[12px] font-semibold text-ink hover:text-brand" title={w.name}>{w.name}</Link>
                        {isOn(w) ? <Badge tone="green">Active</Badge> : <Badge tone="gray">{w.status === "draft" ? "Draft" : "Off"}</Badge>}
                        {used.length > 1 && <span className="text-[11px] text-mute">+{used.length - 1}</span>}
                      </div>
                    ) : <span className="text-[12px] text-mute">—</span>}</td>
                    <td className="text-right"><span className="inline-flex items-center gap-1.5">
                      <Modal label="Edit" title="Edit template" wide="xl"><TemplateForm t={t} /></Modal>
                      <ActionButton action={saveTemplate.bind(null, slug)} fields={{ id: t.id, intent: "delete" }} confirm={`Template “${t.name}” delete करें? Campaigns और automations पर असर नहीं पड़ेगा।`} className="btn btn-sm text-red-700">Delete</ActionButton>
                    </span></td>
                  </tr>
                );
              })}
            </Table>
          )
        ) : campaigns.length === 0 ? <Empty title="No campaigns yet" desc="Create a campaign, preview it, send yourself a test, then send or schedule." /> : (
          <Table head={["Campaign", "Audience", "Status", "Sent", "Clicks", "Bounced / failed", "When"]}>
            {campaigns.map((c) => (
              <tr key={c.id}>
                <td className="max-w-[260px]"><Link href={`${base}/${c.id}`} className="block break-words font-semibold text-ink hover:text-brand" title={c.name}>{c.name}</Link><span className="block break-words text-[11px] text-mute">{c.subject || "No subject yet"}</span></td>
                <td className="max-w-[150px] break-words" title={c.segment ?? undefined}>{c.segment ?? "All mailable leads"}</td><td><Badge>{c.status}</Badge></td>
                <td className="tabular-nums">{Number(c.sent).toLocaleString("en-IN")}</td><td className="tabular-nums">{Number(c.clicks).toLocaleString("en-IN")}{Number(c.sent) > 0 && <span className="text-mute"> ({((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((Number(c.clicks) / Number(c.sent)) * 100)}%)</span>}</td><td className={`tabular-nums ${Number(c.bad) ? "font-semibold text-red-700" : ""}`}>{Number(c.bad).toLocaleString("en-IN")}</td>
                <td className="whitespace-nowrap">{fmtDate(c.sent_at ?? c.scheduled_at ?? c.created_at, ctx.ws.timezone, true)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
