import Link from "next/link";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Plug as PlugIcon } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { integrationFor } from "@/lib/appx";
import { APPX_EVENTS, APPX_KEYS, type AppxEvent } from "@/lib/appx-map";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Select, Table } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Submit } from "@/components/client";
import { saveIntegration, sendSampleEvent } from "@/app/actions/account";

export const metadata = { title: "Appx integration" };

export default async function Integrations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const integ = await integrationFor(ctx.ws);
  const base = `${APP_URL()}/api/integrations/appx/${integ.token}`;
  const log = await q("SELECT e.*, l.email FROM inbound_events e LEFT JOIN leads l ON l.id=e.lead_id WHERE e.workspace_id=? ORDER BY e.id DESC LIMIT 50", [ctx.ws.id]);
  const seen = new Set((await q("SELECT DISTINCT event FROM inbound_events WHERE workspace_id=? AND status IN ('processed','logged','duplicate')", [ctx.ws.id])).map((r) => r.event));
  const save = saveIntegration.bind(null, slug);
  const events = Object.keys(APPX_EVENTS) as AppxEvent[];

  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Appx integration" desc="Connect your Appx app so signups, demo leads, purchases, cancelled payments, tests and new courses flow in automatically.">
        <Link href={`/w/${slug}/appx-analytics`} className="btn btn-sm">View analytics</Link>
      </PageHeader>
      <div className="grid gap-3 xl:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          <Card title="How to connect">
            <ol className="list-decimal space-y-1 pl-5 text-[12.5px]">
              <li>In your Appx admin, open <b className="text-ink">Webhooks → Add Webhook</b>.</li>
              <li>Pick an event below. Copy its <b className="text-ink">Webhook URL</b> into Appx and choose the same event in <b className="text-ink">Select Event</b>.</li>
              <li>Keep <b className="text-ink">Payload Type</b> on <b className="text-ink">Key-Value Based</b>. For each row shown for that event, type the <b className="text-ink">Key Name</b> and pick the matching Appx field (use <b className="text-ink">Add another field</b> for more rows).</li>
              <li>Under <b className="text-ink">Custom Headers</b>, add Header Key <code className="whitespace-nowrap rounded bg-gray-100 px-1">X-Webhook-Secret</code> with the value shown on the right.</li>
              <li>Save. Repeat for each event you want. Received events appear in the log below within seconds.</li>
            </ol>
            <p className="hint mt-2">Students buy courses inside your app. This tool never takes course payments; it records purchases that Appx reports and sends students to each course&apos;s purchase link.</p>
          </Card>
          {events.map((ev) => (
            <Card key={ev} title={APPX_EVENTS[ev].label} actions={seen.has(ev) ? <Badge tone="green">receiving</Badge> : <Badge tone="gray">not connected yet</Badge>}>
              <p className="mb-1 text-[12.5px]"><b className="text-ink">What it does:</b> {APPX_EVENTS[ev].hint}</p>
              <p className="mb-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12.5px] text-emerald-900"><b>Why it helps:</b> {APPX_EVENTS[ev].benefit}</p>
              <div className="space-y-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="Webhook URL" />Webhook URL</span><CopyButton text={`${base}/${ev}`} label="Copy URL" /></div>
                  <code className="block break-all rounded-lg bg-gray-50 p-2 text-[11.5px] text-ink">{`${base}/${ev}`}</code>
                </div>
                <div>
                  <span className="label"><LabelIcon text="Keys (Key Name → Appx field)" />Keys (Key Name → Appx field)</span>
                  <div className="flex flex-wrap gap-1">
                    {APPX_KEYS[ev].map(([k, f]) => <code key={k} className="rounded bg-gray-50 px-1.5 py-0.5 text-[11px] text-ink">{k} → {f}</code>)}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
        <div className="space-y-3">
          <Card title="Security">
            <div className="space-y-2.5 text-[12.5px]">
              {integ.secret ? (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="X-Webhook-Secret value" />X-Webhook-Secret value</span><CopyButton text={integ.secret} label="Copy" /></div>
                  <code className="block break-all rounded-lg bg-gray-50 p-2 text-[11.5px] text-ink">{integ.secret}</code>
                  <p className="hint">Requests without this header are refused.</p>
                </div>
              ) : <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Secret header is off. Anyone with your URLs could send events. Turn it on below.</p>}
              <div className="flex flex-wrap gap-1.5">
                <ActionButton action={save} fields={{ intent: "rotate_secret" }} confirm="Create a new secret? Every Appx webhook must be updated with it.">{integ.secret ? "New secret" : "Turn on secret"}</ActionButton>
                {integ.secret && <ActionButton action={save} fields={{ intent: "no_secret" }} confirm="Turn off the secret header check?">Turn off</ActionButton>}
                <ActionButton action={save} fields={{ intent: "rotate_url" }} confirm="Create new URLs? The current URLs stop working immediately." className="btn-danger btn-sm">New URLs</ActionButton>
              </div>
            </div>
          </Card>
          <Card title="Email consent">
            <ActionForm action={save} className="space-y-2">
              <Check name="consent" defaultChecked={integ.consent} label="Students from my app agreed to receive emails from us (in my app's sign-up terms)." />
              <p className="hint">When on, students arriving from Appx can receive campaigns and automations. When off, they are saved but not emailed until consent is recorded. Unsubscribes are always respected.</p>
              <Submit className="btn btn-sm">Save</Submit>
            </ActionForm>
          </Card>
          <Card title="Send a test event">
            <ActionForm action={sendSampleEvent.bind(null, slug)} className="space-y-2">
              <Select label="Event" name="event" options={events.map((e) => [e, APPX_EVENTS[e].label] as [string, string])} />
              <p className="hint">Runs a fictional sample through the real receiver. It creates a sample lead you can delete afterwards.</p>
              <Submit className="btn btn-sm">Send test</Submit>
            </ActionForm>
          </Card>
        </div>
      </div>
      <Card title="Event log (latest 50)" pad={false} className="mt-3">
        {log.length === 0 ? <Empty title="No events received yet" desc="Once you save a webhook in Appx, every call shows up here with what was done." /> : (
          <Table head={["Received", "Event", "Result", "Student", "Details"]}>
            {log.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone, true)}</td>
                <td className="whitespace-nowrap">{APPX_EVENTS[e.event as AppxEvent]?.label ?? e.event}</td>
                <td><Badge tone={e.status === "processed" ? "green" : e.status === "rejected" ? "red" : "gray"}>{e.status}</Badge></td>
                <td className="max-w-[200px] truncate">{e.lead_id ? <Link href={`/w/${slug}/leads/${e.lead_id}`} className="text-brand hover:underline">{e.email}</Link> : "—"}</td>
                <td className="max-w-[340px] truncate" title={e.note}>{e.note}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
