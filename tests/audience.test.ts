import { test } from "node:test";
import assert from "node:assert/strict";
import { AUD_DAYS, audienceSql, audienceQuery, parseAudience, type AudienceFilter } from "../lib/audience.ts";

const now = new Date("2026-12-16T12:00:00Z");
const base: AudienceFilter = { courseId: null, did: [], didNot: [], days: 7, paid: "all", minTimes: 1, signedUp: "any", owners: false };
const placeholders = (sql: string) => (sql.match(/\?/g) ?? []).length;

test("parseAudience: defaults for an empty or unreadable input", () => {
  assert.deepEqual(parseAudience({}), base);
  assert.deepEqual(parseAudience(null), base);
  assert.deepEqual(parseAudience("not json"), base);
});

test("parseAudience: keeps only whitelisted events, days, paid values and clamps times", () => {
  const f = parseAudience({ did: ["demo", "video", "demo'; DROP TABLE leads;--"], didNot: "purchased,bogus", days: "30", paid: "unpaid", minTimes: "99", course: "12", signedUp: "in", owners: "1" });
  assert.deepEqual(f, { courseId: 12, did: ["demo", "video"], didNot: ["purchased"], days: 30, paid: "unpaid", minTimes: 10, signedUp: "in", owners: true });
  const g = parseAudience({ days: "8", paid: "x' OR 1=1", minTimes: "-3", course: "1 OR 1=1", signedUp: "evil" });
  assert.equal(g.days, 7);
  assert.equal(g.paid, "all");
  assert.equal(g.minTimes, 1);
  assert.equal(g.courseId, null);
  assert.equal(g.signedUp, "any");
  assert.ok(AUD_DAYS.includes(1) && AUD_DAYS.includes(90));
});

test("parseAudience: an event both done and not done is kept only under did", () => {
  const f = parseAudience({ did: "demo", didNot: "demo,purchased" });
  assert.deepEqual(f.did, ["demo"]);
  assert.deepEqual(f.didNot, ["purchased"]);
});

test("parseAudience reads a saved filter (JSON text) the same as an object", () => {
  const o = { courseId: 4, did: ["test"], didNot: [], days: 14, paid: "paid", minTimes: 2, signedUp: "before", owners: false };
  assert.deepEqual(parseAudience(JSON.stringify(o)), o);
  assert.deepEqual(parseAudience(o), o);
});

test("audienceSql: any activity, every value is a parameter, workspace first", () => {
  const { sql, params } = audienceSql(7, base, now);
  const from = new Date(+now - 7 * 864e5);
  assert.equal(placeholders(sql), params.length);
  // events: signals (ws, from, to, 5 kinds), purchases (ws, from, to); then leads workspace; then min times
  assert.deepEqual(params, [7, from, now, "demo", "video", "cancelled", "test", "contact", 7, from, now, 7, 1]);
  assert.match(sql, /s\.workspace_id = \?/);
  assert.match(sql, /e\.workspace_id = \?/);
  assert.match(sql, /l\.workspace_id = \?/);
  assert.match(sql, /HAVING COUNT\(\*\) >= \?/);
  assert.doesNotMatch(sql, /NOT EXISTS/);
});

test("audienceSql: didNot makes a NOT EXISTS clause in the same dates, params in order", () => {
  const f: AudienceFilter = { ...base, courseId: 3, did: ["demo"], didNot: ["cancelled", "purchased"], paid: "unpaid", minTimes: 2 };
  const { sql, params } = audienceSql(9, f, now);
  const from = new Date(+now - 7 * 864e5);
  assert.equal(placeholders(sql), params.length);
  assert.equal((sql.match(/NOT EXISTS/g) ?? []).length, 4); // unpaid + not cancelled + not purchased + not owning the course
  assert.deepEqual(params, [
    9, from, now, "demo", 3, // demo signals on course 3
    9, // leads workspace
    "cancelled", from, now, 3, // did not: signals
    from, now, 3, // did not: purchases
    3, // does not own the course
    2, // at least 2 times
  ]);
  assert.doesNotMatch(sql, /UNION ALL/); // purchases are not part of "did"
});

test("audienceSql: purchased only reads enrollments; owners are kept when purchased is ticked", () => {
  const { sql, params } = audienceSql(1, { ...base, courseId: 5, did: ["purchased"], paid: "paid" }, now);
  assert.equal(placeholders(sql), params.length);
  assert.doesNotMatch(sql, /intent_signals s WHERE/);
  assert.match(sql, /FROM enrollments e WHERE/);
  assert.doesNotMatch(sql, /oe\.course_id/);
  assert.match(sql, /AND EXISTS \(SELECT 1 FROM enrollments pe/);
  // "Purchased" counts only enrollments that still stand, as the paid flag does (a refunded one is not a purchase here)
  assert.match(sql, /FROM enrollments e WHERE e\.workspace_id = \? AND e\.status = 'active'/);
  const not = audienceSql(1, { ...base, didNot: ["purchased"] }, now).sql;
  assert.match(not, /FROM enrollments e2 WHERE e2\.workspace_id = l\.workspace_id AND e2\.lead_id = l\.id AND e2\.status = 'active'/);
});

test("audienceSql: include owners drops the owner exclusion; no course means no owner clause", () => {
  assert.doesNotMatch(audienceSql(1, { ...base, courseId: 5, owners: true }, now).sql, /oe\.course_id/);
  assert.doesNotMatch(audienceSql(1, { ...base, owners: false }, now).sql, /oe\.course_id/);
  assert.match(audienceSql(1, { ...base, courseId: 5 }, now).sql, /oe\.course_id = \?/);
});

test("audienceSql: signed up in or before the window", () => {
  const from = new Date(+now - 30 * 864e5);
  const a = audienceSql(1, { ...base, days: 30, signedUp: "in" }, now);
  assert.match(a.sql, /l\.created_at >= \? AND l\.created_at < \?/);
  assert.ok(a.params.some((p) => p instanceof Date && +p === +from));
  const b = audienceSql(1, { ...base, days: 30, signedUp: "before" }, now);
  assert.match(b.sql, /l\.created_at < \?/);
  assert.equal(placeholders(b.sql), b.params.length);
});

test("audienceSql never puts input text in the SQL, even when called with an unchecked filter", () => {
  const evil = "x') OR 1=1; DROP TABLE leads;--";
  const f = { ...base, did: [evil], didNot: [evil], paid: evil, signedUp: evil, courseId: evil, minTimes: evil, days: evil } as unknown as AudienceFilter;
  const { sql, params } = audienceSql(1, f, now);
  assert.doesNotMatch(sql, /DROP|OR 1=1/);
  assert.equal(placeholders(sql), params.length);
  assert.ok(!params.includes(evil));
  assert.equal(params[0], 1);
});

test("audienceQuery round-trips through parseAudience", () => {
  const f: AudienceFilter = { courseId: 2, did: ["demo", "video"], didNot: ["purchased"], days: 14, paid: "unpaid", minTimes: 3, signedUp: "in", owners: true };
  const sp = Object.fromEntries(new URLSearchParams(audienceQuery(f)));
  assert.deepEqual(parseAudience(sp), f);
  assert.equal(audienceQuery(base), "");
});
