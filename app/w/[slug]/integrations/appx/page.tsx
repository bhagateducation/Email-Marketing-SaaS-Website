import Link from "next/link";
import { IntegrationGuide } from "@/components/integration-guide";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { ListChecks, Plug as PlugIcon, Unplug, Zap } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { integrationFor } from "@/lib/appx";
import { APPX_EVENTS, appxKeyRows, connectionSummary, receivedAgo, type AppxEvent, type EventStat } from "@/lib/appx-map";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Select, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, SecretField, Submit, SwitchToggle } from "@/components/client";
import { revealSecret, saveIntegration, sendSampleEvent } from "@/app/actions/account";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { RejectedEvents } from "@/components/rejected-events";
import { integrationStatus } from "@/lib/integration-status";

export const metadata = { title: "Appx integration" };

export default async function Integrations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const integ = await integrationFor(ctx.ws);
  const base = `${APP_URL()}/api/integrations/appx/${integ.token}`;
  const [log, seenRows, status] = await Promise.all([
    q("SELECT e.id, e.event, e.status, e.note, e.lead_id, e.created_at, l.email FROM inbound_events e LEFT JOIN leads l ON l.id=e.lead_id WHERE e.workspace_id=? AND e.source='appx' ORDER BY e.id DESC LIMIT 50", [ctx.ws.id]),
    // Per event: when it last arrived (any accepted call), how many in 24 hours, and how many were refused in 24 hours.
    q<EventStat>(`SELECT event, MAX(IF(status IN ('processed','logged','duplicate'), created_at, NULL)) last,
      SUM(status IN ('processed','logged','duplicate') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) day,
      SUM(status='rejected' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) rejected
      FROM inbound_events WHERE workspace_id=? AND source='appx' GROUP BY event`, [ctx.ws.id]),
    integrationStatus(ctx.ws),
  ]);
  const conn = connectionSummary(seenRows), me = status.find((x) => x.key === "appx")!, now = new Date();
  const save = saveIntegration.bind(null, slug);
  const events = Object.keys(APPX_EVENTS) as AppxEvent[];

  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Appx integration" desc="Connect your Appx app so signups, demo leads, purchases, cancelled payments, tests and new courses flow in automatically.">
        <Link href={`/${slug}/appx-analytics`} className="btn">View analytics</Link>
        <IntegrationGuide k="appx" label="Appx app" href={`/${slug}/integrations/appx`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="appx" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span>{me.state !== "off" && <ActionButton action={save} fields={{ intent: "rotate_url" }} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect Appx? New URLs are created and the current Appx webhooks stop working at once. Payments already recorded stay."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</div>
      <RejectedEvents ws={ctx.ws} source="appx" />
      <Card title="How to connect" icon={<ListChecks />} className="mb-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>In your Appx admin, open <b className="text-ink">Webhooks → Add Webhook</b>.</li>
          <li>Pick an event below. Copy its <b className="text-ink">Webhook URL</b> into Appx and choose the same event in <b className="text-ink">Select Event</b>.</li>
          <li>Keep <b className="text-ink">Payload Type</b> on <b className="text-ink">Key-Value Based</b>. For each row shown for that event, type the <b className="text-ink">Key Name</b> and pick the matching Appx field (use <b className="text-ink">Add another field</b> for more rows).</li>
          <li>Under <b className="text-ink">Custom Headers</b>, add Header Key <code className="whitespace-nowrap rounded bg-gray-100 px-1">X-Webhook-Secret</code> with the value shown under Security.</li>
          <li>Save. Repeat for each event you want. Received events appear in the log below within seconds.</li>
        </ol>
        <p className="mt-2 text-sm text-mute">Keys marked <Badge tone="amber">Required</Badge> must be there; every student event needs an email or a phone (students with only a phone are accepted and never emailed). A spelling mistake in a key silently drops that value. Lowercase keys such as <code className="rounded bg-gray-100 px-1">number</code>, <code className="rounded bg-gray-100 px-1">item</code> and <code className="rounded bg-gray-100 px-1">coursename</code> work too.</p>
      </Card>
      <div className="mb-3 grid items-start gap-3 lg:grid-cols-3">
        <Card title="Security">
          <div className="space-y-2.5 text-sm">
            {integ.secret ? (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="X-Webhook-Secret value" />X-Webhook-Secret value <Note title="Secret header">Requests without this header are refused.</Note></span></div>
                <SecretField reveal={revealSecret.bind(null, slug, "appx")} />
              </div>
            ) : <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Secret header is off. Anyone with your URLs could send events. Turn it on below.</p>}
            {/* The switch posts the intent for the flip it makes: on creates a secret, off clears it. */}
            <label className="flex items-center gap-2 font-semibold text-ink"><SwitchToggle action={save} fields={{ intent: integ.secret ? "no_secret" : "rotate_secret" }} on={!!integ.secret} label="Secret header check" confirmOn="Create a new secret? Every Appx webhook must be updated with it." confirmOff="Turn off the secret header check? Anyone with your URLs could send events." />Secret header check</label>
            <div className="flex flex-wrap gap-1.5">
              {integ.secret && <ActionButton action={save} fields={{ intent: "rotate_secret" }} confirm="Create a new secret? Every Appx webhook must be updated with it." className="btn btn-sm">New secret</ActionButton>}
              <ActionButton action={save} fields={{ intent: "rotate_url" }} confirm="Create new URLs? The current URLs stop working immediately." className="btn-danger btn-sm">New URLs</ActionButton>
            </div>
          </div>
        </Card>
        <Card title="Email consent">
          <ActionForm action={save} className="space-y-2">
            <Check toggle name="consent" defaultChecked={integ.consent} label={<>Students from my app agreed to receive emails from us (in my app&apos;s sign-up terms). <Note title="Email consent">When on, students arriving from Appx can receive campaigns and automations. When off, they are saved but not emailed until consent is recorded. Unsubscribes are always respected.</Note></>} />
            <Submit className="btn btn-sm">Save</Submit>
          </ActionForm>
        </Card>
        <Card title="Send a test event">
          <ActionForm action={sendSampleEvent.bind(null, slug)} className="space-y-2">
            <Select label="Event" name="event" options={events.map((e) => [e, APPX_EVENTS[e].label] as [string, string])} hint="Runs a fictional sample through the real receiver. It creates a sample lead you can delete afterwards." />
            <Submit className="btn btn-sm">Send test</Submit>
          </ActionForm>
        </Card>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm">
        <b className="text-ink">Connected so far</b>
        <Badge tone={conn.connected === conn.total ? "green" : conn.connected ? "amber" : "gray"}>{`${conn.connected} / ${conn.total} events`}</Badge>
        <span className="text-mute">{conn.connected ? "have arrived at least once." : "No event has arrived yet. Add the webhooks below in Appx."}</span>
      </div>
      <div className="space-y-3">
        {events.map((ev, i) => {
          const st = conn.by[ev], url = `${base}/${ev}`;
          return (
            <Card key={ev} icon={<Zap />} title={`${i + 1}. ${APPX_EVENTS[ev].label}`} sub={APPX_EVENTS[ev].hint}
              actions={<>{st.rejected > 0 && <Badge tone="red">{st.rejected} refused in 24 h</Badge>}{st.last ? <Badge tone="green">{receivedAgo(st.last, now)}</Badge> : <Badge tone="gray">Not received yet</Badge>}</>}>
              {ev === "video-watched" && (
                <p className="mb-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900"><b>Not set up in Appx yet for most apps.</b> Add a new webhook with <b>Select Event: Video Watched</b> and the keys below. Demo and free videos (with &ldquo;demo&rdquo; or &ldquo;free&rdquo; in the title) count as demo interest; a trailing <code>*</code> on the course name is removed.</p>
              )}
              {ev === "refund" && (
                <p className="mb-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900"><b>Fix this key:</b> Appx&apos;s ready-made refund webhook types <code>userName</code> on the <b>User Phone</b> field. Rename that key to <code>userPhone</code>. Until then a phone number in <code>userName</code> is still read as the phone.</p>
              )}
              <p className="mb-3 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-sm text-emerald-900"><b>Why it helps:</b> {APPX_EVENTS[ev].benefit}</p>
              <dl className="divide-y divide-line text-sm">
                <div className="flex items-center justify-between gap-3 py-2"><dt className="text-mute">Select Event</dt><dd className="text-right font-semibold text-ink">{APPX_EVENTS[ev].label}</dd></div>
                <div className="flex items-center justify-between gap-3 py-2"><dt className="text-mute">Payload Type</dt><dd className="text-right font-semibold text-ink">Key-Value Based</dd></div>
                <div className="flex items-center justify-between gap-3 py-2"><dt className="text-mute">Received in the last 24 hours</dt><dd className="text-right font-semibold tabular-nums text-ink">{st.day.toLocaleString("en-IN")}</dd></div>
              </dl>
              <div className="mt-2">
                <span className="label"><LabelIcon text="Webhook URL" />Webhook URL</span>
                <div className="flex items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-gray-50 p-2 text-xs text-ink">{url}</code>
                  <CopyButton text={url} label="Copy" />
                </div>
              </div>
              <div className="mt-3">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-line pb-1.5 text-xs font-bold uppercase tracking-wide text-mute"><span>Key (type exactly)</span><span>Field in Appx</span></div>
                <ul className="divide-y divide-line">
                  {appxKeyRows(ev).map((r) => (
                    <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 py-2">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5"><code className="break-all rounded bg-gray-100 px-1.5 py-0.5 text-xs text-ink">{r.key}</code><CopyButton text={r.key} label="Copy" /></span>
                      <span className="min-w-0 text-sm text-ink">{r.field}<span className="mt-0.5 block">{r.need === "required" ? <Badge tone="amber">Required</Badge> : r.need === "email or phone" ? <Badge tone="blue">Email or phone</Badge> : <span className="text-xs text-mute">optional</span>}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          );
        })}
      </div>
      <Card title="Event log (latest 50)" pad={false} className="mt-3">
        {log.length === 0 ? <Empty title="No events received yet" desc="Once you save a webhook in Appx, every call shows up here with what was done." /> : (
          <Table head={["Received", "Event", "Result", "Student", "Details"]}>
            {log.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone, true)}</td>
                <td className="whitespace-nowrap">{APPX_EVENTS[e.event as AppxEvent]?.label ?? e.event}</td>
                <td><Badge tone={e.status === "processed" ? "green" : e.status === "rejected" ? "red" : "gray"}>{e.status}</Badge></td>
                <td className="max-w-[200px] truncate" title={e.email ?? undefined}>{e.lead_id ? <Link href={`/${slug}/leads/${e.lead_id}`} className="text-brand hover:underline">{e.email}</Link> : "—"}</td>
                <td className="max-w-[340px] truncate" title={e.note}>{e.note}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
