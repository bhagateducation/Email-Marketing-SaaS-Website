import Link from "next/link";
import { IntegrationGuide } from "@/components/integration-guide";
import { LabelIcon } from "@/components/icons";
import { CreditCard, ListChecks, Unplug } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { razorpayFor } from "@/lib/appx";
import { APPX_EVENTS, type AppxEvent } from "@/lib/appx-map";
import { integrationStatus } from "@/lib/integration-status";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, SecretField, Submit } from "@/components/client";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { RejectedEvents } from "@/components/rejected-events";
import { revealSecret, saveRazorpay } from "@/app/actions/account";

export const metadata = { title: "Razorpay" };

export default async function RazorpayIntegration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const rz = await razorpayFor(ctx.ws), status = await integrationStatus(ctx.ws), me = status.find((x) => x.key === "razorpay")!;
  const url = `${APP_URL()}/api/integrations/razorpay/${rz.token}`, save = saveRazorpay.bind(null, slug);
  const log = await q("SELECT e.id, e.event, e.status, e.note, e.lead_id, e.created_at, l.email FROM inbound_events e LEFT JOIN leads l ON l.id=e.lead_id WHERE e.workspace_id=? AND e.source='razorpay' ORDER BY e.id DESC LIMIT 50", [ctx.ws.id]);
  const connected = me.state !== "off" || log.length > 0;
  return (
    <>
      <PageHeader icon={<CreditCard />} tone="razor" title="Razorpay" desc="Payments from your own Razorpay account become sales, failed payments and refunds in the panel, live.">

        <IntegrationGuide k="razorpay" label="Razorpay" href={`/${slug}/integrations/razorpay`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="razorpay" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]">
        <b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span>
        {connected && <ActionButton action={save} fields={{ intent: "disconnect" }} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect Razorpay? The webhook URL stops working at once. Payments already recorded stay."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}
      </div>

      <RejectedEvents ws={ctx.ws} source="razorpay" />
      <Card title="How to connect" icon={<ListChecks />} sub="About 3 minutes. This is for payments from your own students, not your panel subscription." className="mb-3">
        <ol className="list-decimal space-y-1.5 pl-5 text-[12.5px]">
          <li>Open the <a className="text-brand underline" href="https://dashboard.razorpay.com/app/webhooks" target="_blank" rel="noreferrer">Razorpay Dashboard → Settings → Webhooks</a> and press <b className="text-ink">Add New Webhook</b>.</li>
          <li>Paste the <b className="text-ink">Webhook URL</b> and the <b className="text-ink">Secret</b> shown below.</li>
          <li>Under <b className="text-ink">Active events</b> tick <b className="text-ink">payment.captured</b>, <b className="text-ink">payment.failed</b>, <b className="text-ink">order.paid</b> and <b className="text-ink">refund.processed</b>. Save.</li>
          <li>So the panel knows <i>who bought what</i>, add <b className="text-ink">notes</b> to your payment link or checkout: <code className="rounded bg-gray-100 px-1">name</code>, <code className="rounded bg-gray-100 px-1">course</code> and, if you use one, <code className="rounded bg-gray-100 px-1">coupon</code>. The email and phone come from the payment itself.</li>
          <li>Press <b className="text-ink">Send test payment</b> below. A sample student appears in Leads and the event in the log.</li>
        </ol>
      </Card>

      <div className="mb-3 grid items-start gap-3 lg:grid-cols-3">
        <Card title="Webhook URL">
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="Webhook URL" />Webhook URL</span><CopyButton text={url} label="Copy URL" /></div>
            <code className="block break-all rounded-lg bg-gray-50 p-2 text-[11.5px] text-ink">{url}</code>
            <ActionButton action={save} fields={{ intent: "rotate_url" }} confirm="Create a new URL? The current one stops working at once." className="btn-danger btn-sm">New URL</ActionButton>
          </div>
        </Card>
        <Card title="Webhook secret">
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="Secret" />Secret <Note title="Webhook secret">Razorpay signs every call with it. Calls with a wrong signature are refused.</Note></span></div>
            <SecretField reveal={revealSecret.bind(null, slug, "razorpay")} />
            <ActionButton action={save} fields={{ intent: "rotate_secret" }} confirm="Create a new secret? Update it in the Razorpay webhook too." className="btn btn-sm">New secret</ActionButton>
          </div>
        </Card>
        <Card title="Test and consent">
          <div className="space-y-3">
            <ActionButton action={save} fields={{ intent: "test" }} className="btn-primary btn-sm">Send test payment</ActionButton>
            <ActionForm action={save} className="space-y-2">
              <Check toggle name="consent" defaultChecked={rz.consent} label={<>Students who pay agreed to receive emails from us. <Note title="Email consent">When on, they can receive campaigns and automatic emails. Turn it off if you are not sure they agreed.</Note></>} />
              <Submit className="btn btn-sm">Save</Submit>
            </ActionForm>
          </div>
        </Card>
      </div>

      <Card title="Event log (latest 50)" pad={false}>
        {log.length === 0 ? <Empty title="No payments received yet" desc="Once Razorpay sends a payment, every call shows here with what was done." /> : (
          <Table head={["Received", "Event", "Result", "Student", "Details"]}>
            {log.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone, true)}</td>
                <td className="whitespace-nowrap">{APPX_EVENTS[e.event as AppxEvent]?.label ?? e.event}</td>
                <td><Badge tone={e.status === "processed" ? "green" : e.status === "rejected" ? "red" : "gray"}>{e.status}</Badge></td>
                <td className="max-w-[200px] break-words" title={e.email ?? undefined}>{e.lead_id ? <Link href={`/${slug}/leads/${e.lead_id}`} className="text-brand hover:underline">{e.email}</Link> : "—"}</td>
                <td className="max-w-[340px] break-words" title={e.note}>{e.note}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
