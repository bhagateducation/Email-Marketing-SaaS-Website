import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ENTRIES, activeHref, landingHref, navFor } from "../lib/nav.ts";
import { ROLES, type Perm } from "../lib/perm.ts";

const hrefs = (g: { items: { href: string }[] }[]) => g.flatMap((x) => x.items.map((i) => i.href));

test("navFor with all perms returns groups in order", () => {
  const groups = navFor(() => true).map((g) => g.group);
  assert.deepEqual(groups, ["Home", "Students", "Messaging", "Insights", "Setup"]);
});

test("navFor exposes the configured tools without duplicate destinations", () => {
  const all = hrefs(navFor(() => true));
  assert.equal(new Set(all).size, all.length);
  for (const h of ["/onboarding", "/whatsapp", "/campaigns", "/automations"]) assert.ok(all.includes(h), h);
  assert.ok(all.includes("/customers") && all.includes("/hot-leads"));
});

test("Audience, monitor and reports respect permissions", () => {
  const e = NAV_ENTRIES.find((x) => x.href === "/audience");
  assert.ok(e);
  assert.equal(e.perm, "leads.view");
  assert.equal(e.group, "Students");
  const visible = hrefs(navFor(role("viewer")));
  for (const path of ["/monitor", "/audience", "/smart-analytics", "/sales"]) assert.ok(visible.includes(path));
  for (const path of ["/health", "/campaigns", "/automations"]) assert.ok(!visible.includes(path));
  assert.ok(hrefs(navFor(role("owner"))).includes("/health"));
});

test("leads.view role sees student items but no admin items", () => {
  const h = hrefs(navFor((p) => p === "leads.view"));
  assert.ok(h.includes("/customers") && h.includes("/leads"));
  for (const x of ["/sales", "/health", "/whatsapp"]) assert.ok(!h.includes(x));
});

test("empty groups are dropped", () => {
  const g = navFor(() => false);
  assert.ok(g.every((x) => x.items.length > 0));
  assert.deepEqual(g.map((x) => x.group), ["Home"]);
});

test("email stays visible with campaigns.manage or reports.view only", () => {
  assert.ok(hrefs(navFor((p) => p === "reports.view")).includes("/emails"));
  assert.ok(hrefs(navFor((p) => p === "campaigns.manage")).includes("/emails"));
  assert.ok(!hrefs(navFor((p) => p === "leads.view")).includes("/emails"));
});

test("activeHref", () => {
  assert.equal(activeHref("/campaigns/12", NAV_ENTRIES), "/campaigns");
  assert.equal(activeHref("/leads/import", NAV_ENTRIES), "/leads/import");
  assert.equal(activeHref("/leads", NAV_ENTRIES), "/leads");
  assert.equal(activeHref("/leads/5?x=1", NAV_ENTRIES), "/leads");
  assert.equal(activeHref("/leadsx", NAV_ENTRIES), null);
  assert.equal(activeHref("", NAV_ENTRIES), "");
  assert.equal(activeHref("/", NAV_ENTRIES), "");
  assert.equal(activeHref("/?tab=a", NAV_ENTRIES), "");
  assert.equal(activeHref("/nothing", NAV_ENTRIES), null);
});

const role = (r: string) => (p: Perm) => ROLES[r].perms.includes(p);

test("viewer (leads.view + reports.view) sees no manage-only items", () => {
  const h = hrefs(navFor(role("viewer")));
  for (const x of ["/customers", "/leads", "/appx-analytics", "/growth", "/emails"]) assert.ok(h.includes(x), x);
  for (const x of ["/leads/import", "/enrollments", "/offers", "/pages", "/meta-ads", "/ads", "/courses", "/integrations", "/settings", "/team", "/billing", "/storage"]) assert.ok(!h.includes(x), x);
});

test("role without reports.view or leads.view: insight and student items hidden", () => {
  const h = hrefs(navFor((p) => p === "billing.manage"));
  assert.deepEqual(h, ["", "/billing"]);
  // The Billing role also has reports.view: it sees insights but still no student pages.
  const b = hrefs(navFor(role("billing")));
  for (const x of ["/customers", "/leads", "/enrollments"]) assert.ok(!b.includes(x), x);
  const none = hrefs(navFor((p) => p === "billing.manage" || p === "campaigns.manage"));
  for (const x of ["/customers", "/leads", "/appx-analytics", "/growth", "/enrollments"]) assert.ok(!none.includes(x), x);
});

test("scholarship reviewer keeps Offers, landing on the review tab", () => {
  const groups = navFor(role("admissions"));
  const offers = groups.flatMap((g) => g.items).find((e) => e.href === "/offers");
  assert.ok(offers);
  assert.equal(landingHref(offers, role("admissions")), "/offers?tab=scholarships");
  assert.equal(landingHref(offers, role("marketing")), "/offers");
});

test("Email lands on the part the person can open", () => {
  const email = NAV_ENTRIES.find((e) => e.href === "/emails")!;
  assert.equal(landingHref(email, () => true), "/emails");
  assert.equal(landingHref(email, role("viewer")), "/reports");
  assert.equal(landingHref(email, (p) => p === "automations.manage"), "/automations");
  assert.ok(hrefs(navFor((p) => p === "automations.manage")).includes("/emails"));
  assert.equal(activeHref("/reports", [{ href: "/reports", match: ["/emails", ...(email.match ?? [])] }]), "/reports");
  assert.equal(activeHref("/reports/3", [{ href: "/reports", match: ["/emails", ...(email.match ?? [])] }]), "/reports");
});
