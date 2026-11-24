import Link from "next/link";
import { Mail, Unplug } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { platformMailAllowed, smtpConfigured } from "@/lib/mail";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, Card, Check, Field, PageHeader, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { disconnectMailbox, saveSender, verifyDomain } from "@/app/actions/account";

export const metadata = { title: "Email sending" };

export default async function EmailIntegration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, sender } = ctx;
  const domain = String(sender.from_email ?? "").split("@")[1];
  const ownSmtp = !!sender.smtp_host, platformOk = platformMailAllowed(ws.slug, ws.sender);
  const status = await integrationStatus(ws), me = status.find((x) => x.key === "email")!;
  return (
    <>
      <PageHeader icon={<Mail />} tone="rose" title="Email sending" desc="The mailbox your emails go out from, and the checks that help them reach the inbox.">
        <Link href={`/${slug}/integrations`} className="btn">All integrations</Link>
      </PageHeader>
      <IntegrationsNav slug={slug} current="email" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span>{ownSmtp && <ActionButton action={disconnectMailbox.bind(null, slug)} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect your mailbox? Emails stop going out until another mailbox is connected."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</div>
      <Card title="Connection" icon={<Mail />} className="mb-3" sub="Where your emails go out from. One mailbox is used at a time.">
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className={`rounded-xl border p-3 ${ownSmtp ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-white"}`}>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink"><span className="min-w-0 flex-1">Your own mailbox (SMTP)</span><Badge tone={ownSmtp ? "green" : "gray"}>{ownSmtp ? "Connected" : "Not connected"}</Badge></div>
            <p className="mt-1 text-[12px] text-copy">{ownSmtp ? `Emails go out through ${sender.smtp_user} (${sender.smtp_host}).` : "Emails come from your own address and reach the inbox. Connect it with the form below."}</p>
            {ownSmtp && <ActionButton action={disconnectMailbox.bind(null, slug)} className="btn btn-sm btn-danger mt-2" confirm="Disconnect your mailbox? Emails stop going out until a mailbox is connected."><Unplug className="h-3.5 w-3.5" />Disconnect mailbox</ActionButton>}
          </div>
          <div className={`rounded-xl border p-3 ${!ownSmtp && platformOk ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-white opacity-80"}`}>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink"><span className="min-w-0 flex-1">Platform mailbox</span><Badge tone={!ownSmtp && platformOk ? "green" : "gray"}>{!ownSmtp && platformOk ? "In use" : platformOk ? "Available" : "Not available"}</Badge></div>
            <p className="mt-1 text-[12px] text-copy">{platformOk ? (ownSmtp ? "Available as a fallback. It is used again if you disconnect your own mailbox." : "Emails go out through the platform's mailbox with your From name.") : "Your plan sends only through your own mailbox. Connect it with the form below."}</p>
          </div>
        </div>
      </Card>
      <div className="grid items-start gap-3 lg:grid-cols-2">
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
      <p className="mt-3 text-[12.5px] text-mute">The look of your emails (header, signature, footer) is in <Link href={`/${slug}/settings`} className="font-semibold text-brand">Settings</Link>.</p>
    </>
  );
}
