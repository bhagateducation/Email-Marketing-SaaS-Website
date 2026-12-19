import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSort, sortLinks, type SortCols } from "../lib/table-sort.ts";

const COLS: SortCols = { name: ["l.name", "asc"], added: ["l.id", "desc"] };

test("pickSort only accepts whitelisted keys", () => {
  assert.equal(pickSort(COLS, undefined), null);
  assert.equal(pickSort(COLS, "l.id; DROP TABLE leads"), null);
  assert.equal(pickSort(COLS, "constructor"), null);
  assert.deepEqual(pickSort(COLS, "name"), { key: "name", dir: "asc", sql: "l.name ASC" });
});

test("pickSort uses the URL direction, else the column's own", () => {
  assert.equal(pickSort(COLS, "added")!.sql, "l.id DESC");
  assert.equal(pickSort(COLS, "added", "asc")!.sql, "l.id ASC");
  assert.equal(pickSort(COLS, "added", "sideways")!.sql, "l.id DESC");
});

test("sortLinks flips the current column and leaves unsortable columns null", () => {
  const cur = pickSort(COLS, "name", "asc");
  const links = sortLinks(["name", null, "added", "nope"], COLS, cur, (s, d) => `?sort=${s}&dir=${d}`);
  assert.deepEqual(links, [{ href: "?sort=name&dir=desc", on: "asc" }, null, { href: "?sort=added&dir=desc", on: undefined }, null]);
});
