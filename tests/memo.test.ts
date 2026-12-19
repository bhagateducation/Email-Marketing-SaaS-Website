import { test } from "node:test";
import assert from "node:assert/strict";
import { gap } from "../lib/fmt.ts";
import { analyticsCache, analyticsRunning, forget, forgetStudents, memo, memoTime } from "../lib/memo.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
test("editing a student clears only their workspace's cached and pending reports", async () => {
  const read = (id: number, value: number) => Promise.all(["er", "course-performance", "renew", "month-net"].map(
    (k) => memo(`${k}|${id}|today`, 60_000, async () => value)
  ));
  for (const id of [8, 80]) {
    await read(id, 1);
    analyticsCache.set(`${id}|today`, { at: Date.now(), val: {} as never });
    analyticsRunning.set(`${id}|today`, new Promise<never>(() => {}));
  }
  forgetStudents(8);
  assert.deepEqual(await read(8, 2), [2, 2, 2, 2]);
  assert.deepEqual(await read(80, 2), [1, 1, 1, 1]);
  for (const cache of [analyticsCache, analyticsRunning]) {
    assert.equal(cache.has("8|today"), false);
    assert.equal(cache.has("80|today"), true);
  }
  forgetStudents(8);
  forgetStudents(80);
});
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
test("a refresh that brings different data says so once; the same data stays quiet", async () => {
  let n = 0, told = 0; const data = [1, 1, 2];
  const read = () => memo("t|3", 5, async () => new Map([["a", data[n++] ?? 2]]), 10_000, () => { told++; });
  await read();
  await wait(15); await read(); await wait(10); assert.equal(told, 0);
  await wait(15); assert.deepEqual([...(await read())], [["a", 1]]); await wait(10); assert.equal(told, 1);
});
test("a period that ends now keeps its cache key from one minute to the next", () => {
  assert.equal(memoTime(new Date()), "now");
  assert.equal(memoTime(new Date(0)), 0);
});
test("gap says how long after in one unit", () => {
  const t = (m: number) => gap(new Date(0), new Date(m * 60_000));
  assert.deepEqual([t(0), t(10), t(60), t(185), t(2880)], ["0 min", "10 min", "1 hour", "3 hours", "2 days"]);
});
test("a change that arrives while the answer is still fresh is found by itself, once", async () => {
  let data = 1, reads = 0, told = 0;
  const read = () => memo("t|4", 40, async () => { reads++; return data; }, 10_000, () => { told++; });
  assert.equal(await read(), 1);
  data = 2; // the event: every open page asks again and still gets the old answer
  assert.deepEqual([await read(), await read()], [1, 1]);
  await wait(80);
  assert.deepEqual([reads, told], [2, 1]);
  assert.equal(await read(), 2);
  await wait(80); // nothing new: one more look, then quiet
  assert.deepEqual([reads, told], [3, 1]);
  await wait(80); assert.equal(reads, 3);
});
