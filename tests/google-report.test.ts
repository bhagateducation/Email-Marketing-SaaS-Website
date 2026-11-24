import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanReport, gSum } from "../lib/google-report.ts";

test("cleanReport keeps per-campaign networks, keywords and search terms, and drops bad values", () => {
  const r = cleanReport({
    cnet: [{ d: "2026-11-01", k: "123|SEARCH", cost: 50, clk: 4 }, { d: "bad", k: "x" }],
    kw: [{ c: "123", g: "9", text: "army course", match: "PHRASE", status: "ENABLED", qs: 42, imp: 100, clk: 5, cost: -3, conv: 1 }],
    terms: [{ c: "123", text: "demo coaching app", imp: 10, clk: 2, cost: 8, conv: 0 }],
  }, "1", "INR");
  assert.equal(r.cnet!.length, 1);
  assert.equal(gSum(r.cnet!, "2026-11-01", "2026-11-01").get("123|SEARCH")!.cost, 50);
  assert.equal(r.kw![0].qs, 10);
  assert.equal(r.kw![0].cost, 0);
  assert.equal(r.terms![0].text, "demo coaching app");
  assert.deepEqual(cleanReport({}, "1", "INR").kw, []);
});
