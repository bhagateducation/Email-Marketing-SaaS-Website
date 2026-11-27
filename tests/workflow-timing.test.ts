import { test } from "node:test";
import assert from "node:assert/strict";
import { dayAtInZone } from "../lib/pure.ts";

test("'day N at a time' counts calendar days in the business's timezone", () => {
  const failed = new Date("2026-11-27T09:30:00Z"); // 3:00 PM in India
  assert.equal(dayAtInZone(failed, 1, "06:00", "Asia/Kolkata").toISOString(), "2026-11-28T00:30:00.000Z"); // next day 6:00 AM IST
  assert.equal(dayAtInZone(failed, 3, "06:00", "Asia/Kolkata").toISOString(), "2026-11-30T00:30:00.000Z"); // third day 6:00 AM IST
  assert.ok(dayAtInZone(failed, 0, "06:00", "Asia/Kolkata") < failed); // same day 6 AM is already past: the step goes on at once
  // Just after midnight in India counts from that new day, even though it is still the 27th in UTC.
  const lateNight = new Date("2026-11-27T19:00:00Z"); // 00:30 on 28 Nov in India
  assert.equal(dayAtInZone(lateNight, 1, "06:00", "Asia/Kolkata").toISOString(), "2026-11-29T00:30:00.000Z");
  assert.equal(dayAtInZone(new Date("2026-12-31T10:00:00Z"), 1, "06:00", "Asia/Kolkata").toISOString(), "2027-01-01T00:30:00.000Z"); // across the year end
});
