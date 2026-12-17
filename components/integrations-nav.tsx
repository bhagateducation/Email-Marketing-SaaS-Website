import Link from "@/components/panel-link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { Bot, CreditCard, Mail, Plug, LayoutGrid, Webhook } from "lucide-react";
import { LinkSpinner } from "@/components/client";
import { GoogleAdsLogo, MetaLogo } from "@/components/brand-icons";
import type { IntKey, IntStatus } from "@/lib/integration-status";

export const INTEGRATIONS: Record<IntKey, { label: string; path: string; icon: typeof Mail; tone: string; desc: string }> = {
  appx: { label: "Appx app", path: "appx", icon: Plug, tone: "teal", desc: "Sync signups, purchases, class activity and test scores." },
  webhooks: { label: "Webhooks", path: "webhooks", icon: Webhook, tone: "indigo", desc: "Receive events from forms, payment tools, Zapier or your CRM." },
  razorpay: { label: "Razorpay", path: "razorpay", icon: CreditCard, tone: "razor", desc: "Record payments, failed checkouts and refunds." },
  email: { label: "Email sending", path: "email", icon: Mail, tone: "rose", desc: "Set up your mailbox, sender details and domain checks." },
  meta: { label: "Meta Ads", path: "meta", icon: MetaLogo as unknown as typeof Mail, tone: "meta", desc: "Review ad performance and manage Facebook and Instagram budgets." },
  google: { label: "Google Ads", path: "google", icon: GoogleAdsLogo as unknown as typeof Mail, tone: "gads", desc: "Track search campaigns, review keywords and adjust budgets." },
  agent: { label: "AI agent", path: "ai-agent", icon: Bot, tone: "violet", desc: "Let Claude or ChatGPT review metrics and prepare campaign drafts." },
};
export const STATE: Record<IntStatus["state"], [string, string]> = { connected: ["Connected", "green"], attention: ["Needs attention", "red"], off: ["Not connected", "gray"] };

/** Tabs on every integration page: switch between integrations, each with a dot showing if it is connected. */
export function IntegrationsNav({ slug, current, status }: { slug: string; current: IntKey; status: IntStatus[] }) {
  return (
    <nav className="seg-tabs mb-3 [scroll-padding-inline:4px]" aria-label="Integrations">
      <Link href={`/${slug}/integrations`} className="seg-tab"><LayoutGrid />All integrations<LinkSpinner /></Link>
      {(Object.keys(INTEGRATIONS) as IntKey[]).map((k) => {
        const I = INTEGRATIONS[k].icon, st = status.find((x) => x.key === k)?.state ?? "off";
        return (
          <Link key={k} href={`/${slug}/integrations/${INTEGRATIONS[k].path}`} aria-current={current === k ? "page" : undefined} className="seg-tab">
            <I />{INTEGRATIONS[k].label}
            <span className={`size-1.5 shrink-0 rounded-full ${st === "connected" ? "bg-teal-500" : st === "attention" ? "bg-red-500" : "bg-field"}`} title={STATE[st][0]} aria-label={STATE[st][0]} />
            <LinkSpinner />
          </Link>
        );
      })}
    </nav>
  );
}

/** Keep status and account actions in one place across all providers. */
export function ConnectionBar({ item, children }: { item: IntStatus; children?: ReactNode }) {
  const [label, tone] = STATE[item.state];
  return (
    <section aria-label="Connection status" className="card mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Badge tone={tone}>{label}</Badge>
      <p className="min-w-0 flex-[1_1_15rem] text-[13px] text-copy [overflow-wrap:anywhere]">{item.detail}</p>
      {children}
    </section>
  );
}
