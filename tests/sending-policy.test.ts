import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultPerMinute, effectivePerMinute, MAX_PER_MINUTE, readSendingPolicy, sendingDecision, validateSendingPolicy } from "../lib/sending-policy.ts";

const policy = { dailyLimit: 2, window: true, start: "09:00", end: "18:00", perMinute: 0 };
const decide = (iso: string, used = 0, p = policy, tz = "Asia/Kolkata") => sendingDecision(p, tz, used, new Date(iso));

test("sending is unlimited by default; only an explicit daily policy restricts it", () => {
  const p = readSendingPolicy(JSON.stringify({ reserve: 500 }));
  assert.equal(p.dailyLimit, 0); assert.equal(p.window, false);
  assert.equal(decide("2026-11-29T19:00:00Z", 999999999, p).allowed, true);
});
test("daily window includes opening and excludes closing in the workspace timezone", () => {
  assert.equal(decide("2026-11-29T03:29:59Z").resumeAt?.toISOString(), "2026-11-29T03:30:00.000Z");
  assert.equal(decide("2026-11-29T03:30:00Z").allowed, true);
  assert.equal(decide("2026-11-29T12:30:00Z").allowed, false);
  assert.equal(decide("2026-11-29T12:30:00Z").resumeAt?.toISOString(), "2026-11-30T03:30:00.000Z");
});
test("quota exhaustion sleeps until the next local day AND allowed window", () => {
  const r = decide("2026-11-29T05:00:00Z", 2);
  assert.equal(r.reason, "quota"); assert.equal(r.resumeAt?.toISOString(), "2026-11-30T03:30:00.000Z");
  const allDay = decide("2026-11-29T18:29:59Z", 2, { ...policy, window: false });
  assert.equal(allDay.day, "2026-11-29"); assert.equal(allDay.resumeAt?.toISOString(), "2026-11-29T18:30:00.000Z");
  assert.equal(decide("2026-11-29T18:30:00Z", 0, { ...policy, window: false }).allowed, true);
});
test("overnight windows work on both sides of midnight", () => {
  const p = { ...policy, start: "21:00", end: "06:00" };
  assert.equal(decide("2026-11-29T16:00:00Z", 0, p).allowed, true);
  assert.equal(decide("2026-11-29T23:00:00Z", 0, p).allowed, true);
  assert.equal(decide("2026-11-30T00:30:00Z", 0, p).resumeAt?.toISOString(), "2026-11-30T15:30:00.000Z");
  assert.equal(decide("2026-11-29T16:00:00Z", 2, p).resumeAt?.toISOString(), "2026-11-29T18:30:00.000Z");
});
test("local-day resets handle 23 and 25 hour DST days", () => {
  const p = { ...policy, window: false };
  const spring = decide("2026-03-08T05:00:00Z", 2, p, "America/New_York");
  assert.equal(spring.resumeAt?.toISOString(), "2026-03-09T04:00:00.000Z");
  const fall = decide("2026-11-01T04:00:00Z", 2, p, "America/New_York");
  assert.equal(fall.resumeAt?.toISOString(), "2026-11-02T05:00:00.000Z");
});
test("invalid quota and ambiguous same-time windows cannot be saved", () => {
  for (const dailyLimit of [-1, 1.5, Infinity, NaN]) assert.throws(() => validateSendingPolicy({ ...policy, dailyLimit }));
  assert.throws(() => validateSendingPolicy({ ...policy, start: "25:00" }));
  assert.throws(() => validateSendingPolicy({ ...policy, end: "09:00" }));
  assert.equal(validateSendingPolicy({ ...policy, dailyLimit: 0, window: false }).dailyLimit, 0);
});
test("each mailbox has its own speed: unset uses the platform default, a bad or huge value is capped", () => {
  assert.equal(readSendingPolicy("{}").perMinute, 0);
  assert.equal(defaultPerMinute({}), 30);
  assert.equal(defaultPerMinute({ MAIL_PER_MINUTE: "120" }), 120);
  assert.equal(defaultPerMinute({ MAIL_PER_MINUTE: "99999" }), MAX_PER_MINUTE);
  assert.equal(defaultPerMinute({ MAIL_PER_MINUTE: "abc" }), 30);
  assert.equal(effectivePerMinute({ perMinute: 0 }, { MAIL_PER_MINUTE: "45" }), 45);
  assert.equal(effectivePerMinute({ perMinute: 60 }, { MAIL_PER_MINUTE: "45" }), 60);
  assert.equal(readSendingPolicy(JSON.stringify({ sending: { perMinute: 5000 } })).perMinute, MAX_PER_MINUTE);
  assert.equal(readSendingPolicy(JSON.stringify({ sending: { perMinute: -3 } })).perMinute, 0);
  assert.throws(() => validateSendingPolicy({ ...policy, perMinute: MAX_PER_MINUTE + 1 }));
  assert.throws(() => validateSendingPolicy({ ...policy, perMinute: 1.5 }));
  assert.doesNotThrow(() => validateSendingPolicy({ ...policy, perMinute: 90 }));
});
