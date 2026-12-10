import Link from "next/link";
import { Bot, CreditCard, Mail, Plug, Target, Unplug, Webhook, Infinity as MetaIcon } from "lucide-react";
import { LinkSpinner } from "@/components/client";
import { GoogleAdsLogo, MetaLogo } from "@/components/brand-icons";
import type { IntKey, IntStatus } from "@/lib/integration-status";

export const INTEGRATIONS: Record<IntKey, { label: string; path: string; icon: typeof Mail; tone: string; desc: string }> = {
  appx: { label: "Appx app", path: "appx", icon: Plug, tone: "teal", desc: "Signups, demo leads, purchases, cancelled payments and tests from your Appx app." },
  webhooks: { label: "Webhooks", path: "webhooks", icon: Webhook, tone: "indigo", desc: "Any other tool: forms, payment gateways, CRMs or Zapier send events to your panel." },
  razorpay: { label: "Razorpay", path: "razorpay", icon: CreditCard, tone: "razor", desc: "Payments made through your Razorpay account become sales, failed payments and refunds in the panel." },
  email: { label: "Email sending", path: "email", icon: Mail, tone: "rose", desc: "The mailbox your emails go out from, your From name and domain checks." },
  meta: { label: "Meta Ads", path: "meta", icon: MetaLogo as unknown as typeof Mail, tone: "meta", desc: "Facebook and Instagram ads: live report, pause, start and budget control, sales sent to your Pixel." },
  google: { label: "Google Ads", path: "google", icon: GoogleAdsLogo as unknown as typeof Mail, tone: "gads", desc: "Live Google Ads report with the free API, plus pause, start and budget control." },
  agent: { label: "AI agent", path: "ai-agent", icon: Bot, tone: "violet", desc: "Connect Claude, ChatGPT or another AI agent: it reads your numbers, finds problems and prepares campaign drafts." },
};
export const STATE: Record<IntStatus["state"], [string, string]> = { connected: ["Connected", "green"], attention: ["Needs attention", "red"], off: ["Not connected", "gray"] };

/** Tabs on every integration page: switch between integrations, each with a dot showing if it is connected. */
export function IntegrationsNav({ slug, current, status }: { slug: string; current: IntKey; status: IntStatus[] }) {
  return (
    <nav className="seg-tabs mb-3" aria-label="Integrations">
      <Link href={`/${slug}/integrations`} className="seg-tab"><Unplug />All integrations<LinkSpinner /></Link>
      {(Object.keys(INTEGRATIONS) as IntKey[]).map((k) => {
        const I = INTEGRATIONS[k].icon, st = status.find((x) => x.key === k)?.state ?? "off";
        return (
          <Link key={k} href={`/${slug}/integrations/${INTEGRATIONS[k].path}`} aria-current={current === k ? "page" : undefined} className="seg-tab">
            <I />{INTEGRATIONS[k].label}
            <span className={`h-2 w-2 rounded-full ${st === "connected" ? "bg-emerald-500" : st === "attention" ? "bg-red-500" : "bg-gray-300"}`} title={STATE[st][0]} aria-label={STATE[st][0]} />
            <LinkSpinner />
          </Link>
        );
      })}
    </nav>
  );
}
