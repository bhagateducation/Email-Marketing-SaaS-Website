import { test } from "node:test";
import assert from "node:assert/strict";
import { ttlCache } from "../lib/memo.ts";

test("ttlCache returns a value before it expires and undefined after", () => {
  let t = 1000;
  const c = ttlCache<string, number>(15_000, () => t);
  c.set("sid|ws", 7);
  assert.equal(c.get("sid|ws"), 7);
  t += 14_999;
  assert.equal(c.get("sid|ws"), 7);
  t += 1;
  assert.equal(c.get("sid|ws"), undefined);
  assert.equal(c.get("sid|ws"), undefined); // stays gone
});

test("ttlCache misses an unknown key and set refreshes the expiry", () => {
  let t = 0;
  const c = ttlCache<string, string>(100, () => t);
  assert.equal(c.get("nope"), undefined);
  c.set("k", "a");
  t = 90;
  c.set("k", "b");
  t = 150;
  assert.equal(c.get("k"), "b");
  t = 190;
  assert.equal(c.get("k"), undefined);
});

test("ttlCache drop removes only the matching keys", () => {
  const c = ttlCache<string, number>(60_000);
  c.set("s1|ws:1", 1);
  c.set("s2|ws:1", 2);
  c.set("s1|ws:2", 3);
  c.drop((k) => k.endsWith("|ws:1"));
  assert.equal(c.get("s1|ws:1"), undefined);
  assert.equal(c.get("s2|ws:1"), undefined);
  assert.equal(c.get("s1|ws:2"), 3);
  c.drop((k) => k.startsWith("s1|"));
  assert.equal(c.get("s1|ws:2"), undefined);
});

test("ttlCache works with object keys", () => {
  const c = ttlCache<{ id: number }, string>(1000);
  const k = { id: 1 };
  c.set(k, "x");
  assert.equal(c.get(k), "x");
  c.drop((key) => key.id === 1);
  assert.equal(c.get(k), undefined);
});

test("writes to the tables behind workspace access are recognised, reads and other tables are not", async () => {
  const { watchedTable } = await import("../lib/db.ts");
  assert.equal(watchedTable("UPDATE memberships SET status='revoked' WHERE id=?"), "memberships");
  assert.equal(watchedTable("  update workspaces SET status='suspended' WHERE id=?"), "workspaces");
  assert.equal(watchedTable("DELETE FROM permission_groups WHERE id=?"), "permission_groups");
  assert.equal(watchedTable("INSERT INTO support_sessions (staff_id) VALUES (?)"), "support_sessions");
  assert.equal(watchedTable("INSERT IGNORE INTO memberships (a) VALUES (?)"), "memberships");
  assert.equal(watchedTable("SELECT * FROM workspaces WHERE slug=?"), null);
  assert.equal(watchedTable("UPDATE workspaces_extra SET x=1"), null);
  assert.equal(watchedTable("UPDATE leads SET status=? WHERE workspace_id=?"), null);
  assert.equal(watchedTable("INSERT INTO sessions (id) VALUES (?)"), null);
});
