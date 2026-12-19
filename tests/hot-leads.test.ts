import { test } from "node:test";
import assert from "node:assert/strict";
import { byCourse, didChips, filterHot, hotParams, topCourse, type HotRow } from "../lib/hot-leads-rules.ts";
import { HOT_MIN } from "../lib/intent.ts";

const now = new Date("2026-12-16T12:00:00Z"); // 17:30 in India
const tz = "Asia/Kolkata";
const hoursAgo = (h: number) => new Date(+now - h * 36e5);
const row = (o: Partial<HotRow> & { leadId: number }): HotRow => ({ score: 12, topCourseId: 1, courseIds: [1], lastAt: hoursAgo(1), activity: 2, paidCourseIds: [], call: "call_now", calledToday: false, ...o });

test("hotParams: defaults are the hot line, unpaid students, open calls, hottest first", () => {
  const f = hotParams({});
  assert.deepEqual(f, { course: null, min: HOT_MIN, student: "unpaid", active: "any", call: "open", sort: "score" });
});

test("hotParams: keeps valid values and drops the rest", () => {
  assert.deepEqual(hotParams({ course: "3", min: "15", student: "all", active: "7", call: "today", sort: "recent" }), { course: 3, min: 15, student: "all", active: "7", call: "today", sort: "recent" });
  const bad = hotParams({ course: "x", min: "-4", student: "rich", active: "9", call: "maybe", sort: "name" });
  assert.deepEqual(bad, { course: null, min: 0, student: "unpaid", active: "any", call: "open", sort: "score" });
  assert.equal(hotParams({ min: "5000" }).min, 999);
  assert.equal(hotParams({ min: "" }).min, HOT_MIN);
});

test("filterHot: student filter", () => {
  const rows = [row({ leadId: 1 }), row({ leadId: 2, paidCourseIds: [2] }), row({ leadId: 3, paidCourseIds: [1] })];
  assert.deepEqual(filterHot(rows, hotParams({}), now, tz).map((r) => r.leadId), [1]);
  assert.deepEqual(filterHot(rows, hotParams({ student: "paid_other" }), now, tz).map((r) => r.leadId), [2]);
  assert.deepEqual(filterHot(rows, hotParams({ student: "all" }), now, tz).map((r) => r.leadId).sort(), [1, 2, 3]);
});

test("filterHot: min score and course", () => {
  const rows = [row({ leadId: 1, score: 25 }), row({ leadId: 2, score: 11, courseIds: [1, 2] }), row({ leadId: 3, score: 30, topCourseId: 3, courseIds: [3] })];
  assert.deepEqual(filterHot(rows, hotParams({ min: "20" }), now, tz).map((r) => r.leadId), [3, 1]);
  assert.deepEqual(filterHot(rows, hotParams({ course: "2" }), now, tz).map((r) => r.leadId), [2]);
});

test("filterHot: active in", () => {
  const rows = [row({ leadId: 1, lastAt: hoursAgo(2) }), row({ leadId: 2, lastAt: hoursAgo(30) }), row({ leadId: 3, lastAt: hoursAgo(24 * 10) }), row({ leadId: 4, lastAt: null })];
  assert.deepEqual(filterHot(rows, hotParams({ active: "today" }), now, tz).map((r) => r.leadId), [1]);
  assert.deepEqual(filterHot(rows, hotParams({ active: "3" }), now, tz).map((r) => r.leadId).sort(), [1, 2]);
  assert.deepEqual(filterHot(rows, hotParams({ active: "30" }), now, tz).map((r) => r.leadId).sort(), [1, 2, 3]);
});

test("filterHot: call filter. Open hides no-answer (for a day), bought and closed", () => {
  const rows = [row({ leadId: 1 }), row({ leadId: 2, call: "retry", calledToday: true }), row({ leadId: 3, call: "interested", calledToday: true }), row({ leadId: 4, call: "closed" }), row({ leadId: 5, call: "bought" })];
  assert.deepEqual(filterHot(rows, hotParams({}), now, tz).map((r) => r.leadId).sort(), [1, 3]);
  assert.deepEqual(filterHot(rows, hotParams({ call: "now" }), now, tz).map((r) => r.leadId), [1]);
  assert.deepEqual(filterHot(rows, hotParams({ call: "today" }), now, tz).map((r) => r.leadId).sort(), [2, 3]);
  assert.equal(filterHot(rows, hotParams({ call: "all" }), now, tz).length, 5);
});

test("filterHot: sorts by score, by recent activity or by most activity", () => {
  const rows = [row({ leadId: 1, score: 15, lastAt: hoursAgo(5), activity: 9 }), row({ leadId: 2, score: 30, lastAt: hoursAgo(9), activity: 1 }), row({ leadId: 3, score: 15, lastAt: hoursAgo(1), activity: 4 })];
  assert.deepEqual(filterHot(rows, hotParams({}), now, tz).map((r) => r.leadId), [2, 3, 1]);
  assert.deepEqual(filterHot(rows, hotParams({ sort: "recent" }), now, tz).map((r) => r.leadId), [3, 1, 2]);
  assert.deepEqual(filterHot(rows, hotParams({ sort: "activity" }), now, tz).map((r) => r.leadId), [1, 3, 2]);
});

test("filterHot and byCourse with no rows (a new institute)", () => {
  assert.deepEqual(filterHot([], hotParams({}), now, tz), []);
  assert.deepEqual(byCourse([]), []);
});

test("byCourse counts each student's top course, most first", () => {
  const rows = [row({ leadId: 1, topCourseId: 2 }), row({ leadId: 2, topCourseId: 1 }), row({ leadId: 3, topCourseId: 2 }), row({ leadId: 4, topCourseId: null })];
  assert.deepEqual(byCourse(rows), [{ courseId: 2, n: 2 }, { courseId: 1, n: 1 }]);
});

test("didChips: what they did, biggest weight first, plural words", () => {
  assert.deepEqual(didChips({ demo: 1, cancelled: 1 }), ["1 cancelled payment", "1 demo"]);
  assert.deepEqual(didChips({ video: 3, test: 2, contact: 1 }), ["1 contact form", "2 tests", "3 videos"]);
  assert.deepEqual(didChips({}), []);
  assert.deepEqual(didChips({ video: 0 }), []);
});

test("topCourse: highest course score among courses not bought; ties go to the lower id; no-course signals never win", () => {
  assert.equal(topCourse(new Map<number | null, number>([[1, 5], [2, 12], [null, 30]]), []), 2);
  assert.equal(topCourse(new Map<number | null, number>([[1, 5], [2, 12]]), [2]), 1);
  assert.equal(topCourse(new Map<number | null, number>([[3, 7], [1, 7]]), []), 1);
  assert.equal(topCourse(new Map<number | null, number>([[1, 5]]), [1]), null);
  assert.equal(topCourse(new Map<number | null, number>([[1, 0]]), []), null);
  assert.equal(topCourse(new Map(), []), null);
});
