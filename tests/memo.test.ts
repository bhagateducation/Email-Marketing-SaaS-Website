import { test } from "node:test";
import assert from "node:assert/strict";
import { forget, memo } from "../lib/memo.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
test("memo serves the old value while it reads the new one, and forget drops both", async () => {
  let n = 0;
  const read = () => memo("t|1", 20, async () => { const v = ++n; await wait(v > 1 ? 30 : 0); return v; }, 10_000);
  assert.equal(await read(), 1);
  await wait(40);
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]); // old value at once, one refresh for both
  assert.equal(n, 2);
  forget("t|"); // a change while the refresh runs: its result must not come back
  await wait(50);
  assert.equal(await read(), 3);
});
test("memo keeps the old value when a refresh fails, and tries again", async () => {
  let n = 0;
  const read = () => memo("t|2", 1, async () => { if (++n === 2) throw new Error("expected in this test"); return n; }, 10_000);
  assert.equal(await read(), 1);
  await wait(10); assert.equal(await read(), 1);
  await wait(10); assert.equal(await read(), 1);
  await wait(5); assert.equal(await read(), 3);
});
