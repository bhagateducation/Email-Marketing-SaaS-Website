import Link from "next/link";
import { IntegrationGuide } from "@/components/integration-guide";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { ClipboardCheck, ListChecks, Plug as PlugIcon, Unplug, UserPlus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { integrationFor } from "@/lib/appx";
import { APPX_EVENTS, APPX_KEYS, type AppxEvent } from "@/lib/appx-map";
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
  const [log, seenRows, status, videos] = await Promise.all([
    q("SELECT e.id, e.event, e.status, e.note, e.lead_id, e.created_at, l.email FROM inbound_events e LEFT JOIN leads l ON l.id=e.lead_id WHERE e.workspace_id=? AND e.source='appx' ORDER BY e.id DESC LIMIT 50", [ctx.ws.id]),
    q("SELECT DISTINCT event FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged','duplicate')", [ctx.ws.id]),
    integrationStatus(ctx.ws),
    q("SELECT COUNT(*) n, COALESCE(SUM(demo),0) demo, COUNT(DISTINCT lead_id) students, MAX(last_at) last FROM video_views WHERE workspace_id=? AND last_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [ctx.ws.id]),
  ]);
  const video = videos[0];
  const seen = new Set([...seenRows.map((r) => r.event), ...(Number(video.n) ? ["video-watched"] : [])]), me = status.find((x) => x.key === "appx")!;
  const save = saveIntegration.bind(null, slug);
  const events = Object.keys(APPX_EVENTS) as AppxEvent[];

  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Appx integration" desc="Connect your Appx app so signups, demo leads, purchases, cancelled payments, tests and new courses flow in automatically.">
        <Link href={`/${slug}/appx-analytics`} className="btn">View analytics</Link>
        <IntegrationGuide k="appx" label="Appx app" href={`/${slug}/integrations/appx`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="appx" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span>{me.state !== "off" && <ActionButton action={save} fields={{ intent: "rotate_url" }} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect Appx? New URLs are created and the current Appx webhooks stop working at once. Payments already recorded stay."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</div>
      <RejectedEvents ws={ctx.ws} source="appx" />
      <Card title="How to connect" icon={<ListChecks />} className="mb-3">
        <ol className="list-decimal space-y-1 pl-5 text-[12.5px]">
          <li>In your Appx admin, open <b className="text-ink">Webhooks → Add Webhook</b>.</li>
          <li>Pick an event below. Copy its <b className="text-ink">Webhook URL</b> into Appx and choose the same event in <b className="text-ink">Select Event</b>.</li>
          <li>Keep <b className="text-ink">Payload Type</b> on <b className="text-ink">Key-Value Based</b>. For each row shown for that event, type the <b className="text-ink">Key Name</b> and pick the matching Appx field (use <b className="text-ink">Add another field</b> for more rows).</li>
          <li>Under <b className="text-ink">Custom Headers</b>, add Header Key <code className="whitespace-nowrap rounded bg-gray-100 px-1">X-Webhook-Secret</code> with the value shown under Security.</li>
          <li>Save. Repeat for each event you want. Received events appear in the log below within seconds.</li>
        </ol>
      </Card>
      <div className="mb-3 grid items-start gap-3 lg:grid-cols-3">
        <Card title="Security">
          <div className="space-y-2.5 text-[12.5px]">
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
      <div className="grid gap-3 lg:grid-cols-2">
        {events.map((ev, i) => (
          <Card key={ev} title={APPX_EVENTS[ev].label} icon={ev === "signup" ? <UserPlus /> : ev === "test-submitted" ? <ClipboardCheck /> : undefined} className={i === events.length - 1 && events.length % 2 ? "lg:col-span-2" : undefined} actions={seen.has(ev) ? <Badge tone="green">receiving</Badge> : <Badge tone="gray">not connected yet</Badge>}>
            <p className="mb-1 text-[12.5px]"><b className="text-ink">What it does:</b> {APPX_EVENTS[ev].hint}</p>
            <p className="mb-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12.5px] text-emerald-900"><b>Why it helps:</b> {APPX_EVENTS[ev].benefit}</p>
            {ev === "video-watched" && <p className="mb-2 text-[12.5px]">{Number(video.n)
              ? <><b className="text-ink">Last 24 hours:</b> {Number(video.students).toLocaleString("en-IN")} {Number(video.students) === 1 ? "student" : "students"}, {Number(video.n).toLocaleString("en-IN")} {Number(video.n) === 1 ? "video" : "videos"} ({Number(video.demo).toLocaleString("en-IN")} demo). Latest {fmtDate(video.last, ctx.ws.timezone, true)}.</>
              : "No videos in the last 24 hours."} Views are shown here and on each student’s page, not in the event log below.</p>}
            <div className="space-y-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2"><span className="label mb-0"><LabelIcon text="Webhook URL" />Webhook URL</span><CopyButton text={`${base}/${ev}`} label="Copy URL" /></div>
                <code className="block break-all rounded-lg bg-gray-50 p-2 text-[11.5px] text-ink">{`${base}/${ev}`}</code>
              </div>
              <div>
                <span className="label"><ListChecks className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-ink" strokeWidth={2.2} aria-hidden />Keys (Key Name → Appx field)</span>
                <div className="flex flex-wrap gap-1">
                  {APPX_KEYS[ev].map(([k, f]) => <code key={k} className="rounded bg-gray-50 px-1.5 py-0.5 text-[11px] text-ink">{k} → {f}</code>)}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Card title="Event log (latest 50)" pad={false} className="mt-3">
        {log.length === 0 ? <Empty title="No events received yet" desc="Once you save a webhook in Appx, every call shows up here with what was done." /> : (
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
