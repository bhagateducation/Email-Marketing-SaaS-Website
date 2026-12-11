import Link from "next/link";
import { wsPage } from "@/lib/auth";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Settings as SettingsIcon } from "lucide-react";
import { TIMEZONES } from "@/lib/perm";
import { Area, Badge, Card, Check, Field, ImagePick, PageHeader, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { customDomain, saveSettings } from "@/app/actions/account";
import { domainLive, mainHost, targetIps } from "@/lib/host";
import { saveEmailDesign, saveEmailFooter, uploadEmailImage } from "@/app/actions/email";
import { FooterEditor } from "@/components/footer-editor";
import { EmailToolbar } from "@/components/email-toolbar";
import { previewHtml } from "@/lib/mail";
import { Globe, Link2, Palette, Rocket } from "lucide-react";

export const metadata = { title: "Settings" };

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand } = ctx;
  const own = String(ws.custom_domain ?? ""), verified = !!ws.domain_verified_at;
  const [live, ips] = await Promise.all([own && verified ? domainLive(own) : false, targetIps()]);
  const apex = own && own.split(".").length === 2;
  return (
    <>
      <PageHeader info={HELP.settings} icon={<SettingsIcon />} tone="gray" title="Settings" desc="Branding, timezone, your own domain and how your emails look. Connections are under Integrations.">
        <Link href={`/${slug}/onboarding`} className="btn"><Rocket className="h-3.5 w-3.5" />Setup guide</Link>
      </PageHeader>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Business and branding" className="lg:col-span-2">
          <ActionForm action={saveSettings.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Business name" name="name" required defaultValue={ws.name} maxLength={120} wrap="sm:col-span-2" />
            <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} hint="Used for schedules, reminders and dates." />
            <label className="block"><span className="label"><LabelIcon text="Brand colour" />Brand colour</span><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line bg-white p-0.5" /></label>
            <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} maxLength={120} wrap="sm:col-span-2" hint="Shown under your name on landing pages." />
            <ImagePick label="Logo" name="logo" value={brand.logo} hint="Square PNG, JPG or WebP, up to 500 KB. Shown in the sidebar and on landing pages." />
            <ImagePick label="Browser tab icon" name="icon" value={brand.icon} hint="Small square image (64 × 64 works well). Shown in the browser tab." />
            <div className="sm:col-span-2 mt-1 border-t border-line pt-3 text-[12.5px] font-semibold text-ink"><LabelIcon text="Institute" />Business details</div>
            <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} />
            <Field label="Support email" name="email" type="email" defaultValue={brand.email ?? ""} />
            <Field label="Website" name="website" type="url" defaultValue={brand.website ?? ""} placeholder="https://" wrap="sm:col-span-2" />
            <Area label="Address" name="address" defaultValue={brand.address ?? ""} rows={2} maxLength={300} wrap="sm:col-span-2" hint="Added to the footer of marketing emails, which helps them reach the inbox." />
            <Area label="About your business" name="about" defaultValue={brand.about ?? ""} rows={3} maxLength={600} wrap="sm:col-span-2" />
            <div className="sm:col-span-2"><Submit>Save</Submit></div>
          </ActionForm>
        </Card>
        <div id="domain" className="-mt-3 scroll-mt-20 lg:col-span-2" />
        <Card title="Your own domain" icon={<Globe />} className="lg:col-span-2"
          actions={own ? <Badge tone={live ? "green" : verified ? "blue" : "orange"}>{live ? "live" : verified ? "DNS ok · SSL pending" : "waiting for DNS"}</Badge> : undefined}
          info={<><p>Open this panel on your business&apos;s own address, for example <b>panel.yourinstitute.com</b>, instead of {mainHost()}.</p><ul><li>Save the domain, then add the DNS record shown at your domain provider (GoDaddy, Hostinger, Cloudflare…).</li><li>Press <b>Check now</b>. When DNS is right, the secure connection (SSL) is set up for you, usually within an hour.</li><li>Logins, emails and links keep working on the main address too.</li><li>On Cloudflare, set the record to <b>DNS only</b> (grey cloud).</li></ul></>}>
          <ActionForm action={customDomain.bind(null, slug)} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="intent" value="save" />
            <Field label="Domain" name="domain" defaultValue={own} placeholder="panel.yourinstitute.com" autoComplete="off" spellCheck={false} required wrap="min-w-0 flex-1 sm:min-w-[240px]" />
            <Submit>Save domain</Submit>
          </ActionForm>
          {own && (
            <>
              <div className="mt-3 overflow-x-auto rounded-lg bg-gray-50 p-2.5 text-[12px]">
                <div className="mb-1 font-semibold text-ink">Add this DNS record for {own}</div>
                <div className="grid grid-cols-[auto_70px_1fr] gap-x-3 gap-y-1">
                  <span className="text-mute">Subdomain{!apex && " (yours)"}</span><code>CNAME</code><code className="break-all">{apex ? "panel" : own.split(".")[0]} → {mainHost()}</code>
                  <span className="text-mute">Root domain{apex && " (yours)"}</span><code>A</code><code className="break-all">@ → {ips.join(", ") || "the server IP"}</code>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <ActionButton action={customDomain.bind(null, slug)} fields={{ intent: "check" }} className="btn">Check now</ActionButton>
                {live && <a href={`https://${own}/${slug}`} target="_blank" rel="noopener" className="btn">Open https://{own}</a>}
                <ActionButton action={customDomain.bind(null, slug)} fields={{ intent: "remove" }} confirm={`Stop using ${own}?`} className="btn-danger">Remove</ActionButton>
              </div>
            </>
          )}
        </Card>
        <div id="email-design" className="-mt-3 scroll-mt-20 lg:col-span-2" />
        <Card title="Email design" icon={<Palette />} className="lg:col-span-2" info={<><p>The look of every email you send: campaigns, automatic emails and tests.</p><ul><li><b>Header</b>: your logo, a colour band with your name, or just your name.</li><li><b>Signature</b>: added under every email. Put <code>{"{{no_signature}}"}</code> in an email to leave it out once.</li><li><b>Footer</b>: social links, address or a note, above the unsubscribe link.</li></ul><p>Use the toolbar to add images, buttons and coloured boxes.</p></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailDesign.bind(null, slug)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Select label="Header" name="header" defaultValue={brand.mail?.header ?? "name"} options={[["name", "Icon and name"], ["logo", "Icon, name and large logo"], ["band", "Colour band"], ["none", "Icon only"]]} />
                <label className="block"><span className="label"><LabelIcon text="Accent colour" />Accent colour</span><input type="color" name="accent" defaultValue={brand.mail?.accent ?? brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
                <label className="block"><span className="label"><LabelIcon text="Background colour" />Background</span><input type="color" name="bg" defaultValue={brand.mail?.bg ?? "#f5f6fb"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
              </div>
              <div data-email-editor><span className="label" id="sig-label"><LabelIcon text="Email signature" />Signature</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="signature" aria-labelledby="sig-label" rows={4} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.signature ?? `<p style="margin:0">Warm regards,<br><b>Team ${ws.name}</b><br>📞 ${brand.phone ?? "Your phone"}</p>`} /></div>
              <div data-email-editor><span className="label" id="footer-label"><LabelIcon text="Footer note" />Footer</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="footer" aria-labelledby="footer-label" rows={3} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.footer ?? ""} placeholder='<p>Follow us: <a href="https://instagram.com/...">Instagram</a> · <a href="https://youtube.com/...">YouTube</a></p>' /></div>
              <Submit>Save email design</Submit>
            </ActionForm>
            <div>
              <span className="label"><LabelIcon text="Preview (saved design)" />Preview (saved design)</span>
              <div className="email-canvas overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<h2 style="color:${brand.mail?.accent ?? brand.color ?? "#4f46e5"};font-size:22px;margin:0 0 8px">A new batch starts Monday</h2><p>Hi there,</p><p>This is how your emails look to students, with your header, signature and footer.</p>`, ws) }} />
            </div>
          </div>
        </Card>
        <Card title="Email footer" icon={<Link2 />} className="lg:col-span-2" info={<><p>The footer is added to <b>every</b> email your students get, and cannot be switched off.</p><ul><li><b>Links</b> such as Privacy Policy, Refund Policy and Terms show under the contact line.</li><li><b>Social icons</b> show under the email, as colour icons.</li><li>Phone, email and website are your business details, shared with your profile.</li></ul></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailFooter.bind(null, slug)} className="space-y-3">
              <Field label="Tagline" name="tagline" defaultValue={brand.mail?.foot?.tagline ?? brand.tagline ?? ""} maxLength={120} placeholder="A short line about your business" />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} />
                <Field label="Contact email" name="email" type="email" defaultValue={brand.email ?? ""} />
                <Field label="Website" name="website" defaultValue={brand.website ?? ""} placeholder="www.example.in" />
              </div>
              <Check toggle name="contact" value="1" defaultChecked={brand.mail?.foot?.contact !== false} label="Show phone, email and website in the footer" />
              <FooterEditor foot={brand.mail?.foot ?? {}} />
              <Area label="Extra text" name="note" defaultValue={brand.mail?.foot?.note ?? ""} rows={2} maxLength={500} hint="Optional lines under the links, for example a notice or office timing." />
              <Field label="Copyright line" name="copy" defaultValue={brand.mail?.foot?.copy ?? ""} maxLength={160} placeholder="© {year} {name}. All rights reserved." hint="{year} and {name} fill in by themselves." />
              <Submit>Save email footer</Submit>
            </ActionForm>
            <div>
              <span className="label"><LabelIcon text="Preview (saved footer)" />Preview (saved footer)</span>
              <div className="email-canvas overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<p>Hi there,</p><p>This is how the bottom of every email looks.</p>`, ws) }} />
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
