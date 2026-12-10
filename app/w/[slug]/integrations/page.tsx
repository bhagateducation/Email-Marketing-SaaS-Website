import Link from "next/link";
import { ArrowRight, CircleCheck, Plug as PlugIcon } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { INTEGRATIONS, STATE } from "@/components/integrations-nav";
import { HELP } from "@/components/help";
import { MetaMono } from "@/components/brand-icons";

export const metadata = { title: "Integrations" };

const TONE: Record<string, string> = { teal: "bg-teal-600", indigo: "bg-slate-700", rose: "bg-rose-600", sky: "bg-sky-600", emerald: "bg-emerald-600", meta: "bg-[#0866FF]", razor: "bg-[#0C2451]", violet: "bg-violet-600", gads: "bg-white ring-1 ring-gray-200" };

export default async function Integrations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const status = await integrationStatus(ctx.ws);
  const on = status.filter((s) => s.state === "connected").length, bad = status.filter((s) => s.state === "attention").length;
  return (
    <>
      <PageHeader info={HELP.integrations} icon={<PlugIcon />} tone="teal" title="Integrations" desc="Everything your panel connects to, in one place. Open one to set it up or fix it." />
      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat icon={<CircleCheck />} tone="green" label="Connected" value={`${on} of ${status.length}`} />
        <Stat icon={<PlugIcon />} tone="blue" label="Not connected" value={String(status.filter((s) => s.state === "off").length)} />
        <Stat icon={<PlugIcon />} tone="red" label="Need attention" value={String(bad)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {status.map((s) => {
          const i = INTEGRATIONS[s.key], I = i.icon, [label, tone] = STATE[s.state];
          return (
            <Link key={s.key} href={`/${slug}/integrations/${i.path}`} className="card group flex flex-col gap-3 p-4 transition hover:shadow-md">
              <div className="flex items-center gap-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-soft [&>svg]:h-[22px] [&>svg]:w-[22px] ${TONE[i.tone]}`}>{s.key === "meta" ? <MetaMono /> : <I />}</span>
                <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold text-ink">{i.label}</div><Badge tone={tone}>{label}</Badge></div>
              </div>
              <p className="text-[12.5px] leading-relaxed text-copy">{i.desc}</p>
              <p className="mt-auto text-[12px] text-mute" aria-label="Connection status">{s.detail}</p>
              <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand">{s.state === "off" ? "Connect" : "Manage"}<ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
