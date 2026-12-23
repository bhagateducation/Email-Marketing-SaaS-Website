import { test } from "node:test";
import assert from "node:assert/strict";
import { flowOf, liteSteps, startsAfter } from "../lib/flow.ts";

const steps = [
  { type: "delay", mode: "for", amount: 1, unit: "hours" }, { type: "condition", field: "enrolled", op: "is_not", value: "yes" }, { type: "email" },
  { type: "delay", mode: "for", amount: 2, unit: "days" }, { type: "tag", tag: "hot" }, { type: "email" },
  { type: "delay", mode: "before_event", hours: 48 }, { type: "email" },
];
test("an automation reads as short chips", () => {
  assert.deepEqual(flowOf(steps).map((b) => b.label), ["1 hour", "Not bought yet", "Email", "2 days", "Tag hot", "Email", "2 days before", "Email"]);
});
test("steps know when they happen until a wait depends on a date", () => {
  assert.deepEqual(startsAfter(steps), ["Straight away", "After 1 hour", "After 1 hour", "After 1 hour", "After 2 days 1 hour", "After 2 days 1 hour", "After 2 days 1 hour", null]);
});
test("light steps are rebuilt from the JSON arrays of the list query", () => {
  const arr = (k: string) => steps.filter((s) => k in s).map((s) => (s as Record<string, unknown>)[k]);
  const f = Object.fromEntries(["mode", "amount", "unit", "hours", "field", "op", "value", "tag"].map((k) => [k, arr(k)]));
  assert.deepEqual(flowOf(liteSteps(steps.map((s) => s.type), f as never)), flowOf(steps));
});
