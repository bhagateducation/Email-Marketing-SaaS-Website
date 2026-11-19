import { test } from "node:test";
import assert from "node:assert/strict";
import { readState, signState } from "../lib/pure.ts";

test("Facebook login state: round trip, tamper, wrong secret, expiry", () => {
  const st = signState("s3cret", 12, 34, 1_000);
  assert.deepEqual(readState("s3cret", st, 2_000), { wsId: 12, userId: 34 });
  assert.equal(readState("other", st, 2_000), null);
  assert.equal(readState("s3cret", st.replace("12.", "13."), 2_000), null);
  assert.equal(readState("s3cret", st, 1_000 + 16 * 60_000), null);
  assert.equal(readState("s3cret", "garbage", 2_000), null);
});
