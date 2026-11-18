import { test } from "node:test";
import assert from "node:assert/strict";
import { appxStats } from "../lib/appx-map.ts";
import { growthInsights } from "../lib/insights.ts";

const at = (d: string) => new Date(d + "T10:00:00Z");
const ev = (event: string, day: string, kv: Record<string, string>) => ({ event, created_at: at(day), payload: JSON.stringify(kv) });

test("stats group sales by category and month, and flag cancellations for growth", () => {
  const rows = [
    ev("course-published", "2026-10-01", { title: "NDA Foundation", price: "4999", mrp: "9999", category: "Defence" }),
    ev("signup", "2026-10-02", { email: "a@x.in" }),
    ev("purchase", "2026-10-03", { email: "a@x.in", itemName: "NDA Foundation", paymentAmount: "4999", transactionId: "t1" }),
    ev("purchase", "2026-11-03", { email: "b@x.in", itemName: "SSC GD", paymentAmount: "1999", transactionId: "t2" }),
    ev("payment-cancelled", "2026-11-04", { email: "c@x.in", itemName: "NDA Foundation" }),
  ];
  const s = appxStats(rows, { tz: "Asia/Kolkata", categoryOf: { "nda foundation": "Defence" } });
  assert.deepEqual(s.byCategory.map((c) => [c.label, c.revenue, c.buyers]), [["Defence", 4999, 1], ["Uncategorised", 1999, 1]]);
  assert.deepEqual(s.months.map((m) => [m.label, m.net]), [["2026-10", 4999], ["2026-11", 1999]]);
  assert.equal(s.published[0].category, "Defence");
  const only = appxStats(rows, { tz: "Asia/Kolkata", categoryOf: { "nda foundation": "Defence" }, category: "Defence" });
  assert.equal(only.count.purchase, 1);
  const ins = growthInsights(s, { spend: 2000 });
  assert.ok(ins.some((i) => i.area === "Recovery" && i.audience === "cancelled_not_bought"));
  assert.ok(ins.some((i) => i.area === "Ads"));
});
