import { test } from "node:test";
import assert from "node:assert/strict";
import { cardStatus, healthStatus, localHour, localMinute, rateStatus, silentLimitHours, summarize, workerStatus } from "../lib/health.ts";

const now = new Date("2026-12-17T08:30:00Z"); // 14:00 in Asia/Kolkata
const ago = (h: number) => new Date(+now - h * 3600e3);
const base = { event: "signup", lastAt: ago(0.1), count24h: 20, avg7d: 15, now, tzHour: 14, everReceived: true };

test("an event never received is waiting, not down (a new institute, Review Focus 1)", () => {
  assert.equal(healthStatus({ ...base, lastAt: null, count24h: 0, avg7d: 0, everReceived: false }), "waiting");
  assert.equal(healthStatus({ ...base, lastAt: null, count24h: 0, avg7d: 0, everReceived: false, tzHour: 23 }), "waiting");
});

test("steady volume and a recent event is ok", () => {
  assert.equal(healthStatus(base), "ok");
});

test("silent for more than 3 hours during the day is down", () => {
  assert.equal(healthStatus({ ...base, lastAt: ago(3.5) }), "down");
  assert.equal(healthStatus({ ...base, lastAt: ago(2.9) }), "ok");
});

test("at night (23:00) a 5-hour silence is not down", () => {
  assert.notEqual(healthStatus({ ...base, lastAt: ago(5), tzHour: 23 }), "down");
  assert.notEqual(healthStatus({ ...base, lastAt: ago(5), tzHour: 6 }), "down");
});

test("active hours are 8:00 to 22:00 local", () => {
  assert.equal(healthStatus({ ...base, lastAt: ago(4), tzHour: 12 }), "down");
  assert.notEqual(healthStatus({ ...base, lastAt: ago(4), tzHour: 8 }), "down"); // only the time since 8:00 counts
  assert.equal(healthStatus({ ...base, lastAt: ago(4), tzHour: 21 }), "down");
  assert.notEqual(healthStatus({ ...base, lastAt: ago(4), tzHour: 22 }), "down");
  assert.notEqual(healthStatus({ ...base, lastAt: ago(4), tzHour: 7 }), "down");
});

test("tests may be silent 6 hours, cancelled payments 24 hours", () => {
  assert.equal(silentLimitHours("signup"), 3);
  assert.equal(silentLimitHours("test-submitted"), 6);
  assert.equal(silentLimitHours("test-uploaded"), 6);
  assert.equal(silentLimitHours("payment-cancelled"), 24);
  assert.equal(healthStatus({ ...base, event: "test-submitted", lastAt: ago(5) }), "ok");
  assert.equal(healthStatus({ ...base, event: "test-submitted", lastAt: ago(17) }), "down"); // 1 h last night + 6 h today
  assert.equal(healthStatus({ ...base, event: "payment-cancelled", lastAt: ago(20) }), "ok");
  assert.equal(healthStatus({ ...base, event: "payment-cancelled", lastAt: ago(25) }), "ok"); // 15 active hours
  assert.equal(healthStatus({ ...base, event: "payment-cancelled", lastAt: ago(48) }), "down"); // 28 active hours
});

test("24h volume under 40% of the 7-day daily average is a warning", () => {
  assert.equal(healthStatus({ ...base, count24h: 5, avg7d: 15 }), "warn");
  assert.equal(healthStatus({ ...base, count24h: 6, avg7d: 15 }), "ok");
  // at night a quiet event is still flagged as low volume, just never down
  assert.equal(healthStatus({ ...base, lastAt: ago(5), tzHour: 23, count24h: 1, avg7d: 15 }), "warn");
  // no 7-day history: nothing to compare, no warning and no division by zero
  assert.equal(healthStatus({ ...base, count24h: 0, avg7d: 0 }), "ok");
});

test("fail rates: over 3% warns, over 10% is down, nothing sent is ok", () => {
  assert.equal(rateStatus(0, 0), "ok");
  assert.equal(rateStatus(3, 100), "ok");
  assert.equal(rateStatus(4, 100), "warn");
  assert.equal(rateStatus(10, 100), "warn");
  assert.equal(rateStatus(11, 100), "down");
});

test("worker: a run in the last 5 minutes is ok, older or none is down", () => {
  assert.equal(workerStatus(new Date(+now - 60e3), now), "ok");
  assert.equal(workerStatus(new Date(+now - 5 * 60e3 - 1000), now), "down");
  assert.equal(workerStatus(null, now), "down");
});

test("summary counts and the worst status per card", () => {
  assert.deepEqual(summarize([]), { ok: 0, warn: 0, down: 0, waiting: 0, overall: "waiting" });
  assert.deepEqual(summarize(["ok", "warn", "ok", "waiting"]), { ok: 2, warn: 1, down: 0, waiting: 1, overall: "warn" });
  assert.equal(summarize(["ok", "down", "warn"]).overall, "down");
  assert.equal(summarize(["ok", "waiting"]).overall, "ok");
  assert.equal(cardStatus(["waiting", "waiting"]), "waiting");
  assert.equal(cardStatus(["ok", "waiting"]), "ok");
  assert.equal(cardStatus(["ok", "warn"]), "warn");
  assert.equal(cardStatus(["warn", "down"]), "down");
});

test("local hour in the workspace timezone", () => {
  assert.equal(localHour(new Date("2026-12-17T17:30:00Z"), "Asia/Kolkata"), 23);
  assert.equal(localHour(new Date("2026-12-17T18:30:00Z"), "Asia/Kolkata"), 0);
  assert.equal(localHour(new Date("2026-12-17T08:30:00Z"), "UTC"), 8);
  assert.equal(localMinute(new Date("2026-12-17T08:00:00Z"), "Asia/Kolkata"), 30);
  assert.equal(localMinute(new Date("2026-12-17T17:30:00Z"), "Asia/Kolkata"), 0);
});

test("only silence inside the active windows (8:00-22:00) counts: 08:30 after a last event at 21:00 the day before is not down", () => {
  const morning = new Date("2026-12-17T03:00:00Z"); // 08:30 IST
  const lastNight = new Date("2026-12-16T15:30:00Z"); // 21:00 IST the day before
  assert.notEqual(healthStatus({ ...base, now: morning, lastAt: lastNight, tzHour: 8, tzMinute: 30 }), "down");
  // by 11:30: 1 h last night + 3.5 h today
  const late = new Date("2026-12-17T06:00:00Z");
  assert.equal(healthStatus({ ...base, now: late, lastAt: lastNight, tzHour: 11, tzMinute: 30 }), "down");
  const nine = new Date("2026-12-17T04:00:00Z"); // 09:30: 1 h last night + 1.5 h today
  assert.notEqual(healthStatus({ ...base, now: nine, lastAt: lastNight, tzHour: 9, tzMinute: 30 }), "down");
});

test("low-volume guard: silence is down only when the 7-day average is at least 5 a day, else a warning", () => {
  assert.equal(healthStatus({ ...base, lastAt: ago(4), avg7d: 4.9, count24h: 4.9 }), "warn");
  assert.equal(healthStatus({ ...base, lastAt: ago(4), avg7d: 5, count24h: 5 }), "down");
  assert.equal(healthStatus({ ...base, lastAt: ago(24 * 30), avg7d: 0, count24h: 0 }), "warn");
});

test("a busy event dead for more than 8 days (no 7-day volume) is still down when its 30-day average is 5+ a day", () => {
  assert.equal(healthStatus({ ...base, lastAt: ago(24 * 10), avg7d: 0, avg30d: 6, count24h: 0 }), "down");
  assert.equal(healthStatus({ ...base, lastAt: ago(24 * 10), avg7d: 0, avg30d: 4.9, count24h: 0 }), "warn");
  assert.equal(healthStatus({ ...base, lastAt: ago(4), avg7d: 3, avg30d: 9, count24h: 3 }), "warn"); // a 7-day average exists: it decides
});
