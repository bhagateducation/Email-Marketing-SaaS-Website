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
  const ins = growthInsights(s, { goal: 10000, monthNet: 1999, dayOfMonth: 10, daysInMonth: 30 });
  assert.ok(ins.some((i) => i.area === "Recovery" && i.audience === "cancelled_not_bought"));
  assert.ok(ins.some((i) => i.area === "Goal" && i.tone === "orange"));
});

import { readMailPrefs } from "../lib/pure.ts";
test("mail prefs default to no reserve and no daily report, and reject bad times", () => {
  assert.deepEqual(readMailPrefs(null), { reserve: 0, daily: { on: false, time: "20:00", to: "" }, last: undefined });
  const p = readMailPrefs(JSON.stringify({ reserve: "250", daily: { on: true, time: "25:00", to: "a@x.in" }, last: "2026-11-18" }));
  assert.equal(p.reserve, 250); assert.equal(p.daily.time, "20:00"); assert.equal(p.daily.on, true); assert.equal(p.last, "2026-11-18");
});

import { guessCategory } from "../lib/insights.ts";
test("course names are grouped into exam categories", () => {
  assert.equal(guessCategory("Army GD/TDN/WMP Foundation Batch - 2027"), "Army");
  assert.equal(guessCategory("Navy Medical Assistant Foundation Batch -2027"), "Navy");
  assert.equal(guessCategory("Agniveer Air Force X Group"), "Agniveer");
  assert.equal(guessCategory("Spoken English"), "");
});

test("win-back counts each student once and drops students who bought", () => {
  const s = appxStats([
    ev("signup", "2026-11-01", { email: "a@x.in" }),
    ev("payment-cancelled", "2026-11-02", { email: "A@x.in", itemName: "NDA" }),
    ev("payment-cancelled", "2026-11-03", { email: "a@x.in", itemName: "NDA" }),
    ev("signup", "2026-11-01", { email: "b@x.in" }),
    ev("payment-cancelled", "2026-11-02", { email: "b@x.in", itemName: "NDA" }),
    ev("purchase", "2026-11-04", { email: "b@x.in", itemName: "NDA", paymentAmount: "999", transactionId: "t9" }),
  ], { tz: "Asia/Kolkata" });
  assert.equal(s.winBack, 1);
});

test("top scorers keep each student's best 70%+ score and drop buyers", () => {
  const t = (email: string, day: string, marks: string) => ev("test-submitted", day, { userEmail: email, testTitle: "Mock 1", marksObtained: marks, totalMarks: "100" });
  const s = appxStats([t("a@x.in", "2026-11-01", "90"), t("a@x.in", "2026-11-02", "60"), t("b@x.in", "2026-11-01", "75"), t("c@x.in", "2026-11-01", "40"),
    t("d@x.in", "2026-11-01", "95"), ev("purchase", "2026-11-03", { email: "d@x.in", itemName: "NDA", paymentAmount: "999", transactionId: "t1" })], { tz: "Asia/Kolkata" });
  assert.deepEqual(s.topScorers.map((x) => [x.email, x.pct]), [["a@x.in", 90], ["b@x.in", 75]]);
});
