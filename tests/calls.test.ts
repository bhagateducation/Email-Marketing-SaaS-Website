import test from "node:test";
import assert from "node:assert/strict";
import { callState, NEVER, salesMailPaused, type Outcome } from "../lib/calls.ts";
import { interest, SCORING } from "../lib/intent.ts";

const now = new Date("2026-12-17T12:00:00Z"), ago = (d: number) => new Date(+now - d * 864e5);
const call = (outcome: Outcome, d: number, course = "NDA 2027") => ({ outcome, course, at: ago(d) });

test("never called: due now", () => assert.deepEqual(callState([]), { hideUntil: null, misses: 0, last: null }));
test("no answer: back tomorrow; three in a row: only on new activity; an answer in between starts the count again", () => {
  assert.equal(+callState([call("no_answer", 0)]).hideUntil!, +ago(-1));
  assert.equal(+callState([call("no_answer", 2), call("no_answer", 0), call("no_answer", 1)]).hideUntil!, +NEVER);
  const s = callState([call("no_answer", 3), call("no_answer", 2), call("interested", 1), call("no_answer", 0)]);
  assert.deepEqual([s.misses, +s.hideUntil!], [1, +ago(-1)]);
});
test("interested: back in 2 days, sales emails paused 7 days", () => {
  assert.equal(+callState([call("interested", 0)]).hideUntil!, +ago(-2));
  assert.equal(salesMailPaused([call("interested", 6)], "Other", now), true);
  assert.equal(salesMailPaused([call("interested", 8)], "NDA 2027", now), false);
  assert.equal(salesMailPaused([call("interested", 3), call("no_answer", 1)], null, now), true); // a missed call does not end the pause
});
test("no answer never pauses emails", () => assert.equal(salesMailPaused([call("no_answer", 0)], "NDA 2027", now), false));
test("not interested or bought: that course only, for good", () => {
  for (const o of ["not_interested", "bought"] as const) {
    assert.equal(salesMailPaused([call(o, 300)], "nda 2027*", now), true);
    assert.equal(salesMailPaused([call(o, 1)], "CDS", now), false);
    assert.equal(salesMailPaused([call(o, 1)], null, now), false);
  }
});
test("score: 'not interested' clears what was done before the call, new activity counts again; 'bought' clears the course", () => {
  const signals = [{ kind: "demo" as const, course: "NDA 2027", at: ago(2) }, { kind: "demo" as const, course: "CDS", at: ago(0) }];
  const total = (calls: ReturnType<typeof call>[], more: typeof signals = []) => interest({ signals: [...signals, ...more], videos: [], bought: [], calls }, { ...SCORING, demo: 32, looking: 100 }, now).total;
  assert.equal(total([call("not_interested", 1)]), 32);
  assert.equal(total([call("not_interested", 1)], [{ kind: "demo", course: "NDA 2027", at: ago(0) }]), 64);
  assert.equal(total([call("bought", 1)], [{ kind: "demo", course: "NDA 2027", at: ago(0) }]), 32);
  assert.equal(total([call("interested", 1)]), total([]));
});
