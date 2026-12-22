import Link from "@/components/panel-link";
import { BarChart3, Bot, Crosshair, Filter, Inbox, LayoutTemplate, Mail, Megaphone, Palette, PieChart, Radio, Settings2, Smartphone, ToggleRight, TriangleAlert, Workflow } from "@/components/ico";
import type { Perm } from "@/lib/perm";
import { LinkSpinner } from "@/components/client";

type Tab = [key: string, href: string, label: string, icon: typeof Mail, perm: Perm];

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

/** Automation destinations share the same navigation strip as campaign pages. */
export const AUTOMATION_TABS: Tab[] = [
  ["workflows", "/automations", "Workflows", Workflow, "automations.manage"],
  ["insights", "/automations?view=insights", "Insights", PieChart, "automations.manage"],
  ["app", "/appx-marketing", "From your app", Smartphone, "campaigns.manage"],
  ["switches", "/email-automation", "Email switches", ToggleRight, "automations.manage"],
  ["runs", "/automations?tab=runs", "Runs", Bot, "automations.manage"],
  ["failed", "/automations?tab=failed", "Failed jobs", TriangleAlert, "automations.manage"],
];

const PLACES: [key: string, href: string, label: string, icon: typeof Mail, perm: Perm][] = [
  ["live", "/emails", "Live dashboard", Radio, "campaigns.manage"],
  ["reports", "/reports", "Reports", BarChart3, "reports.view"],
  ["campaigns", "/campaigns", "Campaigns", Megaphone, "campaigns.manage"],
  ["log", "/emails?tab=log", "Email logs", Inbox, "campaigns.manage"],
  ["settings", "/emails?tab=settings", "Settings", Settings2, "campaigns.manage"],
];

export function EmailNav({ slug, section, current, can, note, hrefs }: { slug: string; section: keyof typeof EMAIL_SECTIONS | "live" | "log"; current?: string; can: (p: Perm) => boolean; note?: Record<string, string>; hrefs?: Record<string, string> }) {
  const places = PLACES.flatMap(([key, href, label, Icon, perm]): [string, string, string, typeof Mail][] =>
    can(perm) ? [[key, href, label, Icon]] : key === "campaigns" && can("automations.manage") ? [[key, "/automations", label, Icon]] : []);
  const tabs = section === "live" || section === "log" ? [] : (EMAIL_SECTIONS[section] as Tab[]).filter(([, , , , perm]) => can(perm));
  const isAutomation = section === "campaigns" && AUTOMATION_TABS.some(([key]) => key === current);
  const automationTabs = isAutomation ? AUTOMATION_TABS.filter(([, , , , perm]) => can(perm)) : [];

  return (
    <nav className="email-nav" aria-label="Email Marketing navigation">
      {places.length > 1 && (
        <div className="email-nav__primary" aria-label="Email sections">
          {places.map(([key, href, label, Icon]) => (
            <Link key={key} href={`/${slug}${href}`} aria-current={key === section ? "page" : undefined} className="email-nav__place">
              <Icon aria-hidden />{label}<LinkSpinner />
            </Link>
          ))}
        </div>
      )}
      {(tabs.length > 1 || automationTabs.length > 0) && (
        <div className="email-nav__context" aria-label={isAutomation ? "Campaign and automation pages" : `Email ${section} pages`}>
          <div className="email-nav__links">
            {tabs.map(([key, href, label, Icon]) => {
              const selected = isAutomation ? key === "automations" : key === current;
              return <Link key={key} href={`/${slug}${hrefs?.[key] ?? href}`} aria-current={selected ? "page" : undefined} className="email-nav__link" data-parent={selected && isAutomation ? "true" : undefined}><Icon aria-hidden />{label}<LinkSpinner /></Link>;
            })}
            {automationTabs.length > 0 && <span className="email-nav__divider" aria-hidden />}
            {automationTabs.map(([key, href, label, Icon]) => (
              <Link key={key} href={`/${slug}${hrefs?.[key] ?? href}`} aria-current={key === current ? "page" : undefined} className="email-nav__link"><Icon aria-hidden />{label}{note?.[key] && <span className="email-nav__count">{note[key]}</span>}<LinkSpinner /></Link>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}
