import test from "node:test";
import assert from "node:assert/strict";
import { STATE_AT, stateId, stateName } from "../lib/india.ts";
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

test("all 28 states and 8 union territories find their place on the map, however they are written", () => {
  const all = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu", "Delhi", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
  assert.equal(all.length, 36);
  const seen = new Set<string>();
  for (const name of all) {
    const id = stateId(name); assert.ok(id, name); seen.add(id);
    const tag = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    for (const t of [name.toUpperCase(), tag, name.replace(/ /g, "")]) if (!/&/.test(name) || t !== name.replace(/ /g, "")) assert.equal(stateId(t), id, t);
    assert.ok(STATE_AT[id], "no dot place for " + name);
  }
  // Ladakh is drawn inside the Jammu and Kashmir outline; everything else has its own.
  assert.deepEqual([...seen].sort(), INDIA_STATES.map((s) => s[1]).sort());
  assert.deepEqual(Object.keys(STATE_AT).sort(), [...seen].sort());
});

test("common misspellings still count", () => {
  for (const [t, id] of [["Tamilnadu", "tn"], ["Chattisgarh", "ct"], ["Uttrakhand", "ut"], ["Kerela", "kl"], ["Gujrat", "gj"], ["Maharastra", "mh"], ["OD", "or"], ["TS", "tg"], ["Daman & Diu", "dn"], ["Dadra and Nagar Haveli", "dn"]]) assert.equal(stateId(t), id, t);
});
