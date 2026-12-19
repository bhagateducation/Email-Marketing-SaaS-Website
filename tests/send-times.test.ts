import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSendTime } from "../lib/send-times.ts";

test("best send slots sum all deliveries before applying the minimum and ranking", () => {
  const heat = [
    { d: 1, h: 15, sent: "14", opened: "12" },
    { d: 1, h: 16, sent: "30", opened: "11" },
    { d: 2, h: 15, sent: "6", opened: "0" },
    { d: 3, h: 19, sent: "19", opened: "19" },
  ];
  assert.deepEqual(bestSendTime(heat, "h"), { b: 15, sent: 20, opened: 12 });
  assert.deepEqual(bestSendTime(heat, "d"), { b: 1, sent: 44, opened: 23 });
  assert.equal(bestSendTime(heat.slice(-1), "d"), undefined);
});

test("the earliest slot wins ties at the displayed precision even with unordered data", () => {
  const heat = [{ d: 5, h: 14, sent: 10000, opened: 5001 }, { d: 0, h: 0, sent: 20, opened: 10 }];
  assert.equal(bestSendTime(heat, "d")?.b, 0);
  assert.equal(bestSendTime(heat, "h")?.b, 0);
  assert.equal(bestSendTime([], "h"), undefined);
});
