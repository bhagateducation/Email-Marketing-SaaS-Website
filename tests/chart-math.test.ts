import { test } from "node:test";
import assert from "node:assert/strict";
import { nice, short } from "../lib/chart-math.ts";

test("axis tops are round numbers that cover the data", () => {
  for (const [max, top] of [[7340, 8000], [100, 100], [101, 150], [0, 4], [3, 3], [1250000, 1500000]] as const) assert.equal(nice(max, true).top, top, `max ${max}`);
  for (const max of [1, 17, 99, 4321, 98765, 2.4e6]) { const { top, step } = nice(max, false); assert.ok(top >= max && top - max < step, `max ${max}`); }
  assert.equal(nice(3, true).step, 1, "counts never get half steps");
});

test("short labels use k, L and Cr like Indian money", () => {
  assert.equal(short(950), "950");
  assert.equal(short(12500), "12.5k");
  assert.equal(short(250000, true), "₹2.5L");
  assert.equal(short(31000000), "3.1Cr");
});
