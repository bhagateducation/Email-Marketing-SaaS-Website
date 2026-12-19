import { test } from "node:test";
import assert from "node:assert/strict";
import { appxStats } from "../lib/appx-map.ts";
import { CORE_APPX_EVENTS, growthInsights, manyLookFewBuy, setupSteps, timeAgo, topCourses } from "../lib/insights.ts";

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

test("manyLookFewBuy: only courses with enough demo students, lowest rate first", () => {
  const rows = [
    { name: "A", demo: 25, bought: 0 },
    { name: "B", demo: 48, bought: 1 },
    { name: "C", demo: 370, bought: 10 },
    { name: "D", demo: 19, bought: 0 }, // under the minimum
    { name: "E", demo: 60, bought: 4 },
  ];
  const out = manyLookFewBuy(rows, 20);
  assert.deepEqual(out.map((r) => r.name), ["A", "B", "C", "E"]);
  assert.deepEqual(out.map((r) => r.rate), [0, 2.1, 2.7, 6.7]);
  assert.deepEqual(manyLookFewBuy([], 20), []);
  assert.deepEqual(manyLookFewBuy([{ name: "Z", demo: 0, bought: 3 }], 0), [{ name: "Z", demo: 0, bought: 3, rate: 0 }]); // no divide by zero
});

test("manyLookFewBuy: same rate, more demo students first; buyers above demo students cap at 100%", () => {
  const out = manyLookFewBuy([{ name: "X", demo: 20, bought: 1 }, { name: "Y", demo: 40, bought: 2 }, { name: "W", demo: 20, bought: 30 }], 20);
  assert.deepEqual(out.map((r) => r.name), ["Y", "X", "W"]);
  assert.equal(out[2].rate, 100);
});

test("topCourses: sorted by the key, ties by name, top N, bar share of the first", () => {
  const rows = [{ name: "b", sales: 2, revenue: 100 }, { name: "a", sales: 2, revenue: 300 }, { name: "c", sales: 5, revenue: 0 }];
  assert.deepEqual(topCourses(rows, "sales", 2).map((r) => [r.name, r.bar]), [["c", 100], ["a", 40]]);
  assert.deepEqual(topCourses(rows, "revenue", 5).map((r) => r.name), ["a", "b"]); // nothing to rank: 0 revenue is left out
  assert.deepEqual(topCourses([], "sales", 5), []);
});

test("timeAgo: short words for recent times", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(timeAgo(new Date(+now - 20e3), now), "just now");
  assert.equal(timeAgo(new Date(+now + 5e3), now), "just now");
  assert.equal(timeAgo(new Date(+now - 5 * 60e3), now), "5 min ago");
  assert.equal(timeAgo(new Date(+now - 3 * 3600e3), now), "3 h ago");
  assert.equal(timeAgo(new Date(+now - 2 * 864e5), now), "2 d ago");
});

test("setupSteps: done steps first in order, the first open step is next, the rest to do", () => {
  const steps = setupSteps({ courses: true, appxCore: false, appxEvents: 3, appxTotal: 10, team: false, sender: true, whatsapp: false, page: false, automation: true });
  assert.deepEqual(steps.map((s) => [s.key, s.state]), [
    ["courses", "done"], ["appx", "next"], ["sender", "done"], ["whatsapp", "todo"], ["team", "todo"], ["page", "todo"], ["automation", "done"],
  ]);
  assert.match(steps[1].title, /3 of 10/);
  const all = setupSteps({ courses: true, appxCore: true, appxEvents: 10, appxTotal: 10, team: true, sender: true, whatsapp: true, page: true, automation: true });
  assert.ok(all.every((s) => s.state === "done"));
  assert.equal(setupSteps({ courses: false, appxCore: false, appxEvents: 0, appxTotal: 10, team: false, sender: false, whatsapp: false, page: false, automation: false }).filter((s) => s.state === "next").length, 1);
});

test("setupSteps: Appx is done once the core events arrived, the others are optional", () => {
  const s = setupSteps({ courses: true, appxCore: true, appxEvents: 4, appxTotal: 10, team: true, sender: true, whatsapp: true, page: true, automation: true });
  assert.equal(s.find((x) => x.key === "appx")?.state, "done");
  assert.match(s.find((x) => x.key === "appx")!.title, /4 of 10/);
  assert.deepEqual(CORE_APPX_EVENTS, ["signup", "purchase", "payment-cancelled", "demo-lead"]);
});

test("setupSteps: every step names the permission its link needs", () => {
  const s = setupSteps({ courses: false, appxCore: false, appxEvents: 0, appxTotal: 10, team: false, sender: false, whatsapp: false, page: false, automation: false });
  assert.deepEqual(Object.fromEntries(s.map((x) => [x.key, x.perm])), {
    courses: "courses.manage", appx: "settings.manage", sender: "settings.manage", whatsapp: "settings.manage", team: "team.manage", page: "pages.manage", automation: "automations.manage",
  });
});
