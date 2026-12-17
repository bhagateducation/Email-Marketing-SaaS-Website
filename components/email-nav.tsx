import Link from "@/components/panel-link";
import { BarChart3, Bot, Crosshair, Filter, Inbox, LayoutTemplate, Mail, Megaphone, Palette, PieChart, Radio, Settings2, Smartphone, ToggleRight, TriangleAlert, Workflow } from "lucide-react";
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
    ["automations", "/automations", "Automations", Workflow, "automations.manage"],
    ["target", "/emails?tab=target", "Audiences", Crosshair, "campaigns.manage"],
  ],
  settings: [
    ["delivery", "/emails?tab=settings", "Delivery & daily report", Settings2, "campaigns.manage"],
    ["design", "/emails?tab=design", "Email design & footer", Palette, "settings.manage"],
  ],
} satisfies Record<string, Tab[]>;

/** Everything automatic lives under one Automations tab; its parts are a second, smaller row. */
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
  const places = PLACES.flatMap(([k, href, label, Icon, p]): [string, string, string, typeof Mail][] =>
    can(p) ? [[k, href, label, Icon]] : k === "campaigns" && can("automations.manage") ? [[k, "/automations", label, Icon]] : []);
  const tabs = section === "live" || section === "log" ? [] : (EMAIL_SECTIONS[section] as Tab[]).filter(([, , , , p]) => can(p));
  const auto = section === "campaigns" && AUTOMATION_TABS.some(([k]) => k === current);
  const sub = auto ? AUTOMATION_TABS.filter(([, , , , p]) => can(p)) : [];
  return (
    <div className="mb-4 space-y-2">
      {places.length > 1 && (
        <nav className="seg-tabs !mb-0" aria-label="Email Marketing">
          {places.map(([k, href, label, Icon]) => <Link key={k} href={`/${slug}${href}`} aria-current={k === section ? "page" : undefined} className="seg-tab"><Icon />{label}<LinkSpinner /></Link>)}
        </nav>
      )}
      {tabs.length > 1 && (
        <nav className="sub-pills" aria-label={`Email ${section}`}>
          {tabs.map(([k, href, label, Icon]) => <Link key={k} href={`/${slug}${href}`} aria-current={k === (auto ? "automations" : current) ? "page" : undefined} className="sub-pill"><Icon aria-hidden />{label}{note?.[k] ? ` ${note[k]}` : ""}<LinkSpinner /></Link>)}
        </nav>
      )}
      {sub.length > 0 && (
        <nav className="sub-pills" aria-label="Automations">
          {sub.map(([k, href, label, Icon]) => <Link key={k} href={`/${slug}${href}`} aria-current={k === current ? "page" : undefined} className="sub-pill"><Icon aria-hidden />{label}{note?.[k] ? ` ${note[k]}` : ""}<LinkSpinner /></Link>)}
        </nav>
      )}
    </div>
  );
}
