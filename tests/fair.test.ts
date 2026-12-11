import { test } from "node:test";
import assert from "node:assert/strict";
import { interleave, rotate } from "../lib/fair.ts";

test("businesses take turns: each round starts after the last one served and wraps around", () => {
  assert.deepEqual(rotate([7, 3, 9, 3, 1], -1, 2), [1, 3]);
  assert.deepEqual(rotate([7, 3, 9, 1], 3, 2), [7, 9]);
  assert.deepEqual(rotate([7, 3, 9, 1], 9, 3), [1, 3, 7]);
  assert.deepEqual(rotate([], 5, 3), []);
  assert.deepEqual(rotate([0, 4], -1, 10), [0, 4]); // platform jobs (business 0) get their turn too
});
test("a huge backlog of one business never crowds out another's first job", () => {
  const big = Array.from({ length: 20 }, (_, i) => `big${i}`), small = ["welcome"];
  const out = interleave([big, small], 5);
  assert.deepEqual(out, ["big0", "welcome", "big1", "big2", "big3"]);
  assert.equal(interleave([big, small], 100).length, 21);
  assert.deepEqual(interleave([], 5), []);
});
