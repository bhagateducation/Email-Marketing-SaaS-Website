export const PERMS = {
  "leads.view": "View leads", "leads.edit": "Add, edit and import leads", "leads.export": "Export leads",
  "courses.manage": "Manage courses and batches", "pages.manage": "Manage landing pages",
  "campaigns.manage": "Create campaigns and templates", "campaigns.send": "Send and schedule campaigns",
  "automations.manage": "Manage automations", "offers.manage": "Manage offers", "scholarships.review": "Review scholarship applications",
  "enrollments.manage": "Record enrollments", "reports.view": "View reports", "team.manage": "Manage team and roles",
  "billing.manage": "Manage billing", "settings.manage": "Manage settings",
} as const;
export type Perm = keyof typeof PERMS;
const ALL = Object.keys(PERMS) as Perm[];
const VIEW: Perm[] = ["leads.view", "reports.view"];

export const ROLES: Record<string, { label: string; perms: Perm[] }> = {
  owner: { label: "Institute Owner", perms: ALL },
  admin: { label: "Admin", perms: ALL.filter((p) => p !== "billing.manage") },
  admissions: { label: "Admissions", perms: ["leads.view", "leads.edit", "enrollments.manage", "scholarships.review", "reports.view"] },
  marketing: { label: "Marketing", perms: ["leads.view", "pages.manage", "campaigns.manage", "campaigns.send", "automations.manage", "offers.manage", "reports.view"] },
  billing: { label: "Billing", perms: ["billing.manage", "reports.view"] },
  viewer: { label: "Viewer", perms: VIEW },
  custom: { label: "Custom group", perms: [] },
};

export const PLATFORM_PERMS = {
  "clients.view": "View clients and usage", "clients.manage": "Onboard, suspend, reactivate, override access",
  "billing.manage": "Subscriptions, invoices, trials, coupons", "plans.manage": "Manage plan catalog",
  "support.view": "Open a scoped support view", "support.edit": "Edit client data in support view", "exports.run": "Export client data",
  "audit.view": "View audit logs", "staff.manage": "Manage platform staff", "site.manage": "Demo requests and site settings",
} as const;
export type PlatformPerm = keyof typeof PLATFORM_PERMS;
export const ALL_PLATFORM = Object.keys(PLATFORM_PERMS) as PlatformPerm[];

// What a platform staff member may do inside a client workspace during a support session.
export function supportPerms(pp: string[]): Perm[] {
  const out = new Set<Perm>();
  if (pp.includes("support.view")) VIEW.forEach((p) => out.add(p));
  if (pp.includes("support.edit")) ALL.filter((p) => !["billing.manage", "team.manage", "leads.export"].includes(p)).forEach((p) => out.add(p));
  if (pp.includes("exports.run")) out.add("leads.export");
  return [...out];
}

export const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Dhaka", "Asia/Kathmandu", "Asia/Colombo", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];
