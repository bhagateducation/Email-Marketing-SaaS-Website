import test from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, actionNames, activityWindow, audienceQuery, audienceRule, readAudience } from "../lib/audience.ts";

const now = new Date("2026-12-17T11:00:00Z");
const rule = (sp: Record<string, string>) => audienceRule(sp, "", "Asia/Kolkata")!;

test("rolling audience windows use workspace calendar days; custom includes the last day", () => {
  assert.equal(activityWindow(rule({ range: "3" }), now).from.toISOString(), "2026-12-14T18:30:00.000Z");
  assert.equal(activityWindow(rule({ range: "14" }), now).from.toISOString(), "2026-12-03T18:30:00.000Z");
  const dst = audienceRule({ range: "custom", from: "2026-11-01", to: "2026-11-01" }, "", "America/New_York")!;
  const { from, to } = activityWindow(dst, now);
  assert.equal(+to - +from, 25 * 3600_000);
});

test("invalid audience filters and damaged saved segments fail closed", () => {
  assert.equal(readAudience("{"), undefined);
  assert.equal(readAudience("{}"), undefined);
  assert.equal(readAudience(JSON.stringify({ ...rule({}), version: 9 })), undefined);
  assert.equal(readAudience(JSON.stringify({ ...rule({}), tz: "Wrong/Zone" })), undefined);
  assert.equal(rule({ range: "custom", from: "2026-02-31", to: "2026-03-01" }), undefined);
  assert.equal(rule({ range: "custom", from: "2026-02-28", to: "2026-02-27" }), undefined);
  assert.equal(rule({ course: "1 OR 1=1" }), undefined);
  assert.equal(rule({ did: "unexpected" }), undefined);
  assert.equal(rule({ min: "11" }), undefined);
  assert.equal(rule({ min: "0" }), undefined);
});

test("the same workspace and parameters constrain list, count and campaign membership for every inclusion/exclusion pair", () => {
  for (const did of ["", ...Object.keys(ACTIONS)]) {
    for (const without of ["", ...Object.keys(ACTIONS)]) {
      const r = audienceRule({ did, without, q: "user@example.test", course: "17", claim: "no", answered: "yes", joined: "no", min: "2" }, "digital", "Asia/Kolkata")!;
      assert.deepEqual(readAudience(JSON.stringify(r)), r);
      const query = audienceQuery(42, r, now);
      for (const sql of [query.list, query.stats, query.ids]) {
        assert.equal(sql.match(/\?/g)?.length, query.params.length);
        assert.ok(sql.includes("l.workspace_id=?"));
        assert.ok(sql.includes("pc.workspace_id=?"));
        assert.ok(sql.includes("claims.lead_id IS NULL"));
        assert.ok(sql.includes("calls.lead_id IS NOT NULL"));
        assert.ok(!sql.includes("user@example.test"));
        assert.equal(sql.includes("SUM(ev.action_key=?)=0"), !!without);
        assert.equal(sql.includes("own.course_id=?"), did !== "purchase");
      }
      assert.ok(query.params.includes("digital"));
      assert.ok(query.params.includes("user@example.test%"));
    }
  }
});

test("video activity uses distinct lessons and the last-view index, never lifetime views", () => {
  const query = audienceQuery(1, rule({ did: "video", course: "2", owners: "1" }), now);
  assert.match(query.list, /video_views v/);
  assert.match(query.list, /v\.last_at>=\?/);
  assert.doesNotMatch(query.list, /v\.views|inbound_events|intent_signals|own\.course_id/);
  assert.equal(actionNames("video,demo"), "Watched a video, Demo request");
});
