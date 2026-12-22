import { Suspense } from "react";
import Link from "@/components/panel-link";
import { ArrowRight, FlaskConical, HeartPulse, Plug as PlugIcon, ShieldCheck } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { integrationStatus, type IntKey, type IntState, type IntStatus } from "@/lib/integration-status";
import { Badge, PageHeader } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { INTEGRATIONS } from "@/components/integrations-nav";
import { HELP } from "@/components/help";
import { IntegrationGuide } from "@/components/integration-guide";
import { checkMailConnection, saveRazorpay, sendSampleEvent } from "@/app/actions/account";

export const metadata = { title: "Integrations" };

const TONE: Record<string, string> = {
  teal: "bg-teal-50 text-teal-800", indigo: "tone-blue", rose: "tone-violet",
  razor: "tone-blue", violet: "tone-violet",
};
// Attention first (something is broken), then what works, then what is still to set up. Order inside a group stays fixed.
const GROUPS: [IntState, string][] = [["attention", "Needs attention"], ["connected", "Connected"], ["off", "Available to connect"]];
const PILL: Record<IntState, string> = { connected: "Connected", attention: "Needs attention", off: "Not connected" };

export default async function Integrations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ state?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const sp = await searchParams;
  const state = GROUPS.some(([key]) => key === sp.state) ? sp.state as IntState : "";
  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Integrations" desc="Manage event feeds, payment connections and email delivery.">
        <Link href={`/${slug}/health`} className="btn"><HeartPulse className="size-4" />Health</Link>
      </PageHeader>
      <Suspense fallback={<section className="card p-4 text-sm text-mute" role="status">Loading connection health…</section>}>
        <IntegrationCards slug={slug} ctx={ctx} state={state} />
      </Suspense>
    </>
  );
}

async function IntegrationCards({ slug, ctx, state }: { slug: string; ctx: Awaited<ReturnType<typeof wsPage>>; state: IntState | "" }) {
  const status = await integrationStatus(ctx.ws);
  const count = (s: IntState) => status.filter((x) => x.state === s).length;
  // A quick test for each integration that has one: it runs the real receiver or login, never a fake check.
  const test: Partial<Record<IntKey, { action: Parameters<typeof ActionButton>[0]["action"]; fields?: Record<string, string>; confirm?: string }>> = {
    appx: { action: sendSampleEvent.bind(null, slug), fields: { event: "signup" }, confirm: "Test the Appx receiver with a sample signup? No sample data will be saved." },
    webhooks: { action: sendSampleEvent.bind(null, slug), fields: { event: "signup", source: "webhook" }, confirm: "Test the webhook receiver with a sample signup? No sample data will be saved." },
    razorpay: { action: saveRazorpay.bind(null, slug), fields: { intent: "test" }, confirm: "Send a signed sample payment through the real Razorpay receiver? It creates a sample student you can delete." },
    email: { action: checkMailConnection.bind(null, slug) },
  };
  return (
    <>
      <section className="card mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3" aria-label="Connection health">
        <div className="min-w-[150px] max-w-md flex-1">
          <div className="mb-1.5 flex items-baseline gap-2 text-[13px]"><b className="text-[18px] font-semibold tabular-nums text-ink">{count("connected")}</b><span className="text-copy">of {status.length} connected</span></div>
          <div className="int-meter" role="img" aria-label={`${count("connected")} connected, ${count("attention")} need attention, ${count("off")} not connected`}>
            {status.map((s) => <span key={s.key} data-state={s.state} />)}
          </div>
        </div>
        <ul className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-copy">
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="connected" />{count("connected")} live</li>
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="attention" />{count("attention")} need attention</li>
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="off" />{count("off")} not connected</li>
        </ul>
        <p className="flex basis-full items-center gap-1.5 text-[12px] text-mute"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />Saved secrets stay encrypted and hidden until you reveal them.</p>
      </section>
      <nav className="seg-tabs" aria-label="Connection status">
        {([["", "All", "All"], ["attention", "Needs attention", "Attention"], ["connected", "Connected", "Live"], ["off", "Not connected", "Off"]] as const).map(([key, label, short]) => <Link key={key} href={`/${slug}/integrations${key ? `?state=${key}` : ""}`} className="seg-tab" aria-label={label} aria-current={state === key ? "page" : undefined}><span className="max-sm:hidden">{label}</span><span className="sm:hidden">{short}</span> · {key ? count(key) : status.length}</Link>)}
      </nav>
      {GROUPS.filter(([key]) => !state || key === state).map(([state, title]) => {
        const items = status.filter((s) => s.state === state);
        if (!items.length) return null;
        return (
          <section key={state} className="mb-4" aria-labelledby={`int-${state}`}>
            <h2 id={`int-${state}`} className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">{title} <span className="rounded-md bg-bar px-1.5 text-xs text-copy tabular-nums">{items.length}</span></h2>
            <div className="int-grid grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
              {items.map((s) => <IntCard key={s.key} slug={slug} s={s} test={s.state === "off" ? undefined : test[s.key]} />)}
            </div>
          </section>
        );
      })}
    </>
  );
}

function IntCard({ slug, s, test }: { slug: string; s: IntStatus; test?: { action: Parameters<typeof ActionButton>[0]["action"]; fields?: Record<string, string>; confirm?: string } }) {
  const i = INTEGRATIONS[s.key], I = i.icon, href = `/${slug}/integrations/${i.path}`;
  return (
    <article className="int-card card flex min-w-0 flex-col gap-2.5 p-3 transition-colors hover:border-field">
      <div className="flex flex-wrap items-center gap-2.5">
        <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-[10px] [&>svg]:size-[19px] ${TONE[i.tone]}`}><I /></span>
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-ink"><Link href={href} className="hover:text-brand focus-visible:text-brand">{i.label}</Link></h3>
        <Badge tone={s.state === "connected" ? "green" : s.state === "attention" ? "amber" : "gray"}>{PILL[s.state]}</Badge>
      </div>
      <p className="text-[13px] leading-5 text-copy [overflow-wrap:anywhere]">{s.state === "off" ? i.desc : s.detail}</p>
      <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 border-t border-line pt-3">
        <span className="mr-auto"><IntegrationGuide k={s.key} label={i.label} href={href} compact /></span>
        {test && <ActionButton action={test.action} fields={test.fields} confirm={test.confirm} className="btn btn-sm" title="Runs a real check and shows the result"><FlaskConical className="h-3.5 w-3.5" />Test</ActionButton>}
        <Link href={href} className={s.state === "off" ? "btn btn-sm btn-primary" : "btn btn-sm"}>{s.state === "off" ? "Connect" : s.state === "attention" ? "Fix it" : "Manage"}<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
    </article>
  );
}
