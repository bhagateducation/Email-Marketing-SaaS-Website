// Pure navigation model for the workspace shell (no DB / Next / React imports so node --test can load it).
import type { Perm } from "./perm.ts";

export type NavGroup = "Home" | "Students" | "Messaging" | "Insights" | "Setup";
export type NavEntry = {
  href: string; // relative to /<slug>; "" is the overview
  label: string;
  icon: string; // lucide icon name, mapped to a component by the client shell
  perm: Perm | null; // null = always visible
  group: NavGroup;
  anyOf?: Perm[]; // when set, at least one of these must also be held
  match?: string[]; // extra path prefixes that keep this item highlighted
  ready?: boolean; // default true; false hides the entry until its page exists
};

export const GROUPS: NavGroup[] = ["Home", "Students", "Messaging", "Insights", "Setup"];

export const NAV_ENTRIES: NavEntry[] = [
  { href: "", label: "Overview", icon: "LayoutDashboard", perm: null, group: "Home" },
  { href: "/monitor", label: "Live monitor", icon: "Activity", perm: "leads.view", group: "Home" },

  { href: "/customers", label: "Students", icon: "Contact", perm: "leads.view", group: "Students" },
  { href: "/hot-leads", label: "Hot leads", icon: "Flame", perm: "leads.view", group: "Students" },
  { href: "/audience", label: "Audience", icon: "Users", perm: "leads.view", group: "Students" },
  { href: "/leads", label: "Leads & follow-up", icon: "PhoneCall", perm: "leads.view", group: "Students" },
  { href: "/enrollments", label: "Enrollments", icon: "GraduationCap", perm: "enrollments.manage", group: "Students" },
  { href: "/leads/import", label: "Import", icon: "Upload", perm: "leads.edit", group: "Students" },

  // Email is visible to anyone who can run campaigns, view reports or manage automations; landingHref() opens the part they can use.
  { href: "/emails", label: "Email", icon: "Mail", perm: null, anyOf: ["campaigns.manage", "reports.view", "automations.manage"], group: "Messaging", match: ["/reports"] },
  { href: "/campaigns", label: "Campaigns", icon: "Megaphone", perm: "campaigns.manage", group: "Messaging" },
  { href: "/automations", label: "Rules & workflows", icon: "Workflow", perm: "automations.manage", group: "Messaging", match: ["/email-automation"] },
  { href: "/appx-marketing", label: "App campaigns", icon: "Smartphone", perm: "campaigns.manage", group: "Messaging" },
  { href: "/whatsapp", label: "WhatsApp", icon: "MessageCircle", perm: "campaigns.manage", group: "Messaging" },
  // Scholarship reviewers without offers.manage still need the Offers page (its scholarship tab).
  { href: "/offers", label: "Offers", icon: "Tag", perm: null, anyOf: ["offers.manage", "scholarships.review"], group: "Messaging" },
  { href: "/pages", label: "Landing pages", icon: "LayoutTemplate", perm: "pages.manage", group: "Messaging" },

  { href: "/appx-analytics", label: "Analytics", icon: "ChartPie", perm: "reports.view", group: "Insights" },
  { href: "/smart-analytics", label: "Smart analytics", icon: "ChartNoAxesCombined", perm: "reports.view", group: "Insights" },
  { href: "/sales", label: "Sales", icon: "BadgeIndianRupee", perm: "reports.view", group: "Insights" },
  { href: "/growth", label: "Growth plan", icon: "TrendingUp", perm: "reports.view", group: "Insights" },
  { href: "/meta-ads", label: "Meta Ads", icon: "MetaLogo", perm: "settings.manage", group: "Insights" },
  { href: "/google-ads", label: "Google Ads", icon: "GoogleAdsLogo", perm: "settings.manage", group: "Insights" },
  { href: "/ads", label: "Ad spend & ROI", icon: "Wallet", perm: "settings.manage", group: "Insights" },

  { href: "/courses", label: "Courses", icon: "BookOpen", perm: "courses.manage", group: "Setup" },
  { href: "/integrations", label: "Integrations", icon: "Plug", perm: "settings.manage", group: "Setup" },
  { href: "/settings", label: "Settings", icon: "Settings", perm: "settings.manage", group: "Setup" },
  { href: "/team", label: "Team", icon: "UsersRound", perm: "team.manage", group: "Setup" },
  { href: "/billing", label: "Billing", icon: "CreditCard", perm: "billing.manage", group: "Setup" },
  { href: "/storage", label: "Storage", icon: "Database", perm: "settings.manage", group: "Setup" },
  { href: "/onboarding", label: "Setup guide", icon: "Rocket", perm: "settings.manage", group: "Setup" },
  { href: "/health", label: "Health", icon: "HeartPulse", perm: "settings.manage", group: "Setup" },
];

export function navFor(can: (p: Perm) => boolean): { group: string; items: NavEntry[] }[] {
  return GROUPS.map((group) => ({
    group,
    items: NAV_ENTRIES.filter((e) => e.group === group && !(e.href === "/automations" && !can("campaigns.manage") && !can("reports.view")) && e.ready !== false && (e.perm === null || can(e.perm)) && (!e.anyOf || e.anyOf.some(can))),
  })).filter((g) => g.items.length > 0);
}

// Where an entry's link lands for this person: a section they can open only part of opens on that part
// (Email without campaigns.manage opens its reports or automations; Offers for a scholarship reviewer opens the review tab).
export function landingHref(e: Pick<NavEntry, "href">, can: (p: Perm) => boolean): string {
  if (e.href === "/emails" && !can("campaigns.manage")) return can("reports.view") ? "/reports" : "/automations";
  if (e.href === "/offers" && !can("offers.manage")) return "/offers?tab=scholarships";
  return e.href;
}

function segs(p: string): string[] {
  return p.split(/[?#]/)[0].split("/").filter(Boolean);
}

function prefixLen(path: string[], base: string): number {
  const b = segs(base);
  if (b.length === 0 || b.length > path.length) return 0;
  return b.every((s, i) => path[i] === s) ? b.length : 0;
}

// Returns the href of the entry whose href (or match prefix) is the longest segment-wise prefix of `path`.
// `path` is relative to the workspace and may carry a query string.
export function activeHref(path: string, entries: Pick<NavEntry, "href" | "match">[]): string | null {
  const p = segs(path);
  if (p.length === 0) return entries.some((e) => e.href === "") ? "" : null;
  let best: string | null = null, bestLen = 0;
  for (const e of entries) {
    for (const base of [e.href, ...(e.match ?? [])]) {
      const n = prefixLen(p, base);
      if (n > bestLen) { best = e.href; bestLen = n; }
    }
  }
  return best;
}
