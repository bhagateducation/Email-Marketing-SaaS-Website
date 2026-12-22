import { test } from "node:test";
import assert from "node:assert/strict";
import { NORMALIZE_KEYS, SLIM_EVENTS, appxStats, eventsOff, normalize, parseBody, slimBody } from "../lib/appx-map.ts";

const sq = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
const extras = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`extraField${i}`, `value number ${i} with some longer text so the body is large`]));

const testBody = () => JSON.stringify({
  userName: "Asha Rao", userEmail: "Asha@X.test", userPhone: "9000000001", testTitle: "NDA Mock 12", courseName: "NDA 2027",
  marksObtained: "84.5", totalMarks: "150", submittedAt: "2026-12-20 10:15:00", state: "Bihar", district: "Patna", ...extras(12),
});
const demoBody = () => JSON.stringify({
  data: { customer: { name: "Ravi", email: "ravi@x.test", phone: "9000000002" }, itemName: "Army GD Demo", itemId: "77", isDemo: "true", datetime: "2026-12-21 09:00:00" },
  utm: { source: "meta", medium: "paid" }, ...extras(14),
});
const formBody = () => new URLSearchParams({ NAME: "Meena", Email: "meena@x.test", Mobile: "9000000003", ITEMNAME: "SSB Demo", city: "Delhi", ...extras(10) }).toString();

test("slimBody keeps every key normalize() can read (guards against drift)", () => {
  const known = new Set(NORMALIZE_KEYS.map(sq));
  const literals = [...normalize.toString().matchAll(/"([A-Za-z0-9]+)"/g)].map((m) => m[1]);
  assert.ok(literals.length > 40);
  for (const k of literals) assert.ok(known.has(sq(k)), `normalize reads "${k}" but NORMALIZE_KEYS does not list it`);
});

test("slim body reads back exactly like the full body, and is much smaller", () => {
  for (const [event, raw] of [["test-submitted", testBody()], ["demo-lead", demoBody()], ["demo-lead", formBody()]] as const) {
    const slim = slimBody(raw);
    assert.ok(slim.length < raw.length * 0.6, `${event}: ${slim.length} of ${raw.length}`);
    assert.deepEqual(normalize(parseBody(slim), event), normalize(parseBody(raw), event));
  }
});

test("slimBody leaves small or already slim bodies alone, and is safe to run twice", () => {
  assert.equal(slimBody(""), "");
  assert.equal(slimBody('{"email":"a@x.test"}'), '{"email":"a@x.test"}');
  const once = slimBody(testBody());
  assert.equal(slimBody(once), once);
});

test("analytics are identical from slim and full bodies", () => {
  const rows = (f: (s: string) => string) => [
    { event: "test-submitted", created_at: new Date("2026-12-20T05:00:00Z"), payload: f(testBody()) },
    { event: "demo-lead", created_at: new Date("2026-12-21T05:00:00Z"), payload: f(demoBody()) },
    { event: "demo-lead", created_at: new Date("2026-12-21T06:00:00Z"), payload: f(formBody()) },
    { event: "purchase", created_at: new Date("2026-12-21T07:00:00Z"), payload: JSON.stringify({ email: "asha@x.test", itemName: "NDA 2027", paymentAmount: 499, transactionId: "pay_1" }) },
  ];
  const opt = { tz: "Asia/Kolkata" };
  assert.deepEqual(JSON.parse(JSON.stringify(appxStats(rows(slimBody), opt))), JSON.parse(JSON.stringify(appxStats(rows((s) => s), opt))));
});

test("only the high-volume events are slimmed", () => {
  assert.deepEqual([...SLIM_EVENTS].sort(), ["demo-lead", "test-submitted"]);
});

test("eventsOff reads the saved list and ignores anything unknown or unreadable", () => {
  assert.deepEqual([...eventsOff(JSON.stringify({ off: ["demo-lead", "nope", 5] }))], ["demo-lead"]);
  assert.deepEqual([...eventsOff({ off: ["test-submitted"] })], ["test-submitted"]);
  for (const bad of [null, undefined, "", "{not json", "[]", { off: "demo-lead" }, { token: "x" }]) assert.equal(eventsOff(bad).size, 0);
});
