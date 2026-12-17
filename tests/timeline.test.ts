import { test } from "node:test";
import assert from "node:assert/strict";
import { activityKind, byDay, kindParam, kindsPresent, TIMELINE_KINDS, type TimelineEvent } from "../lib/timeline.ts";

const tz = "Asia/Kolkata";
const ev = (kind: TimelineEvent["kind"], iso: string, title = kind): TimelineEvent => ({ kind, at: new Date(iso), title });

test("activityKind maps stored activity types to timeline kinds", () => {
  assert.equal(activityKind("appx.signup"), "signup");
  assert.equal(activityKind("lead.created"), "signup");
  assert.equal(activityKind("form.submitted"), "signup");
  assert.equal(activityKind("appx.demo"), "demo");
  assert.equal(activityKind("appx.video"), "video");
  assert.equal(activityKind("appx.payment_cancelled"), "purchase");
  assert.equal(activityKind("appx.refund"), "purchase");
  assert.equal(activityKind("note"), "other");
  assert.equal(activityKind("appx.test_submitted"), "other");
  // Purchases come from the enrollments table (with the amount), so these two would only repeat them.
  assert.equal(activityKind("appx.purchase"), null);
  assert.equal(activityKind("enrolled"), null);
});

test("kindParam accepts only the filter chips", () => {
  assert.deepEqual(TIMELINE_KINDS, ["signup", "video", "demo", "purchase", "email", "whatsapp", "call"]);
  assert.equal(kindParam("video"), "video");
  assert.equal(kindParam("whatsapp"), "whatsapp");
  assert.equal(kindParam("other"), null);
  assert.equal(kindParam(undefined), null);
  assert.equal(kindParam("<script>"), null);
});

test("kindsPresent: a tab only for kinds that happened, in chip order, with counts", () => {
  const events = [ev("purchase", "2026-12-16T10:00:00Z"), ev("demo", "2026-12-16T09:00:00Z"), ev("demo", "2026-12-15T09:00:00Z"), ev("other", "2026-12-14T09:00:00Z")];
  assert.deepEqual(kindsPresent(events), [{ kind: "demo", n: 2 }, { kind: "purchase", n: 1 }]);
  assert.deepEqual(kindsPresent([]), []);
});

test("byDay groups newest first by the day in the workspace's timezone", () => {
  // 20:00 UTC on the 15th is 01:30 on the 16th in India.
  const events = [ev("demo", "2026-12-15T20:00:00Z", "late"), ev("video", "2026-12-16T05:00:00Z", "morning"), ev("signup", "2026-12-15T10:00:00Z", "earlier")];
  const days = byDay(events, tz);
  assert.deepEqual(days.map((d) => d.day), ["2026-12-16", "2026-12-15"]);
  assert.deepEqual(days[0].events.map((e) => e.title), ["morning", "late"]);
  assert.deepEqual(days[1].events.map((e) => e.title), ["earlier"]);
  assert.deepEqual(byDay([], tz), []);
});
