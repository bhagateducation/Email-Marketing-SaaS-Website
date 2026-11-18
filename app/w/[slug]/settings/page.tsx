import { wsPage } from "@/lib/auth";
import { HELP } from "@/components/help";
import { Settings as SettingsIcon } from "lucide-react";
import { smtpConfigured } from "@/lib/mail";
import { TIMEZONES } from "@/lib/perm";
import { Area, Badge, Card, Check, Field, ImagePick, PageHeader, Select } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { saveSender, saveSettings, verifyDomain } from "@/app/actions/account";

export const metadata = { title: "Settings" };

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand, sender } = ctx;
  const domain = String(sender.from_email ?? "").split("@")[1];
  const ownSmtp = !!sender.smtp_host;
  return (
    <>
      <PageHeader info={HELP.settings} icon={<SettingsIcon />} tone="gray" title="Settings" desc="Branding, timezone and how your emails are sent." />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Institute and branding">
          <ActionForm action={saveSettings.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Institute name" name="name" required defaultValue={ws.name} maxLength={120} wrap="sm:col-span-2" />
            <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} hint="Used for schedules, reminders and dates." />
            <label className="block"><span className="label">Brand colour</span><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line bg-white p-0.5" /></label>
            <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} maxLength={120} wrap="sm:col-span-2" hint="Shown under your name on landing pages." />
            <ImagePick label="Logo" name="logo" value={brand.logo} hint="Square PNG, JPG or WebP, up to 500 KB. Shown in the sidebar and on landing pages." />
            <ImagePick label="Browser tab icon" name="icon" value={brand.icon} hint="Small square image (64 × 64 works well). Shown in the browser tab." />
            <div className="sm:col-span-2 mt-1 border-t border-line pt-3 text-[12.5px] font-semibold text-ink">Institute details</div>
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
              <Field label="From email" name="from_email" type="email" defaultValue={sender.from_email ?? ""} wrap="sm:col-span-2" hint="Your own domain address, for example admissions@yourinstitute.in. Needs your own mailbox below." />
              <details className="sm:col-span-2" open={ownSmtp}>
                <summary className="cursor-pointer text-[12.5px] font-semibold text-ink">Send through your own mailbox (SMTP)</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <Field label="SMTP host" name="smtp_host" defaultValue={sender.smtp_host ?? ""} placeholder="smtp.hostinger.com" />
                  <Field label="Port" name="smtp_port" type="number" defaultValue={sender.smtp_port ?? 465} />
                  <Field label="Mailbox username" name="smtp_user" defaultValue={sender.smtp_user ?? ""} autoComplete="off" />
                  <Field label="Mailbox password" name="smtp_pass" type="password" autoComplete="new-password" placeholder={sender.smtp_pass ? "Saved. Leave empty to keep" : ""} hint="Stored encrypted. Never shown again." />
                  {ownSmtp && <div className="sm:col-span-2"><Check name="clear_smtp" label="Remove my mailbox and use the platform sender" /></div>}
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
                <div className="mt-2.5"><ActionButton action={verifyDomain.bind(null, slug)} className="btn">Check DNS now</ActionButton></div>
                <p className="hint">DKIM is switched on in your mail provider&apos;s panel. The SPF value above is for Hostinger mail; use your provider&apos;s value if different.</p>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
