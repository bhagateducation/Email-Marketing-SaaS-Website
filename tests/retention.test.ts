import { test } from "node:test";
import assert from "node:assert/strict";
import { readRetention, RETENTION_DAYS } from "../lib/retention-rules.ts";

test("only listed ages are accepted; anything else keeps data for ever", () => {
  assert.deepEqual(readRetention({ bodies: "180", emails: "999", events: "-5" }), { bodies: 180, emails: 0, events: 0 });
  assert.deepEqual(readRetention({}), { bodies: 0, emails: 0, events: 0 });
  assert.ok(RETENTION_DAYS.includes(0));
});
test("the email log is never cleared before the email text it holds", () => {
  assert.deepEqual(readRetention({ bodies: "0", emails: "365" }), { bodies: 365, emails: 365, events: 0 });
  assert.deepEqual(readRetention({ bodies: "730", emails: "365" }), { bodies: 365, emails: 365, events: 0 });
  assert.deepEqual(readRetention({ bodies: "90", emails: "365" }), { bodies: 90, emails: 365, events: 0 });
});
