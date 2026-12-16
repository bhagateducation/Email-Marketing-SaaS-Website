import { BarChart3, Bot, Crosshair, Filter, Inbox, LayoutTemplate, Mail, Megaphone, Palette, PieChart, Radio, Settings2, Smartphone, ToggleRight, TriangleAlert, Workflow } from "lucide-react";
import type { Perm } from "@/lib/perm";
import { Tabs, type TabItem } from "@/components/ui";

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
    ["automations", "/automations", "Automations", Workflow, "automations.manage"],
    ["target", "/emails?tab=target", "Audiences", Crosshair, "campaigns.manage"],
  ],
  settings: [
    ["delivery", "/emails?tab=settings", "Delivery & daily report", Settings2, "campaigns.manage"],
    ["design", "/emails?tab=design", "Email design & footer", Palette, "settings.manage"],
  ],
} satisfies Record<string, Tab[]>;

/** Everything automatic lives under one Automations tab; on an automation page its parts take that tab's place in the second row. */
export const AUTOMATION_TABS: Tab[] = [
  ["workflows", "/automations", "Workflows", Workflow, "automations.manage"],
  ["app", "/appx-marketing", "From your app", Smartphone, "campaigns.manage"],
  ["switches", "/email-automation", "On/off by email type", ToggleRight, "automations.manage"],
  ["runs", "/automations?tab=runs", "Runs", Bot, "automations.manage"],
  ["failed", "/automations?tab=failed", "Failed jobs", TriangleAlert, "automations.manage"],
];

/**
 * The five places of Email Marketing, always the first row on every email page (the sidebar has one "Email" item).
 * [key, href, label, icon, permission]; Campaigns opens Automations for someone who only manages automations.
 */
const PLACES: [key: string, href: string, label: string, icon: typeof Mail, perm: Perm][] = [
  ["live", "/emails", "Live dashboard", Radio, "campaigns.manage"],
  ["reports", "/reports", "Reports", BarChart3, "reports.view"],
  ["campaigns", "/campaigns", "Campaigns", Megaphone, "campaigns.manage"],
  ["log", "/emails?tab=log", "Email logs", Inbox, "campaigns.manage"],
  ["settings", "/emails?tab=settings", "Settings", Settings2, "campaigns.manage"],
];

export function EmailNav({ slug, section, current, can, note }: { slug: string; section: keyof typeof EMAIL_SECTIONS | "live" | "log"; current?: string; can: (p: Perm) => boolean; note?: Record<string, string> }) {
  const places = PLACES.flatMap(([k, href, label, Icon, p]): TabItem[] =>
    can(p) ? [{ key: k, href: `/${slug}${href}`, label, icon: Icon }] : k === "campaigns" && can("automations.manage") ? [{ key: k, href: `/${slug}/automations`, label, icon: Icon }] : []);
  // At most two rows: on an automation page the "Automations" tab of the second row opens up into its own parts in place.
  const auto = section === "campaigns" && AUTOMATION_TABS.some(([k]) => k === current);
  const rows = section === "live" || section === "log" ? [] : (EMAIL_SECTIONS[section] as Tab[]).flatMap((t) => (auto && t[0] === "automations" ? AUTOMATION_TABS : [t]));
  const tabs = rows.filter(([, , , , p]) => can(p)).map(([k, href, label, icon]): TabItem => ({ key: k, href: `/${slug}${href}`, label: note?.[k] ? `${label} ${note[k]}` : label, icon }));
  return (
    <div className="mb-4 space-y-2">
      {places.length > 1 && <Tabs label="Email Marketing" active={section} items={places} className="!mb-0" />}
      {tabs.length > 1 && <Tabs size="sm" label={auto ? "Campaigns and automations" : `Email ${section}`} active={current} items={tabs} />}
    </div>
  );
}
