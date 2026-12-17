import Link from "@/components/panel-link";
import { IntegrationGuide } from "@/components/integration-guide";
import { Inbox, Mail, PlugZap, Unplug } from "lucide-react";
import { bounceCfg, imapHostFor } from "@/lib/bounce";
import { fmtDate } from "@/lib/pure";
import { wsPage } from "@/lib/auth";
import { platformMailAllowed, smtpConfigured } from "@/lib/mail";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, Card, Check, Field, PageHeader, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { ConnectionBar, IntegrationsNav } from "@/components/integrations-nav";
import { checkMailConnection, disconnectMailbox, saveBounce, saveSender, verifyDomain } from "@/app/actions/account";

export const metadata = { title: "Email sending" };

export default async function EmailIntegration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, sender } = ctx;
  const domain = String(sender.from_email ?? "").split("@")[1];
  const ownSmtp = !!sender.smtp_host, platformOk = platformMailAllowed(ws.slug, ws.sender);
  const status = await integrationStatus(ws), me = status.find((x) => x.key === "email")!;
  const bounce = bounceCfg(ws), bounceSave = saveBounce.bind(null, slug);
  return (
    <>
      <PageHeader icon={<Mail />} tone="rose" title="Email sending" desc="Manage your sender address, mailbox and delivery checks.">
        <IntegrationGuide k="email" label="Email sending" href={`/${slug}/integrations/email`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="email" status={status} />
      <ConnectionBar item={me}><ActionButton action={checkMailConnection.bind(null, slug)} className="btn btn-sm ml-auto"><PlugZap className="h-3.5 w-3.5" />Test mailbox</ActionButton>{ownSmtp && <ActionButton action={disconnectMailbox.bind(null, slug)} className="btn btn-sm btn-danger" confirm="Disconnect your mailbox? Emails stop going out until another mailbox is connected."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</ConnectionBar>
      <Card title="Connection" icon={<Mail />} className="mb-3" sub="One mailbox sends all outgoing email.">
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className={`rounded-xl border p-3 ${ownSmtp ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-surface"}`}>
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink"><span className="min-w-0 flex-1">Your own mailbox (SMTP)</span><Badge tone={ownSmtp ? "green" : "gray"}>{ownSmtp ? "Connected" : "Not connected"}</Badge></div>
            <p className="mt-1 text-xs text-copy [overflow-wrap:anywhere]">{ownSmtp ? `Emails go out through ${sender.smtp_user} (${sender.smtp_host}).` : "Use your own address for outgoing emails."}</p>
            {!ownSmtp && <a href="#smtp" className="btn-primary btn-sm mt-2 inline-flex"><Mail className="h-3.5 w-3.5" />Connect your mailbox</a>}
          </div>
          <div className={`rounded-xl border p-3 ${!ownSmtp && platformOk ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-surface opacity-80"}`}>
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink"><span className="min-w-0 flex-1">Platform mailbox</span><Badge tone={!ownSmtp && platformOk ? "green" : "gray"}>{!ownSmtp && platformOk ? "In use" : platformOk ? "Available" : "Not available"}</Badge></div>
            <p className="mt-1 text-xs text-copy [overflow-wrap:anywhere]">{platformOk ? (ownSmtp ? "Available as a fallback. It is used again if you disconnect your own mailbox." : "Emails go out through the platform's mailbox with your From name.") : "Only for the platform owner's own business. Connect your own mailbox to send emails."}</p>
          </div>
        </div>
      </Card>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Card title="Email sender" actions={sender.verified ? <Badge tone="green">domain verified</Badge> : <Badge tone="orange">not verified</Badge>}>
      <ActionForm action={saveSender.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
        <Field label="From name" name="from_name" defaultValue={sender.from_name ?? ws.name} maxLength={80} />
        <Field label="Reply-to email" name="reply_to" type="email" defaultValue={sender.reply_to ?? ""} hint="Where student replies go." />
        <Field label="From email" name="from_email" type="email" defaultValue={sender.from_email ?? ""} wrap="sm:col-span-2" hint="Your own domain address, for example admissions@yourinstitute.in. Needs your own mailbox below: emails are sent only through your own email account." />
        <div id="smtp" className="scroll-mt-20 rounded-xl border border-line p-3 sm:col-span-2">
          <div className="text-[13px] font-semibold text-ink">Your own mailbox (SMTP)</div>
          <p className="mt-0.5 text-[11.5px] text-mute">For a Hostinger email: host smtp.hostinger.com, port 465, username = your full email address, password = that mailbox&apos;s password.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Field label="SMTP host" name="smtp_host" defaultValue={sender.smtp_host ?? ""} placeholder="smtp.hostinger.com" />
            <Field label="Port" name="smtp_port" type="number" defaultValue={sender.smtp_port ?? 465} />
            <Field label="Mailbox username" name="smtp_user" defaultValue={sender.smtp_user ?? ""} autoComplete="off" />
            <Field label="Mailbox password" name="smtp_pass" type="password" autoComplete="new-password" placeholder={sender.smtp_pass ? "Saved. Leave empty to keep" : ""} hint="Stored encrypted. Never shown again." />
            {ownSmtp && <div className="sm:col-span-2"><Check toggle name="clear_smtp" label="Remove my mailbox and use the platform sender" /></div>}
          </div>
        </div>
        <div className="sm:col-span-2"><Submit>Save sender</Submit></div>
      </ActionForm>
      <p className="hint mt-2">{ownSmtp ? "Emails go out through your mailbox." : platformOk && smtpConfigured() ? "The platform mailbox uses your From name and Reply-to." : "Connect your mailbox to send emails."}</p>
    </Card>
    <div className="min-w-0">
    <Card title="Sending domain check">
      {!domain ? <p className="text-[13px]">Save a From email on your own domain to check its DNS records.</p> : (
        <>
          <p className="text-[13px]">Receivers trust your email when <b className="text-ink">{domain}</b> publishes these DNS records:</p>
          <div className="mt-2 space-y-1.5 text-[12px]">
            <div className="rounded-lg bg-page p-2"><div className="flex items-center justify-between"><b className="text-ink">TXT @ (SPF)</b>{sender.checks && <Badge tone={sender.checks.spf ? "green" : "red"}>{sender.checks.spf ? "found" : "missing"}</Badge>}</div><code className="break-all">v=spf1 include:_spf.mail.hostinger.com ~all</code></div>
            <div className="rounded-lg bg-page p-2"><div className="flex items-center justify-between"><b className="text-ink">TXT _dmarc (DMARC)</b>{sender.checks && <Badge tone={sender.checks.dmarc ? "green" : "red"}>{sender.checks.dmarc ? "found" : "missing"}</Badge>}</div><code className="break-all">v=DMARC1; p=none</code></div>
          </div>
          <div className="mt-2.5 flex items-center gap-2"><ActionButton action={verifyDomain.bind(null, slug)} className="btn">Check DNS now</ActionButton><Note title="DNS check">DKIM is switched on in your mail provider&apos;s panel. The SPF value above is for Hostinger mail; use your provider&apos;s value if different.</Note></div>
        </>
      )}
    </Card>
      <Card title="Bounce notices" icon={<Inbox />} className="mt-3" actions={<Badge tone={bounce.on ? (bounce.last?.error ? "orange" : "green") : "gray"}>{bounce.on ? (bounce.last?.error ? "Needs attention" : "On") : "Off"}</Badge>}
        sub="Read delivery failures from your mailbox.">
        <ul className="mb-3 list-disc space-y-0.5 pl-5 text-[13px] text-copy">
          <li>Each returned email shows as <b className="text-ink">Not delivered</b> on the Live sending page, with the reason and a one-click Resend.</li>
          <li>Addresses that do not exist are never emailed again.</li>
          <li>The notice is moved to your mailbox&apos;s Trash, so your inbox stays clean. Other mail is never touched.</li>
        </ul>
        {!ownSmtp ? <p className="rounded-lg bg-page p-2.5 text-[13px]">Connect your own mailbox above first. The reader logs in with the same email and password.</p> : (
          <ActionForm action={bounceSave} className="flex flex-wrap items-end gap-2">
            <Field label="Incoming mail server (IMAP)" name="imap_host" defaultValue={bounce.host ?? ""} placeholder={imapHostFor({ on: false }, String(sender.smtp_host))} hint="Leave empty to use the one shown. Port 993, secure." wrap="min-w-0 flex-[1_1_240px]" />
            <input type="hidden" name="intent" value="on" />
            <Submit className="btn-primary">{bounce.on ? "Save and check now" : "Turn on"}</Submit>
            {bounce.on && <ActionButton action={bounceSave} fields={{ intent: "off" }} className="btn">Turn off</ActionButton>}
          </ActionForm>
        )}
        {bounce.last && <p className={`mt-2 text-[12px] ${bounce.last.error ? "text-amber-800" : "text-mute"}`}>Last check {fmtDate(bounce.last.at, ws.timezone, true)}: {bounce.last.error ? bounce.last.error : `${bounce.last.found} returned emails found, ${bounce.last.moved} notices moved to Trash.`}</p>}
      </Card>
    </div>
    </div>
      <p className="mt-3 text-[13px] text-mute">The look of your emails (header, signature, footer) is in <Link href={`/${slug}/emails?tab=design`} className="font-semibold text-brand">Email settings → Email design</Link>.</p>
    </>
  );
}
