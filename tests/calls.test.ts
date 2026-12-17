import { test } from "node:test";
import assert from "node:assert/strict";
import { agoText, autoDecision, callState, callStatus, forCourse, isIdem, NO_ANSWER_MAX, parseCall, PAUSE_DAYS, RECORD_CALL_SQL, waLink, type Outcome } from "../lib/calls.ts";
import { MIGRATIONS } from "../lib/schema.ts";

const now = new Date("2026-12-16T12:00:00Z");
const daysAgo = (d: number) => new Date(+now - d * 864e5);
const hoursAgo = (h: number) => new Date(+now - h * 36e5);
const log = (outcome: Outcome, at: Date) => ({ outcome, at });

test("no calls: nothing hidden, nothing paused, can be called", () => {
  assert.deepEqual(callState([], now), { hideUntil: null, never: false, gaveUp: false, autoPauseUntil: null });
  assert.equal(callStatus([], now, "Asia/Kolkata").key, "call_now");
});

test("interested pauses automatic messages for 7 days", () => {
  const s = callState([log("interested", hoursAgo(2))], now);
  assert.equal(+s.autoPauseUntil!, +hoursAgo(2) + PAUSE_DAYS * 864e5);
  assert.ok(+s.autoPauseUntil! > +now);
  assert.equal(s.never, false);
  assert.equal(s.hideUntil, null);
});

test("interested 8 days ago: autoPauseUntil is in the past", () => {
  const s = callState([log("interested", daysAgo(8))], now);
  assert.ok(s.autoPauseUntil && +s.autoPauseUntil < +now);
  assert.equal(s.never, false);
});

test("no answer hides the student for 1 day", () => {
  const s = callState([log("no_answer", hoursAgo(3))], now);
  assert.equal(+s.hideUntil!, +hoursAgo(3) + 864e5);
  assert.equal(s.never, false);
  assert.equal(s.autoPauseUntil, null);
});

test("3 no answers in a row: gave up (off the call list), but not never", () => {
  assert.equal(NO_ANSWER_MAX, 3);
  const two = callState([log("no_answer", daysAgo(3)), log("no_answer", daysAgo(2))], now);
  assert.equal(two.gaveUp, false);
  const three = callState([log("no_answer", daysAgo(3)), log("no_answer", daysAgo(2)), log("no_answer", daysAgo(1))], now);
  assert.equal(three.gaveUp, true);
  assert.equal(three.never, false);
});

test("an answered call resets the no-answer count", () => {
  const s = callState([log("no_answer", daysAgo(5)), log("no_answer", daysAgo(4)), log("interested", daysAgo(3)), log("no_answer", daysAgo(1))], now);
  assert.equal(s.gaveUp, false);
});

test("logs are read in time order whatever order they come in", () => {
  const s = callState([log("no_answer", daysAgo(1)), log("no_answer", daysAgo(3)), log("no_answer", daysAgo(2))], now);
  assert.equal(s.gaveUp, true);
  assert.equal(+s.hideUntil!, +daysAgo(1) + 864e5);
});

test("not interested or bought: never", () => {
  assert.equal(callState([log("not_interested", daysAgo(1))], now).never, true);
  assert.equal(callState([log("bought", daysAgo(40))], now).never, true);
  assert.equal(callState([log("interested", daysAgo(2)), log("not_interested", daysAgo(1))], now).never, true);
});

test("a later interested call reopens a student marked not interested", () => {
  const s = callState([log("not_interested", daysAgo(3)), log("interested", daysAgo(1))], now);
  assert.equal(s.never, false);
  assert.ok(+s.autoPauseUntil! > +now);
});

test("callStatus names the state for the list", () => {
  const tz = "Asia/Kolkata";
  assert.equal(callStatus([log("bought", daysAgo(1))], now, tz).key, "bought");
  assert.equal(callStatus([log("not_interested", daysAgo(1))], now, tz).key, "closed");
  assert.equal(callStatus([log("no_answer", hoursAgo(1))], now, tz).key, "retry");
  assert.equal(callStatus([log("interested", daysAgo(2))], now, tz).key, "interested");
  assert.equal(callStatus([log("no_answer", daysAgo(2))], now, tz).key, "call_now");
  assert.equal(callStatus([log("no_answer", daysAgo(3)), log("no_answer", daysAgo(2)), log("no_answer", daysAgo(1.5))], now, tz).key, "closed");
  assert.equal(callStatus([log("interested", hoursAgo(1))], now, tz).calledToday, true);
  assert.equal(callStatus([log("interested", daysAgo(2))], now, tz).calledToday, false);
});

test("idempotency key: 32 hex characters only", () => {
  assert.equal(isIdem("0123456789abcdef0123456789abcdef"), true);
  assert.equal(isIdem("0123456789ABCDEF0123456789abcdef"), false);
  assert.equal(isIdem("short"), false);
  assert.equal(isIdem(""), false);
  assert.equal(isIdem("0123456789abcdef0123456789abcdef0"), false);
});

test("parseCall: a valid outcome, a lead, an idem key; note trimmed to 500", () => {
  const ok = parseCall({ lead_id: "12", course_id: "3", outcome: "no_answer", note: `  ${"x".repeat(600)}  `, idem: "a".repeat(32) });
  assert.ok(!("error" in ok));
  if (!("error" in ok)) {
    assert.equal(ok.leadId, 12);
    assert.equal(ok.courseId, 3);
    assert.equal(ok.outcome, "no_answer");
    assert.equal(ok.note.length, 500);
    assert.equal(ok.idem, "a".repeat(32));
  }
  const noCourse = parseCall({ lead_id: "12", course_id: "", outcome: "bought", note: "", idem: "b".repeat(32) });
  assert.ok(!("error" in noCourse) && noCourse.courseId === null);
  assert.ok("error" in parseCall({ lead_id: "12", outcome: "maybe", idem: "a".repeat(32) }));
  assert.ok("error" in parseCall({ lead_id: "0", outcome: "bought", idem: "a".repeat(32) }));
  assert.ok("error" in parseCall({ lead_id: "12", outcome: "bought", idem: "nope" }));
});

test("one row per idem key: call_logs has UNIQUE (workspace_id, idem) and recordCall inserts with INSERT IGNORE", () => {
  const ddl = MIGRATIONS[30].join("\n");
  assert.match(ddl, /CREATE TABLE IF NOT EXISTS call_logs/);
  assert.match(ddl, /UNIQUE KEY ws_idem \(workspace_id, idem\)/);
  assert.match(RECORD_CALL_SQL, /^INSERT IGNORE INTO call_logs \(/);
  assert.match(RECORD_CALL_SQL, /\bidem\b/);
});

test("waLink adds India's code to a 10-digit number and keeps other codes", () => {
  assert.equal(waLink("+91 90000 10000"), "https://wa.me/919000010000");
  assert.equal(waLink("9000010000"), "https://wa.me/919000010000");
  assert.equal(waLink("09000010000"), "https://wa.me/919000010000");
  assert.equal(waLink("+44 7700 900123"), "https://wa.me/447700900123");
  assert.equal(waLink(""), null);
  assert.equal(waLink(null), null);
  assert.equal(waLink("12"), null);
});

test("agoText", () => {
  assert.equal(agoText(new Date(+now - 20e3), now), "just now");
  assert.equal(agoText(new Date(+now - 10 * 6e4), now), "10m ago");
  assert.equal(agoText(hoursAgo(3), now), "3h ago");
  assert.equal(agoText(daysAgo(2), now), "2d ago");
  assert.equal(agoText(null, now), "never");
  assert.equal(agoText(new Date(+now + 6e4), now), "just now");
});

const clog = (outcome: Outcome, at: Date, courseId: number | null) => ({ outcome, at, courseId });

test("forCourse: calls about that course and calls about no course", () => {
  const logs = [clog("bought", daysAgo(1), 1), clog("no_answer", daysAgo(1), null), clog("interested", daysAgo(1), 2)];
  assert.deepEqual(forCourse(logs, 1).map((l) => l.outcome), ["bought", "no_answer"]);
  assert.deepEqual(forCourse(logs, null).map((l) => l.outcome), ["no_answer"]);
});

test("autoDecision: interested on course A holds every automation of the student for 7 days", () => {
  const logs = [clog("interested", daysAgo(2), 1)];
  const until = +daysAgo(2) + PAUSE_DAYS * 864e5;
  for (const course of [1, 2, null]) {
    const d = autoDecision(logs, course, now);
    assert.equal(d.action, "hold", String(course));
    assert.equal(d.action === "hold" && +d.until, until);
  }
  assert.deepEqual(autoDecision([clog("interested", daysAgo(8), 1)], 2, now), { action: "send" });
});

test("autoDecision: not interested or bought stops that course only", () => {
  const logs = [clog("not_interested", daysAgo(30), 1), clog("bought", daysAgo(1), 3)];
  assert.deepEqual(autoDecision(logs, 1, now), { action: "stop" });
  assert.deepEqual(autoDecision(logs, 3, now), { action: "stop" });
  assert.deepEqual(autoDecision(logs, 2, now), { action: "send" });
  assert.deepEqual(autoDecision(logs, null, now), { action: "send" });
  // About no course: stops everything.
  assert.deepEqual(autoDecision([clog("not_interested", daysAgo(1), null)], 2, now), { action: "stop" });
  // Stop wins over a pause.
  assert.deepEqual(autoDecision([clog("interested", daysAgo(2), 1), clog("not_interested", daysAgo(1), 1)], 1, now), { action: "stop" });
});

test("autoDecision: no answer (even 3 in a row) never blocks automations: the offer may still go", () => {
  assert.deepEqual(autoDecision([], 1, now), { action: "send" });
  assert.deepEqual(autoDecision([clog("no_answer", hoursAgo(1), 1)], 1, now), { action: "send" });
  const three = [clog("no_answer", daysAgo(3), 1), clog("no_answer", daysAgo(2), 1), clog("no_answer", daysAgo(1), 1)];
  assert.deepEqual(autoDecision(three, 1, now), { action: "send" });
});
