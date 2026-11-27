import { test } from "node:test";
import assert from "node:assert/strict";
import { activeHalt, readMailPrefs } from "../lib/pure.ts";

test("the sending switch is kept with the other mail settings and runs out on time", () => {
  const now = Date.parse("2026-11-27T10:00:00Z");
  const timed = readMailPrefs(JSON.stringify({ reserve: 50, halt: { mode: "pause", until: "2026-11-27T11:00:00Z", at: "2026-11-27T09:00:00Z", camps: [3, "4", -1] } }));
  assert.equal(timed.reserve, 50);
  assert.deepEqual(timed.halt?.camps, [3, 4]); // bad ids dropped
  assert.ok(activeHalt(timed.halt, now));
  assert.equal(activeHalt(timed.halt, Date.parse("2026-11-27T11:00:01Z")), null); // time ran out
  const manual = readMailPrefs({ halt: { mode: "stop", until: null } });
  assert.equal(activeHalt(manual.halt, now + 365 * 864e5)?.mode, "stop"); // only by hand
  assert.equal(readMailPrefs({ halt: { mode: "maybe" } }).halt, undefined); // unknown modes ignored
});
