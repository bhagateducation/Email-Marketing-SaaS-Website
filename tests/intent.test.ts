import test from "node:test";
import assert from "node:assert/strict";
import { interest, readScoring, SCORING, signalsOf } from "../lib/intent.ts";

const now = new Date("2026-12-17T12:00:00Z"), ago = (d: number) => new Date(+now - d * 864e5);
const none = { signals: [], videos: [], bought: [] };
const vids = (n: number, course = "Army X", demo = false, at = now) => Array.from({ length: n }, () => ({ course, demo, at }));

test("no activity scores 0", () => assert.deepEqual(interest(none, SCORING, now), { total: 0, courses: [] }));
test("points halve every half-life", () => {
  const t = (d: number) => interest({ ...none, signals: [{ kind: "demo", course: "A", at: ago(d) }] }, SCORING, now).total;
  assert.deepEqual([t(0), t(SCORING.halfLife), t(2 * SCORING.halfLife)], [25, 12.5, 6.25]);
  assert.equal(t(-1), 25); // a clock a little ahead never adds points
});
test("a cancelled payment alone is hot, one demo is warm", () => {
  assert.ok(interest({ ...none, signals: [{ kind: "cancelled", course: "A", at: now }] }, SCORING, now).total >= 50);
  const demo = interest({ ...none, signals: [{ kind: "demo", course: "A", at: now }] }, SCORING, now).total;
  assert.ok(demo >= 25 && demo < 50);
});
test("a bought course scores nothing, another course still does; the app's * and capitals do not split a course", () => {
  const r = interest({ signals: [{ kind: "cancelled", course: "Army X - 2027", at: now }, { kind: "demo", course: "NDA", at: now }], videos: vids(2, "ARMY X - 2027*"), bought: ["Army X - 2027"] }, SCORING, now);
  assert.equal(r.total, 25);
  assert.deepEqual(r.courses.map((c) => [c.course, c.points, c.has]), [["NDA", 25, null], ["Army X - 2027", 0, "bought"]]);
});
test("8 different classes = already has the course; demo classes never count towards that; 0 switches it off", () => {
  assert.equal(interest({ ...none, videos: vids(7) }, SCORING, now).courses[0].has, null);
  assert.deepEqual(interest({ ...none, videos: vids(8) }, SCORING, now).courses[0], { course: "Army X", videos: 8, has: "videos", points: 0 });
  assert.equal(interest({ ...none, videos: vids(9, "Army X", true) }, SCORING, now).courses[0].has, null);
  assert.equal(interest({ ...none, videos: vids(9) }, { ...SCORING, accessVideos: 0 }, now).courses[0].has, null);
});
test("videos with no course name never count as owning a course", () => assert.equal(interest({ ...none, videos: vids(20, "") }, SCORING, now).courses[0].has, null));
test("signals of each event", () => {
  const b = { marks: "", total: "", status: "" };
  assert.deepEqual(signalsOf("demo-lead", { ...b, status: "Hot" }), ["demo", "hot"]);
  assert.deepEqual(signalsOf("payment-cancelled", b), ["cancelled"]);
  assert.deepEqual(signalsOf("test-submitted", { ...b, marks: "80", total: "100" }), ["test-high"]);
  assert.deepEqual(signalsOf("test-submitted", { ...b, marks: "20", total: "100" }), ["test"]);
  for (const e of ["signup", "purchase", "refund"]) assert.deepEqual(signalsOf(e, { ...b, status: "hot" }), []);
});
test("settings: bad or missing values fall back, numbers stay in range", () => {
  assert.deepEqual(readScoring(null), SCORING);
  assert.deepEqual(readScoring("{bad"), SCORING);
  assert.deepEqual(readScoring(JSON.stringify({ video: 500, demo: -3, halfLife: 0, test: "x", contact: "" })), { ...SCORING, video: 100, demo: 0, halfLife: 1 });
});

const sig = (kind: "demo" | "test" | "test-high" | "cancelled" | "contact" | "hot", course: string, d = 0) => ({ kind, course, at: ago(d) });
test("looking around never makes anyone hot, even when new this week: demos, tests and videos share one limit", () => {
  const busy = { ...none, signals: [...Array.from({ length: 20 }, (_, i) => sig("test-high", "", i / 4)), ...["A", "B", "C"].map((c) => sig("demo", c))], videos: vids(7, "D") };
  const r = interest(busy, SCORING, now);
  assert.equal(r.total, SCORING.looking);
  assert.ok(r.total + 10 < 50);
  assert.equal(r.courses.reduce((n, c) => n + c.points, 0), r.total);
});
test("looking around at a course they have does not use up the limit", () => {
  assert.equal(interest({ ...none, signals: [sig("demo", "Mine"), sig("test", "Mine"), sig("demo", "New", 0.01)], bought: ["Mine"] }, { ...SCORING, halfLife: 60 }, now).courses.find((c) => c.course === "New")!.points.toFixed(0), "25");
});
test("trying to pay again for the same course counts once, the newest; another course adds", () => {
  const t = (...s: ReturnType<typeof sig>[]) => interest({ ...none, signals: s }, SCORING, now).total;
  assert.equal(t(sig("cancelled", "A", 5), sig("cancelled", "A", 0), sig("cancelled", "A", 1)), SCORING.cancelled);
  assert.equal(t(sig("cancelled", "A"), sig("cancelled", "B")), 2 * SCORING.cancelled);
});
test("the stored total faded by the database equals working it out again later", () => {
  const a = { ...none, signals: [sig("cancelled", "A", 3), sig("cancelled", "A", 1), sig("demo", "B", 2), sig("demo", "C", 4), sig("test", "", 6)] }, later = new Date(+now + 9 * 864e5);
  assert.ok(Math.abs(interest(a, SCORING, now).total * 0.5 ** (9 / SCORING.halfLife) - interest(a, SCORING, later).total) < 1e-9);
});
