import Link from "next/link";
import { BarChart3, Bot, Crosshair, Filter, Inbox, LayoutTemplate, Mail, Megaphone, Palette, PieChart, Settings2, Smartphone, ToggleRight, TriangleAlert, Workflow } from "lucide-react";
import type { Perm } from "@/lib/perm";
import { LinkSpinner } from "@/components/client";

type Tab = [key: string, href: string, label: string, icon: typeof Mail, perm: Perm];
/**
 * The Email Marketing menu has five places; each one's pages are tabs here, so every email feature is reachable in two clicks.
 * Live dashboard and Email logs are single pages; the others group their pages below.
 */
export const EMAIL_SECTIONS = {
  reports: [
    ["summary", "/emails?tab=overview", "Summary", PieChart, "campaigns.manage"],
    ["performance", "/reports", "Performance", BarChart3, "reports.view"],
    ["conversion", "/reports?tab=conversion", "Enquiry to enrollment", Filter, "reports.view"],
  ],
  campaigns: [
    ["campaigns", "/campaigns", "Campaigns", Megaphone, "campaigns.manage"],
    ["templates", "/campaigns?tab=templates", "Templates", LayoutTemplate, "campaigns.manage"],
    ["target", "/emails?tab=target", "Who to email", Crosshair, "campaigns.manage"],
    ["workflows", "/automations", "Workflows", Workflow, "automations.manage"],
    ["runs", "/automations?tab=runs", "Automation runs", Bot, "automations.manage"],
    ["failed", "/automations?tab=failed", "Failed jobs", TriangleAlert, "automations.manage"],
    ["switches", "/email-automation", "Automatic email switches", ToggleRight, "automations.manage"],
    ["app", "/appx-marketing", "App automations", Smartphone, "campaigns.manage"],
  ],
  settings: [
    ["delivery", "/emails?tab=settings", "Delivery & daily report", Settings2, "campaigns.manage"],
    ["mailbox", "/integrations/email", "Mailbox & bounces", Inbox, "settings.manage"],
    ["design", "/settings#email-design", "Email design & footer", Palette, "settings.manage"],
  ],
} satisfies Record<string, Tab[]>;

export function EmailNav({ slug, section, current, can, note }: { slug: string; section: keyof typeof EMAIL_SECTIONS; current: string; can: (p: Perm) => boolean; note?: Record<string, string> }) {
  const tabs = (EMAIL_SECTIONS[section] as Tab[]).filter(([, , , , p]) => can(p));
  return (
    <nav className="seg-tabs mb-3" aria-label={`Email ${section}`}>
      {tabs.map(([k, href, label, Icon]) => <Link key={k} href={`/${slug}${href}`} aria-current={k === current ? "page" : undefined} className="seg-tab"><Icon />{label}{note?.[k] ? ` ${note[k]}` : ""}<LinkSpinner /></Link>)}
    </nav>
  );
}
