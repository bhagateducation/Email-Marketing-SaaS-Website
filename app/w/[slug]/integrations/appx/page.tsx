import Link from "@/components/panel-link";
import { Activity, ChartNoAxesCombined, FlaskConical, MailCheck, Plug, ShieldCheck, Unplug, Webhook } from "@/components/ico";
import { IntegrationGuide } from "@/components/integration-guide";
import { AppxSetup } from "@/components/appx-setup";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { APP_URL } from "@/lib/billing";
import { integrationFor } from "@/lib/appx";
import { APPX_EVENTS, APPX_KEYS, isAppxEvent, type AppxEvent } from "@/lib/appx-map";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Select, Table, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, JumpSelect, Modal, SecretField, Submit, SwitchToggle } from "@/components/client";
import { revealSecret, saveIntegration, sendSampleEvent, switchEvent } from "@/app/actions/account";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { RejectedEvents } from "@/components/rejected-events";
import { integrationOverview } from "@/lib/integration-status";

export const metadata = { title: "Appx integration" };

export default async function Integrations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ event?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const ctx = await wsPage(slug, "settings.manage");
  const filter = isAppxEvent(sp.event) ? sp.event : "";
  const [integ, { status, events, videos, off }, log] = await Promise.all([
    integrationFor(ctx.ws),
    integrationOverview(ctx.ws),
    q(`SELECT e.id, e.event, e.status, e.note, e.lead_id, e.created_at, l.email FROM inbound_events e
       LEFT JOIN leads l ON l.id=e.lead_id AND l.workspace_id=e.workspace_id WHERE e.workspace_id=? AND e.source='appx'
       ${filter ? "AND e.event=?" : ""} ORDER BY e.created_at DESC, e.id DESC LIMIT 50`, filter ? [ctx.ws.id, filter] : [ctx.ws.id]),
  ]);
  const base = `${APP_URL()}/api/integrations/appx/${integ.token}`;
  const me = status.find((x) => x.key === "appx")!;
  const save = saveIntegration.bind(null, slug), flip = switchEvent.bind(null, slug);
  const path = `/${slug}/integrations/appx`;
  const logUrl = (event: AppxEvent | "") => `${path}${event ? "?event=" + event : ""}#appx-log`;
  const seen = events.filter((r) => r.last).length;
  const rejected = events.reduce((sum, r) => sum + r.rejected, 0);
  return (
    <>
      <PageHeader info={HELP.integrations} icon={<Plug />} title="Appx integration" desc="Connect events from your app and check recent deliveries.">
        {ctx.can("reports.view") && <Link href={`/${slug}/appx-analytics`} className="btn"><ChartNoAxesCombined className="size-4" />Analytics</Link>}
        <Link href={`/${slug}/health`} className="btn"><Activity className="size-4" />Health</Link>
        <IntegrationGuide k="appx" label="Appx app" href={path} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="appx" status={status} />
      <div className="card mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge>
            <strong>{seen} of {events.length} event types received</strong>
            {rejected > 0 && <a href="#appx-rejected" className="font-semibold text-red-700 underline">{rejected} rejected in 24h</a>}
          </div>
          <p className="mt-1 text-mute">{me.detail}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Modal label={<><ShieldCheck className="size-4" />Security{!integ.secret && " · check off"}</>} title="Webhook security" resetOnClose>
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
          {me.state !== "off" && <ActionButton action={save} fields={{ intent: "rotate_url" }} className="btn btn-sm btn-danger mt-3" confirm="Disconnect Appx? This replaces all URLs. Previous payments stay recorded."><Unplug className="size-4" />Disconnect</ActionButton>}
          </Modal>
          <Modal label={<><MailCheck className="size-4" />Email consent · {integ.consent ? "On" : "Off"}</>} title="Email consent" resetOnClose>
          <ActionForm action={save} className="space-y-2">
            <Check toggle name="consent" defaultChecked={integ.consent} label={<>Students from my app agreed to receive emails from us (in my app&apos;s sign-up terms). <Note title="Email consent">When on, students arriving from Appx can receive campaigns and automations. When off, they are saved but not emailed until consent is recorded. Unsubscribes are always respected.</Note></>} />
            <Submit className="btn btn-sm">Save</Submit>
          </ActionForm>
          </Modal>
          <Modal label={<><FlaskConical className="size-4" />Test receiver</>} title="Test the receiver" className="btn-primary btn-sm" resetOnClose>
            <ActionForm action={sendSampleEvent.bind(null, slug)} className="space-y-3">
              <Select label="Event" name="event" options={events.map(({ event }) => [event, APPX_EVENTS[event].label] as [string, string])} hint="Runs a sample locally in the panel. No leads, sales or messages are saved. Only an event from Appx can confirm the external connection." />
              <Submit className="btn-primary btn-sm">Run test</Submit>
            </ActionForm>
          </Modal>
        </div>
      </div>
      <Card title="Webhooks" icon={<Webhook />} sub="Choose Setup for the exact field names. Copy the URL into the matching event in Appx." pad={false} className="mb-3">
        <ul className="divide-y divide-line">
          {events.map(({ event, last, lastBad, received, rejected }) => {
            const info = APPX_EVENTS[event];
            const refused = !!(rejected && lastBad && (!last || lastBad > last));
            const url = `${base}/${event}`;
            return <li key={event} className="grid min-w-0 items-center gap-x-3 gap-y-2 px-3 py-2.5 text-sm lg:grid-cols-[minmax(0,1fr)_minmax(12rem,1fr)_auto]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-ink">{info.label}</strong>
                  {refused ? <Badge tone="red">Latest rejected</Badge> : received ? <Badge tone="green">Active</Badge> : <Badge>{last ? "Quiet" : "Waiting"}</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-mute">{last ? `Last activity ${fmtDate(last, ctx.ws.timezone, true)}` : "No successful delivery yet"}</p>
              </div>
              <div className="text-[13px] tabular-nums">
                <b>{received.toLocaleString("en-IN")}</b> {event === "video-watched" ? "student-video pairs" : "received"} in 24h
                {rejected > 0 && <Link prefetch={false} className="ml-2 font-semibold text-red-700 underline" href={logUrl(event)}>{rejected} rejected</Link>}
                {event === "video-watched" && <p className="text-xs text-mute">{Number(videos?.students ?? 0).toLocaleString("en-IN")} students · {Number(videos?.demo ?? 0).toLocaleString("en-IN")} demo views</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={url} label="Copy URL" />
                <AppxSetup event={event} url={url} {...info} fields={APPX_KEYS[event]} secured={!!integ.secret} />
                <SwitchToggle action={flip} fields={{ event }} on label={`Receive ${info.label}`}
                  confirmOff={`Switch off “${info.label}”? New calls for it are ignored: nothing is saved and no student is created or updated. Its rows are hidden from Health, this list and the Live monitor. Data already saved stays.`} />
              </div>
            </li>;
          })}
        </ul>
      </Card>
      {off.length > 0 && (
        <Card title="Switched off" icon={<Unplug />} sub="Calls for these events are ignored and hidden. Switch one on to receive it again." pad={false} className="mb-3">
          <ul className="divide-y divide-line">
            {off.map((event) => <li key={event} className="flex min-w-0 items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 truncate font-semibold text-ink">{APPX_EVENTS[event as AppxEvent].label}</span>
              <SwitchToggle action={flip} fields={{ event }} on={false} label={`Receive ${APPX_EVENTS[event as AppxEvent].label}`} />
            </li>)}
          </ul>
        </Card>
      )}
      <div id="appx-rejected" className="scroll-mt-20"><RejectedEvents ws={ctx.ws} source="appx" /></div>
      <div id="appx-log" className="scroll-mt-20">
        <Card title="Event log" sub="Latest 50 deliveries. Successful video views appear on student profiles." pad={false}
          actions={<JumpSelect label="Filter event log" value={logUrl(filter)} options={[[logUrl(""), "All events"], ...events.map(({ event }) => [logUrl(event), APPX_EVENTS[event].label] as [string, string])]} />}>
          {log.length === 0 ? <Empty title="No matching events" desc="Check that the webhook is enabled in Appx or choose another event." /> : (
            <Table head={["Received", "Event", "Result", "Student", "Details"]}>
              {log.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{fmtDate(e.created_at, ctx.ws.timezone, true)}</td>
                  <td>{isAppxEvent(e.event) ? APPX_EVENTS[e.event].label : e.event}</td>
                  <td><Badge>{e.status}</Badge></td>
                  <td className="max-w-[200px] break-words">{e.email && ctx.can("leads.view") ? <Link href={`/${slug}/leads/${e.lead_id}`} className="text-brand hover:underline">{e.email}</Link> : "—"}</td>
                  <td className="max-w-[340px] break-words">{e.note}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
