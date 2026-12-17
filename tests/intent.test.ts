import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WEIGHTS, HOT_MIN, heatWord, parseWeights, scoreFor, scoresByCourse } from "../lib/intent.ts";

const now = new Date("2026-12-16T12:00:00Z");
const daysAgo = (d: number) => new Date(+now - d * 864e5);

test("no signals scores 0 (a new institute with no Appx events)", () => {
  assert.equal(scoreFor([], now, 7), 0);
  assert.equal(heatWord(scoreFor([], now, 7)), "Low");
  assert.equal(scoresByCourse([], now, 7).size, 0);
});

test("a demo today counts in full and halves every half-life", () => {
  assert.equal(scoreFor([{ weight: 5, at: now }], now, 7), 5);
  assert.equal(scoreFor([{ weight: 5, at: daysAgo(7) }], now, 7), 2.5);
  assert.equal(scoreFor([{ weight: 5, at: daysAgo(14) }], now, 7), 1.3); // 1.25 rounded to 1 decimal
});

test("signals add up, and a signal dated in the future counts as now", () => {
  assert.equal(scoreFor([{ weight: 5, at: now }, { weight: 15, at: now }, { weight: 2, at: daysAgo(7) }], now, 7), 21);
  assert.equal(scoreFor([{ weight: 4, at: new Date(+now + 3 * 864e5) }], now, 7), 4);
});

test("a half-life of 0 or less does not divide by zero", () => {
  assert.ok(Number.isFinite(scoreFor([{ weight: 5, at: daysAgo(3) }], now, 0)));
  assert.equal(scoreFor([{ weight: 5, at: now }], now, 0), 5);
});

test("heat words follow one hot line (R6)", () => {
  assert.equal(HOT_MIN, 10);
  assert.equal(heatWord(20), "Very hot");
  assert.equal(heatWord(25), "Very hot");
  assert.equal(heatWord(10), "Warm");
  assert.equal(heatWord(19.9), "Warm");
  assert.equal(heatWord(9.9), "Low");
  assert.equal(heatWord(0), "Low");
});

test("scores split by course, with no-course signals under null", () => {
  const m = scoresByCourse([
    { courseId: 1, weight: 5, at: now }, { courseId: 1, weight: 5, at: daysAgo(7) },
    { courseId: 2, weight: 15, at: now }, { courseId: null, weight: 4, at: now },
  ], now, 7);
  assert.equal(m.get(1), 7.5);
  assert.equal(m.get(2), 15);
  assert.equal(m.get(null), 4);
  assert.equal(m.size, 3);
});

test("default weights", () => {
  assert.deepEqual(DEFAULT_WEIGHTS, { video: 2, demo: 5, test: 3, cancelled: 15, contact: 4, halfLifeDays: 7 });
});

test("parseWeights: missing, empty or broken settings give the defaults", () => {
  for (const v of [null, undefined, "", "not json", "[]", "42", "null", {}]) assert.deepEqual(parseWeights(v), DEFAULT_WEIGHTS);
});

test("parseWeights: keeps good values, defaults bad ones, clamps out-of-range ones", () => {
  const w = parseWeights(JSON.stringify({ video: 3, demo: "8", test: "abc", cancelled: -5, contact: 1e9, halfLifeDays: 0, extra: 1 }));
  assert.deepEqual(w, { video: 3, demo: 8, test: 3, cancelled: 0, contact: 100, halfLifeDays: 1 });
  assert.equal(parseWeights({ halfLifeDays: 9999 }).halfLifeDays, 365);
  assert.equal(parseWeights({ video: 2.6 }).video, 3); // weights are stored as whole numbers
  assert.equal(parseWeights({ video: null, demo: true, test: Infinity }).video, DEFAULT_WEIGHTS.video);
  assert.equal(parseWeights({ demo: true }).demo, DEFAULT_WEIGHTS.demo);
  assert.equal(parseWeights({ test: Infinity }).test, DEFAULT_WEIGHTS.test);
  assert.equal(parseWeights({ halfLifeDays: "" }).halfLifeDays, DEFAULT_WEIGHTS.halfLifeDays);
});

test("parseWeights never returns the shared default object", () => {
  const w = parseWeights(null);
  w.demo = 99;
  assert.equal(DEFAULT_WEIGHTS.demo, 5);
});

test("Appx events that add an intent signal", async () => {
  const { signalKindFor } = await import("../lib/intent.ts");
  assert.equal(signalKindFor("video"), "video");
  assert.equal(signalKindFor("demo-lead"), "demo");
  assert.equal(signalKindFor("test-submitted"), "test");
  assert.equal(signalKindFor("payment-cancelled"), "cancelled");
  assert.equal(signalKindFor("contact"), "contact");
  for (const e of ["signup", "purchase", "refund", "course-published", "test-uploaded", "toString"]) assert.equal(signalKindFor(e), null);
});

test("parseWeights: a partial object keeps the other defaults; bad half-lives clamp", () => {
  assert.deepEqual(parseWeights({ demo: 8 }), { ...DEFAULT_WEIGHTS, demo: 8 });
  assert.equal(parseWeights({ halfLifeDays: -3 }).halfLifeDays, 1);
  assert.equal(parseWeights({ halfLifeDays: "14" }).halfLifeDays, 14);
});

test("parseWeights: hex and exponent strings fall back to the default", () => {
  assert.equal(parseWeights({ video: "0x10", demo: "1e2" }).video, DEFAULT_WEIGHTS.video);
  assert.equal(parseWeights({ video: "0x10", demo: "1e2" }).demo, DEFAULT_WEIGHTS.demo);
});
