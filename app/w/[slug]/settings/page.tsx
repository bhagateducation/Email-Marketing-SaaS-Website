import { wsPage } from "@/lib/auth";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Settings as SettingsIcon } from "lucide-react";
import { smtpConfigured } from "@/lib/mail";
import { TIMEZONES } from "@/lib/perm";
import { Area, Badge, Card, Check, Field, ImagePick, PageHeader, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { customDomain, saveSender, saveSettings, verifyDomain } from "@/app/actions/account";
import { domainLive, mainHost, targetIps } from "@/lib/host";
import { saveEmailDesign, saveEmailFooter, uploadEmailImage } from "@/app/actions/email";
import { FooterEditor } from "@/components/footer-editor";
import { EmailToolbar } from "@/components/email-toolbar";
import { previewHtml } from "@/lib/mail";
import { Globe, Link2, Palette } from "lucide-react";

export const metadata = { title: "Settings" };

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand, sender } = ctx;
  const domain = String(sender.from_email ?? "").split("@")[1];
  const ownSmtp = !!sender.smtp_host;
  const own = String(ws.custom_domain ?? ""), verified = !!ws.domain_verified_at;
  const [live, ips] = await Promise.all([own && verified ? domainLive(own) : false, targetIps()]);
  const apex = own && own.split(".").length === 2;
  return (
    <>
      <PageHeader info={HELP.settings} icon={<SettingsIcon />} tone="gray" title="Settings" desc="Branding, timezone and how your emails are sent." />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Institute and branding">
          <ActionForm action={saveSettings.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Institute name" name="name" required defaultValue={ws.name} maxLength={120} wrap="sm:col-span-2" />
            <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} hint="Used for schedules, reminders and dates." />
            <label className="block"><span className="label"><LabelIcon text="Brand colour" />Brand colour</span><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line bg-white p-0.5" /></label>
            <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} maxLength={120} wrap="sm:col-span-2" hint="Shown under your name on landing pages." />
            <ImagePick label="Logo" name="logo" value={brand.logo} hint="Square PNG, JPG or WebP, up to 500 KB. Shown in the sidebar and on landing pages." />
            <ImagePick label="Browser tab icon" name="icon" value={brand.icon} hint="Small square image (64 × 64 works well). Shown in the browser tab." />
            <div className="sm:col-span-2 mt-1 border-t border-line pt-3 text-[12.5px] font-semibold text-ink"><LabelIcon text="Institute" />Institute details</div>
            <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} />
            <Field label="Support email" name="email" type="email" defaultValue={brand.email ?? ""} />
            <Field label="Website" name="website" type="url" defaultValue={brand.website ?? ""} placeholder="https://" wrap="sm:col-span-2" />
            <Area label="Address" name="address" defaultValue={brand.address ?? ""} rows={2} maxLength={300} wrap="sm:col-span-2" hint="Added to the footer of marketing emails, which helps them reach the inbox." />
            <Area label="About the institute" name="about" defaultValue={brand.about ?? ""} rows={3} maxLength={600} wrap="sm:col-span-2" />
            <div className="sm:col-span-2"><Submit>Save</Submit></div>
          </ActionForm>
        </Card>
        <div className="space-y-3">
          <Card title="Email sender" actions={sender.verified ? <Badge tone="green">domain verified</Badge> : <Badge tone="orange">not verified</Badge>}>
            <ActionForm action={saveSender.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
              <Field label="From name" name="from_name" defaultValue={sender.from_name ?? ws.name} maxLength={80} />
              <Field label="Reply-to email" name="reply_to" type="email" defaultValue={sender.reply_to ?? ""} hint="Where student replies go." />
              <Field label="From email" name="from_email" type="email" defaultValue={sender.from_email ?? ""} wrap="sm:col-span-2" hint="Your own domain address, for example admissions@yourinstitute.in. Needs your own mailbox below: emails are sent only through your own email account." />
              <details className="sm:col-span-2" open={ownSmtp}>
                <summary className="cursor-pointer text-[12.5px] font-semibold text-ink">Send through your own mailbox (SMTP)</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <Field label="SMTP host" name="smtp_host" defaultValue={sender.smtp_host ?? ""} placeholder="smtp.hostinger.com" />
                  <Field label="Port" name="smtp_port" type="number" defaultValue={sender.smtp_port ?? 465} />
                  <Field label="Mailbox username" name="smtp_user" defaultValue={sender.smtp_user ?? ""} autoComplete="off" />
                  <Field label="Mailbox password" name="smtp_pass" type="password" autoComplete="new-password" placeholder={sender.smtp_pass ? "Saved. Leave empty to keep" : ""} hint="Stored encrypted. Never shown again." />
                  {ownSmtp && <div className="sm:col-span-2"><Check toggle name="clear_smtp" label="Remove my mailbox and use the platform sender" /></div>}
                </div>
              </details>
              <div className="sm:col-span-2"><Submit>Save sender</Submit></div>
            </ActionForm>
            <p className="hint mt-2">{ownSmtp ? "Emails go out through your mailbox." : smtpConfigured() ? "Emails go out through the platform mailbox with your From name and Reply-to." : "No mail server is connected yet, so sends are simulated and stored in reports only."}</p>
          </Card>
          <Card title="Sending domain check">
            {!domain ? <p className="text-[12.5px]">Save a From email on your own domain to check its DNS records.</p> : (
              <>
                <p className="text-[12.5px]">Receivers trust your email when <b className="text-ink">{domain}</b> publishes these DNS records:</p>
                <div className="mt-2 space-y-1.5 text-[12px]">
                  <div className="rounded-lg bg-gray-50 p-2"><div className="flex items-center justify-between"><b className="text-ink">TXT @ (SPF)</b>{sender.checks && <Badge tone={sender.checks.spf ? "green" : "red"}>{sender.checks.spf ? "found" : "missing"}</Badge>}</div><code className="break-all">v=spf1 include:_spf.mail.hostinger.com ~all</code></div>
                  <div className="rounded-lg bg-gray-50 p-2"><div className="flex items-center justify-between"><b className="text-ink">TXT _dmarc (DMARC)</b>{sender.checks && <Badge tone={sender.checks.dmarc ? "green" : "red"}>{sender.checks.dmarc ? "found" : "missing"}</Badge>}</div><code className="break-all">v=DMARC1; p=none</code></div>
                </div>
                <div className="mt-2.5 flex items-center gap-2"><ActionButton action={verifyDomain.bind(null, slug)} className="btn">Check DNS now</ActionButton><Note title="DNS check">DKIM is switched on in your mail provider&apos;s panel. The SPF value above is for Hostinger mail; use your provider&apos;s value if different.</Note></div>
              </>
            )}
          </Card>
        </div>
        <div id="domain" className="-mt-3 scroll-mt-20 lg:col-span-2" />
        <Card title="Your own domain" icon={<Globe />} className="lg:col-span-2"
          actions={own ? <Badge tone={live ? "green" : verified ? "blue" : "orange"}>{live ? "live" : verified ? "DNS ok · SSL pending" : "waiting for DNS"}</Badge> : undefined}
          info={<><p>Open this panel on your institute&apos;s own address, for example <b>panel.yourinstitute.com</b>, instead of {mainHost()}.</p><ul><li>Save the domain, then add the DNS record shown at your domain provider (GoDaddy, Hostinger, Cloudflare…).</li><li>Press <b>Check now</b>. When DNS is right, the secure connection (SSL) is set up for you, usually within an hour.</li><li>Logins, emails and links keep working on the main address too.</li><li>On Cloudflare, set the record to <b>DNS only</b> (grey cloud).</li></ul></>}>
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
        <Card title="Email design" icon={<Palette />} className="lg:col-span-2" info={<><p>The look of every email you send: campaigns, automatic emails and tests.</p><ul><li><b>Header</b>: your logo, a colour band with your name, or just your name.</li><li><b>Signature</b>: added under every email. Put <code>{"{{no_signature}}"}</code> in an email to leave it out once.</li><li><b>Footer</b>: social links, address or a note, above the unsubscribe link.</li></ul><p>Use the toolbar to add images, buttons and coloured boxes.</p></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailDesign.bind(null, slug)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Select label="Header" name="header" defaultValue={brand.mail?.header ?? "name"} options={[["logo", "Logo"], ["band", "Colour band"], ["name", "Institute name"], ["none", "No header"]]} />
                <label className="block"><span className="label"><LabelIcon text="Accent colour" />Accent colour</span><input type="color" name="accent" defaultValue={brand.mail?.accent ?? brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
                <label className="block"><span className="label"><LabelIcon text="Background colour" />Background</span><input type="color" name="bg" defaultValue={brand.mail?.bg ?? "#f5f6fb"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
              </div>
              <div data-email-editor><span className="label"><LabelIcon text="Email signature" />Signature</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="signature" rows={4} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.signature ?? `<p style="margin:0">Warm regards,<br><b>Team ${ws.name}</b><br>📞 ${brand.phone ?? "Your phone"}</p>`} /></div>
              <div data-email-editor><span className="label"><LabelIcon text="Footer note" />Footer</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="footer" rows={3} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.footer ?? ""} placeholder='<p>Follow us: <a href="https://instagram.com/...">Instagram</a> · <a href="https://youtube.com/...">YouTube</a></p>' /></div>
              <Submit>Save email design</Submit>
            </ActionForm>
            <div>
              <span className="label"><LabelIcon text="Preview (saved design)" />Preview (saved design)</span>
              <div className="overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<h2 style="color:${brand.mail?.accent ?? brand.color ?? "#4f46e5"};font-size:22px;margin:0 0 8px">A new batch starts Monday</h2><p>Hi there,</p><p>This is how your emails look to students, with your header, signature and footer.</p>`, ws) }} />
            </div>
          </div>
        </Card>
        <Card title="Email footer" icon={<Link2 />} className="lg:col-span-2" info={<><p>The footer is added to <b>every</b> email your students get, and cannot be switched off.</p><ul><li><b>Links</b> such as Privacy Policy, Refund Policy and Terms show under the contact line.</li><li><b>Social icons</b> show under the email, as colour icons.</li><li>Phone, email and website are your business details, shared with your profile.</li></ul></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailFooter.bind(null, slug)} className="space-y-3">
              <Field label="Tagline" name="tagline" defaultValue={brand.mail?.foot?.tagline ?? brand.tagline ?? ""} maxLength={120} placeholder="For example India's Premier Defence Coaching" />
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
              <div className="overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<p>Hi there,</p><p>This is how the bottom of every email looks.</p>`, ws) }} />
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
