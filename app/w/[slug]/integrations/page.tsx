import Link from "next/link";
import { ArrowRight, FlaskConical, Plug as PlugIcon, ShieldCheck } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { integrationStatus, type IntKey, type IntState, type IntStatus } from "@/lib/integration-status";
import { PageHeader } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { INTEGRATIONS } from "@/components/integrations-nav";
import { HELP } from "@/components/help";
import { MetaMono } from "@/components/brand-icons";
import { IntegrationGuide } from "@/components/integration-guide";
import { checkMailConnection, saveRazorpay, sendSampleEvent } from "@/app/actions/account";

export const metadata = { title: "Integrations" };

const TONE: Record<string, string> = { teal: "bg-teal-600", indigo: "bg-slate-700", rose: "bg-rose-600", sky: "bg-sky-600", emerald: "bg-emerald-600", meta: "bg-[#0866FF]", razor: "bg-[#0C2451]", violet: "bg-violet-600", gads: "bg-white ring-1 ring-gray-200" };
// Attention first (something is broken), then what works, then what is still to set up. Order inside a group stays fixed.
const GROUPS: [IntState, string][] = [["attention", "Needs attention"], ["connected", "Connected"], ["off", "Available to connect"]];
const PILL: Record<IntState, string> = { connected: "Live", attention: "Needs attention", off: "Not connected" };

export default async function Integrations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const status = await integrationStatus(ctx.ws);
  const count = (s: IntState) => status.filter((x) => x.state === s).length;
  // A quick test for each integration that has one: it runs the real receiver or login, never a fake check.
  const test: Partial<Record<IntKey, { action: Parameters<typeof ActionButton>[0]["action"]; fields?: Record<string, string>; confirm?: string }>> = {
    appx: { action: sendSampleEvent.bind(null, slug), fields: { event: "signup" }, confirm: "Send a sample signup through the real Appx receiver? It creates a sample lead you can delete." },
    webhooks: { action: sendSampleEvent.bind(null, slug), fields: { event: "signup", source: "webhook" }, confirm: "Send a sample signup through the real webhook receiver? It creates a sample lead you can delete." },
    razorpay: { action: saveRazorpay.bind(null, slug), fields: { intent: "test" }, confirm: "Send a signed sample payment through the real Razorpay receiver? It creates a sample student you can delete." },
    email: { action: checkMailConnection.bind(null, slug) },
  };
  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Integrations" desc="Everything your panel connects to. Open one to set it up, test it or fix it." />
      <section className="card mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3" aria-label="Connection health">
        <div className="min-w-[180px] flex-1">
          <div className="mb-1.5 flex items-baseline gap-2 text-[13px]"><b className="text-[18px] font-semibold tabular-nums text-ink">{count("connected")}</b><span className="text-copy">of {status.length} connected</span></div>
          <div className="int-meter" role="img" aria-label={`${count("connected")} connected, ${count("attention")} need attention, ${count("off")} not connected`}>
            {status.map((s) => <span key={s.key} data-state={s.state} />)}
          </div>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-copy">
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="connected" />{count("connected")} live</li>
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="attention" />{count("attention")} need attention</li>
          <li className="flex items-center gap-1.5"><span className="int-dot" data-state="off" />{count("off")} not connected</li>
        </ul>
        <p className="flex basis-full items-center gap-1.5 text-[12px] text-mute"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />Secrets are stored encrypted and stay hidden on screen until you press Show. Every receiver checks its secret or signature.</p>
      </section>
      {GROUPS.map(([state, title]) => {
        const items = status.filter((s) => s.state === state);
        if (!items.length) return null;
        return (
          <section key={state} className="mb-4" aria-labelledby={`int-${state}`}>
            <h2 id={`int-${state}`} className="mb-2 font-sans text-[11.5px] font-semibold uppercase tracking-wide text-mute">{title} <span className="tabular-nums">· {items.length}</span></h2>
            <div className="stagger grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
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
    <article className="int-card card" data-state={s.state}>
      <div className="flex items-start gap-3">
        <span className="int-link" aria-hidden>
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-soft [&>svg]:h-5 [&>svg]:w-5 ${TONE[i.tone]}`}>{s.key === "meta" ? <MetaMono /> : <I />}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="break-words text-[14.5px] font-semibold text-ink"><Link href={href} className="hover:text-brand focus-visible:text-brand">{i.label}</Link></h3>
            <span className="int-pill" data-state={s.state}><span className="int-dot" data-state={s.state} aria-hidden />{PILL[s.state]}</span>
          </div>
          <p className="mt-0.5 break-words text-[12.5px] leading-snug text-copy">{s.state === "off" ? i.desc : s.detail}</p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-end gap-1.5 pt-2.5">
        <span className="mr-auto"><IntegrationGuide k={s.key} label={i.label} href={href} compact /></span>
        {test && <ActionButton action={test.action} fields={test.fields} confirm={test.confirm} className="btn btn-sm" title="Runs a real check and shows the result"><FlaskConical className="h-3.5 w-3.5" />Test</ActionButton>}
        <Link href={href} className={s.state === "off" ? "btn btn-sm btn-primary" : "btn btn-sm"}>{s.state === "off" ? "Connect" : s.state === "attention" ? "Fix it" : "Manage"}<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
    </article>
  );
}
