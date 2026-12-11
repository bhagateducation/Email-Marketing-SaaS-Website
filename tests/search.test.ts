import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneKey, searchSql } from "../lib/search.ts";

test("email searches use the email index as a prefix, with % and _ typed as plain characters", () => {
  assert.deepEqual(searchSql("Kapil@Gm"), { sql: "l.email LIKE ?", params: ["kapil@gm%"] });
  assert.deepEqual(searchSql("a_b@x")?.params, ["a\\_b@x%"]);
});
test("phone numbers match on their last 10 digits whatever the format", () => {
  assert.deepEqual(searchSql("+91 91312-99091"), { sql: "l.phone_key = ?", params: ["9131299091"] });
  assert.deepEqual(searchSql("9131299091"), { sql: "l.phone_key = ?", params: ["9131299091"] });
  assert.deepEqual(searchSql("91312"), { sql: "l.phone_key LIKE ?", params: ["91312%"] });
  assert.equal(phoneKey("+91 (913) 129-9091"), "9131299091");
  assert.equal(phoneKey("12"), "");
});
test("names use the full-text index: every word must start a word in the name or email", () => {
  assert.deepEqual(searchSql("Kapil Dhurvey"), { sql: "MATCH(l.name, l.email) AGAINST (? IN BOOLEAN MODE)", params: ["+kapil* +dhurvey*"] });
  // Boolean-mode operators typed by the user are never passed through.
  assert.deepEqual(searchSql('"sharma" -(@'.replace("@", ""))?.params, ["+sharma*"]);
  assert.deepEqual(searchSql("verma~ <singh>")?.params, ["+verma* +singh*"]);
  assert.deepEqual(searchSql("Ravi K"), { sql: "MATCH(l.name, l.email) AGAINST (? IN BOOLEAN MODE) AND l.name LIKE ?", params: ["+ravi*", "%k%"] });
});
test("very short words fall back to a name prefix; empty search adds no condition", () => {
  assert.deepEqual(searchSql("ab"), { sql: "l.name LIKE ?", params: ["ab%"] });
  assert.equal(searchSql("   "), null);
  assert.equal(searchSql("12")?.sql, "l.name LIKE ?");
});
