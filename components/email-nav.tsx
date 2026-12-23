import Link from "@/components/panel-link";
import { BarChart3, LayoutTemplate, Mail, Megaphone, Settings2, Workflow } from "@/components/ico";
import type { Perm } from "@/lib/perm";

type Place = [key: string, href: string, label: string, icon: typeof Mail, perm: Perm];
type Page = [key: string, href: string, label: string, perm: Perm];

/** The six places of Email. Their outlines are fetched ahead (never their data), so a tap shows the page at once. Every email page belongs to exactly one, and shows this one menu. */
const PLACES: Place[] = [
  ["home", "/emails", "Sending", Mail, "campaigns.manage"],
  ["campaigns", "/campaigns", "Campaigns", Megaphone, "campaigns.manage"],
  ["automations", "/automations", "Automations", Workflow, "automations.manage"],
  ["templates", "/campaigns?tab=templates", "Templates", LayoutTemplate, "campaigns.manage"],
  ["reports", "/reports", "Reports", BarChart3, "reports.view"],
  ["settings", "/emails?tab=settings", "Settings", Settings2, "campaigns.manage"],
];
/** Pages inside a place. A place with one page shows no second row. */
const PAGES: Record<string, Page[]> = {
  campaigns: [["campaigns", "/campaigns", "All", "campaigns.manage"], ["target", "/emails?tab=target", "Who to email", "campaigns.manage"]],
  automations: [
    ["workflows", "/automations", "All", "automations.manage"],
    ["insights", "/automations?view=insights", "Results", "automations.manage"],
    ["runs", "/automations?tab=runs", "Activity", "automations.manage"],
    ["switches", "/email-automation", "On / off", "automations.manage"],
  ],
  reports: [
    ["performance", "/reports", "Performance", "reports.view"],
    ["log", "/emails?tab=log", "Every email", "campaigns.manage"],
    ["conversion", "/reports?tab=conversion", "Enquiry to sale", "reports.view"],
  ],
  settings: [["delivery", "/emails?tab=settings", "Sending rules", "campaigns.manage"], ["design", "/emails?tab=design", "Design and footer", "settings.manage"]],
};
export type EmailSection = "home" | "campaigns" | "automations" | "templates" | "reports" | "settings";

export function EmailNav({ slug, section, current, can }: { slug: string; section: EmailSection; current?: string; can: (p: Perm) => boolean }) {
  // Someone who can open the email log but not the reports still reaches it: Reports then opens on the log.
  const places = PLACES.flatMap(([key, href, label, Icon, perm]): [string, string, string, typeof Mail][] => {
    if (can(perm)) return [[key, href, label, Icon]];
    const page = (PAGES[key] ?? []).find(([, , , p]) => can(p));
    return page ? [[key, page[1], label, Icon]] : [];
  });
  const pages = (PAGES[section] ?? []).filter(([, , , perm]) => can(perm));
  if (places.length < 2 && pages.length < 2) return null;
  return (
    <nav className="email-nav" aria-label="Email menu">
      {places.length > 1 && (
        <div className="email-nav__primary">
          {places.map(([key, href, label, Icon]) => (
            <Link key={key} prefetch={key === section ? false : null} href={`/${slug}${href}`} aria-current={key === section ? "page" : undefined} className="email-nav__place"><Icon aria-hidden />{label}</Link>
          ))}
        </div>
      )}
      {pages.length > 1 && (
        <div className="email-nav__context">
          <div className="email-nav__links">
            {pages.map(([key, href, label]) => <Link key={key} href={`/${slug}${href}`} aria-current={key === current ? "page" : undefined} className="email-nav__link">{label}</Link>)}
          </div>
        </div>
      )}
    </nav>
  );
}
