import { test } from "node:test";
import assert from "node:assert/strict";
import { daysOf } from "../lib/range.ts";

const tz = "Asia/Kolkata";
test("a span that starts mid-day still ends with today", () => {
  const now = new Date("2026-12-11T03:08:00Z"); // 08:38 in India
  const days = daysOf(new Date(+now - 7 * 864e5), now, tz);
  assert.equal(days.at(-1), "2026-12-11");
  assert.equal(days[0], "2026-12-04");
  assert.equal(days.length, 8);
});
test("today alone is one day", () => {
  const from = new Date("2026-12-10T18:30:00Z"), to = new Date("2026-12-11T03:08:00Z");
  assert.deepEqual(daysOf(from, to, tz), ["2026-12-11"]);
});
test("an end exactly at midnight does not add the next day", () => {
  assert.deepEqual(daysOf(new Date("2026-12-09T18:30:00Z"), new Date("2026-12-10T18:30:00Z"), tz), ["2026-12-10"]);
});
test("cap keeps the newest days", () => {
  const d = daysOf(new Date("2026-01-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z"), "UTC", 10);
  assert.equal(d.length, 10); assert.equal(d.at(-1), "2026-12-30");
});

import { bucketsOf } from "../lib/range.ts";
test("today is shown hour by hour up to now", () => {
  const b = bucketsOf(new Date("2026-12-10T18:30:00Z"), new Date("2026-12-11T03:08:00Z"), tz);
  assert.equal(b.hourly, true); assert.equal(b.keys.length, 9); assert.equal(b.keys.at(-1), "2026-12-11 08"); assert.equal(b.labels[0], "12 AM"); assert.equal(b.labels.at(-1), "8 AM");
});
test("a week is shown day by day", () => {
  const b = bucketsOf(new Date("2026-12-04T03:08:00Z"), new Date("2026-12-11T03:08:00Z"), tz);
  assert.equal(b.hourly, false); assert.equal(b.keys.at(-1), "2026-12-11"); assert.equal(b.labels.at(-1), "11/12");
});
