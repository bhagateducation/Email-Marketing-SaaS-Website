import { test } from "node:test";
import assert from "node:assert/strict";
import { daysOf, spanOf, spanParams } from "../lib/range.ts";

const tz = "Asia/Kolkata";
const now = new Date("2026-11-21T08:00:00Z"); // 13:30 on 21 Nov in India

test("today, yesterday and 7 days follow the institute's own midnight", () => {
  const t = spanOf({ range: "today" }, tz, null, now)!;
  assert.equal(t.fromDay, "2026-11-21"); assert.equal(t.from.toISOString(), "2026-11-20T18:30:00.000Z"); assert.equal(+t.to, +now);
  const y = spanOf({ range: "yesterday" }, tz, null, now)!;
  assert.equal(y.fromDay, "2026-11-20"); assert.equal(y.toDay, "2026-11-20"); assert.equal(y.to.toISOString(), "2026-11-20T18:30:00.000Z");
  const w = spanOf({ range: "7" }, tz, null, now)!;
  assert.equal(w.fromDay, "2026-11-15"); assert.equal(w.label, "Last 7 days");
});

test("custom dates include the whole 'to' day; bad input falls back", () => {
  const c = spanOf({ from: "2026-11-01", to: "2026-11-05" }, tz, "30", now)!;
  assert.equal(c.custom, true); assert.equal(c.toDay, "2026-11-05"); assert.equal(c.to.toISOString(), "2026-11-05T18:30:00.000Z");
  assert.equal(spanOf({ from: "2026-12-01", to: "2026-11-01" }, tz, "30", now)!.key, "30"); // backwards range ignored
  assert.equal(spanOf({ range: "zzz" }, tz, null, now), null); // nothing chosen: all time
  assert.deepEqual(spanParams(c), { from: "2026-11-01", to: "2026-11-05" });
  assert.deepEqual(spanParams(spanOf({ range: "yesterday" }, tz, null, now)), { range: "yesterday" });
});

test("daysOf lists each day once and keeps the newest when capped", () => {
  const s = spanOf({ from: "2026-11-01", to: "2026-11-05" }, tz, null, now)!;
  assert.deepEqual(daysOf(s.from, s.to, tz), ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);
  assert.deepEqual(daysOf(s.from, s.to, tz, 2), ["2026-11-04", "2026-11-05"]);
});
