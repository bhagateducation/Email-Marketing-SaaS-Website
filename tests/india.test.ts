import test from "node:test";
import assert from "node:assert/strict";
import { stateId, stateName } from "../lib/india.ts";
import { INDIA_STATES } from "../lib/india-paths.ts";

test("state names, tag slugs and short forms all find the same map state", () => {
  for (const t of ["Uttar Pradesh", "uttar-pradesh", "UTTAR PRADESH", "UP"]) assert.equal(stateId(t), "up", t);
  assert.equal(stateId("Jammu & Kashmir"), "jk");
  assert.equal(stateId("jammu-and-kashmir"), "jk");
  assert.equal(stateId("NCT of Delhi"), "dl");
  assert.equal(stateId("Orissa"), "or");
  assert.equal(stateId("Uttaranchal"), "ut");
  assert.equal(stateId("Pondicherry"), "py");
  assert.equal(stateId("Andaman & Nicobar Islands"), "an");
});

test("a place that is not an Indian state finds nothing", () => {
  for (const t of ["", "Texas", "undefined", "n-a"]) assert.equal(stateId(t), null, t);
});

test("every drawn state has a name and an outline, and ids are unique", () => {
  const ids = new Set(INDIA_STATES.map((s) => s[1]));
  assert.equal(ids.size, INDIA_STATES.length);
  for (const [name, id, d] of INDIA_STATES) { assert.ok(d.startsWith("M") && d.endsWith("Z"), name); assert.equal(stateName(id), name); }
  assert.ok(INDIA_STATES.length >= 34);
});
