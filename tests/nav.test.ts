import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ENTRIES, activeHref, navFor } from "../lib/nav.ts";

const hrefs = (g: { items: { href: string }[] }[]) => g.flatMap((x) => x.items.map((i) => i.href));

test("navFor with all perms returns groups in order", () => {
  const groups = navFor(() => true).map((g) => g.group);
  assert.deepEqual(groups, ["Home", "Students", "Messaging", "Insights", "Setup"]);
});

test("navFor drops entries that are not ready", () => {
  const all = hrefs(navFor(() => true));
  for (const h of ["/hot-leads", "/getting-started", "/monitor", "/audience", "/whatsapp", "/smart-analytics", "/sales", "/health"]) assert.ok(!all.includes(h), h);
  assert.ok(all.includes("/customers"));
});

test("NAV_ENTRIES keeps not-ready entries with perm and group", () => {
  const e = NAV_ENTRIES.find((x) => x.href === "/hot-leads");
  assert.ok(e);
  assert.equal(e.perm, "leads.view");
  assert.equal(e.group, "Students");
  assert.equal(e.ready, false);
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
  assert.equal(activeHref("/campaigns/12", NAV_ENTRIES), "/emails");
  assert.equal(activeHref("/leads/import", NAV_ENTRIES), "/leads/import");
  assert.equal(activeHref("/leads", NAV_ENTRIES), "/leads");
  assert.equal(activeHref("/leads/5?x=1", NAV_ENTRIES), "/leads");
  assert.equal(activeHref("/leadsx", NAV_ENTRIES), null);
  assert.equal(activeHref("", NAV_ENTRIES), "");
  assert.equal(activeHref("/", NAV_ENTRIES), "");
  assert.equal(activeHref("/?tab=a", NAV_ENTRIES), "");
  assert.equal(activeHref("/nothing", NAV_ENTRIES), null);
});
