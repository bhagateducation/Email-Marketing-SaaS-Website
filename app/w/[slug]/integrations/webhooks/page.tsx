import Link from "@/components/panel-link";
import { IntegrationGuide } from "@/components/integration-guide";
import { LabelIcon } from "@/components/icons";
import { ListChecks, Unplug, Webhook } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { hookFor } from "@/lib/appx";
import { APPX_EVENTS, MAP_FIELDS, type AppxEvent } from "@/lib/appx-map";
import { integrationStatus } from "@/lib/integration-status";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, Field, PageHeader, Select, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Modal, SecretField, Submit, SwitchToggle } from "@/components/client";
import { ConnectionBar, IntegrationsNav } from "@/components/integrations-nav";
import { RejectedEvents } from "@/components/rejected-events";
import { revealSecret, saveHook, sendSampleEvent } from "@/app/actions/account";

export const metadata = { title: "Webhooks" };

export default async function Webhooks({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const [hook, status, log] = await Promise.all([
    hookFor(ctx.ws), integrationStatus(ctx.ws),
    q("SELECT e.id, e.event, e.status, e.note, e.lead_id, e.created_at, l.email FROM inbound_events e LEFT JOIN leads l ON l.id=e.lead_id AND l.workspace_id=e.workspace_id WHERE e.workspace_id=? AND e.source='webhook' ORDER BY e.id DESC LIMIT 50", [ctx.ws.id]),
  ]);
  const me = status.find((x) => x.key === "webhooks")!;
  const base = `${APP_URL()}/api/integrations/webhook/${hook.token}`;
  const save = saveHook.bind(null, slug);
  const events = Object.keys(APPX_EVENTS) as AppxEvent[];
  return (
    <>
      <PageHeader icon={<Webhook />} tone="indigo" title="Webhooks" desc="Receive events from forms, payment tools, CRMs or your website.">
        <IntegrationGuide k="webhooks" label="Webhooks" href={`/${slug}/integrations/webhooks`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="webhooks" status={status} />
      <ConnectionBar item={me}>{me.state !== "off" && <ActionButton action={save} fields={{ intent: "rotate_url" }} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect this webhook? New URLs are created and the current ones stop working at once. Events already recorded stay."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</ConnectionBar>

      <RejectedEvents ws={ctx.ws} source="webhook" />
      <details className="card mb-3 px-4 py-3 text-[13px]" open={me.state === "off"}>
        <summary className="cursor-pointer font-semibold text-ink"><ListChecks className="mx-1 inline size-4 text-brand" />Setup instructions</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-copy [overflow-wrap:anywhere]">
          <li>In the tool that should send events, add a <b className="text-ink">Webhook</b> that sends a <b className="text-ink">POST</b> request (JSON or form data).</li>
          <li>Pick what happens in the list below (for example a purchase) and paste that event&apos;s <b className="text-ink">Webhook URL</b>.</li>
          <li>If the tool allows headers, add <code className="whitespace-nowrap rounded bg-bar px-1">X-Webhook-Secret</code> with the secret shown under Security.</li>
          <li>If your tool uses its own names for fields, tell the panel under <b className="text-ink">Field map</b>. Common names like email, name, phone and amount work without it.</li>
          <li>Run a sample to check the receiver. Send an event from the connected tool to verify delivery in the log.</li>
        </ol>
      </details>

      <div className="mb-3 grid gap-3 xl:grid-cols-3 [&>*]:min-w-0">
        <Card title="Security">
          <div className="space-y-2.5 text-[13px]">
            {hook.secret ? (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="X-Webhook-Secret value" />X-Webhook-Secret value <Note title="Secret header">Requests without this header are refused.</Note></span></div>
                <SecretField reveal={revealSecret.bind(null, slug, "webhook")} />
              </div>
            ) : <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Secret header is off. Anyone with your URLs could send events. Turn it on below.</p>}
            <label className="flex items-center gap-2 font-semibold text-ink"><SwitchToggle action={save} fields={{ intent: hook.secret ? "no_secret" : "rotate_secret" }} on={!!hook.secret} label="Secret header check" confirmOn="Create a new secret? Update the header in your sending tool." confirmOff="Turn the secret check off? Anyone with your URLs could send events." />Require the secret header</label>
            <div className="flex flex-wrap gap-1.5">
              {hook.secret && <ActionButton action={save} fields={{ intent: "rotate_secret" }} confirm="Create a new secret? The sending tool must be updated with it." className="btn btn-sm">New secret</ActionButton>}
              <ActionButton action={save} fields={{ intent: "rotate_url" }} confirm="Create new URLs? The current URLs stop working immediately." className="btn-danger btn-sm">New URLs</ActionButton>
            </div>
          </div>
        </Card>
        <Card title="Email consent">
          <ActionForm action={save} className="space-y-2">
            <Check toggle name="consent" defaultChecked={hook.consent} label={<>People sent by this webhook agreed to receive emails from us. <Note title="Email consent">When on, they can receive campaigns and automatic emails. Turn it off if you are not sure they agreed.</Note></>} />
            <Submit className="btn btn-sm">Save</Submit>
          </ActionForm>
        </Card>
        <Card title="Test receiver">
          <ActionForm action={sendSampleEvent.bind(null, slug)} className="space-y-2">
            <input type="hidden" name="source" value="webhook" />
            <Select label="Event" name="event" options={events.map((e) => [e, APPX_EVENTS[e].label] as [string, string])} hint="Tests the receiver with a fictional sample. The panel saves no sample data and sends no emails." />
            <Submit className="btn btn-sm">Run test</Submit>
          </ActionForm>
        </Card>
      </div>

      <Card title="Webhook URLs" sub="Send a POST request to the matching event URL." pad={false} className="mb-3"
        actions={<Modal wide title="Field map" label={<><ListChecks className="size-4" />Edit field map</>}>
          <p className="mb-3 text-[13px] text-copy">Use the key from your tool or a nested path such as <code>data.customer.email</code>. Leave standard fields empty.</p>
        <ActionForm action={save} className="space-y-3">
          <input type="hidden" name="intent" value="map" />
          <div className="grid gap-2.5 sm:grid-cols-2">
            {MAP_FIELDS.map(([k, label]) => <Field key={k} label={label} name={`map_${k}`} defaultValue={hook.map[k] ?? ""} placeholder={k} maxLength={80} autoComplete="off" spellCheck={false} />)}
          </div>
          <Submit>Save field map</Submit>
        </ActionForm>
        </Modal>}>
        <Table head={["Event", "What it does", "Webhook URL", ""]}>
          {events.map((ev) => (
            <tr key={ev}>
              <td className="whitespace-nowrap font-semibold text-ink">{APPX_EVENTS[ev].label}</td>
              <td className="max-w-[300px] text-[12px] text-copy">{APPX_EVENTS[ev].hint}</td>
              <td className="max-w-[360px]"><code className="block break-all rounded bg-page px-1.5 py-1 text-[11.5px] text-ink" title={`${base}/${ev}`}>{`${base}/${ev}`}</code></td>
              <td className="text-right"><CopyButton text={`${base}/${ev}`} label="Copy URL" /></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Event log" sub="Latest 50 deliveries" pad={false}>
        {log.length === 0 ? <Empty title="No events received yet" desc="Once your tool sends a webhook, every call shows up here with what was done." /> : (
          <Table head={["Received", "Event", "Result", "Student", "Details"]}>
            {log.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone, true)}</td>
                <td className="whitespace-nowrap">{APPX_EVENTS[e.event as AppxEvent]?.label ?? e.event}</td>
                <td><Badge tone={e.status === "processed" ? "green" : e.status === "rejected" ? "red" : "gray"}>{e.status}</Badge></td>
                <td className="max-w-[200px] break-words" title={e.email ?? undefined}>{!ctx.can("leads.view") ? "—" : e.lead_id ? <Link href={`/${slug}/leads/${e.lead_id}`} className="text-brand hover:underline">{e.email}</Link> : "—"}</td>
                <td className="max-w-[340px] break-words" title={e.note}>{e.note}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
