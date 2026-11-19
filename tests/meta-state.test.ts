import { test } from "node:test";
import assert from "node:assert/strict";
import { attributeSales, readState, signState } from "../lib/pure.ts";

test("Facebook login state: round trip, tamper, wrong secret, expiry", () => {
  const st = signState("s3cret", 12, 34, 1_000);
  assert.deepEqual(readState("s3cret", st, 2_000), { wsId: 12, userId: 34 });
  assert.equal(readState("other", st, 2_000), null);
  assert.equal(readState("s3cret", st.replace("12.", "13."), 2_000), null);
  assert.equal(readState("s3cret", st, 1_000 + 16 * 60_000), null);
  assert.equal(readState("s3cret", "garbage", 2_000), null);
});

test("ad sales: same-day credit split by spend, day-before fallback, other courses ignored", () => {
  const runs = [
    { key: "A", course: "Navy MR", day: "2026-11-10", spend: 300 },
    { key: "B", course: "navy mr", day: "2026-11-10", spend: 100 },
    { key: "C", course: "Army GD", day: "2026-11-09", spend: 50 },
  ];
  const r = attributeSales(runs, [
    { course: "Navy MR", day: "2026-11-10", n: 4, amount: 4000 },
    { course: "Army GD", day: "2026-11-10", n: 1, amount: 500 },
    { course: "Army GD", day: "2026-11-12", n: 1, amount: 500 },
    { course: "Airforce", day: "2026-11-10", n: 2, amount: 900 },
  ]);
  assert.deepEqual(r.A, { sales: 3, revenue: 3000 });
  assert.deepEqual(r.B, { sales: 1, revenue: 1000 });
  assert.deepEqual(r.C, { sales: 1, revenue: 500 });
  // A whole-app campaign (no course) gets only the sales no course campaign claimed.
  const w = attributeSales([...runs, { key: "APP", course: "", day: "2026-11-10", spend: 10 }], [
    { course: "Navy MR", day: "2026-11-10", n: 4, amount: 4000 },
    { course: "Airforce", day: "2026-11-10", n: 2, amount: 900 },
  ]);
  assert.deepEqual(w.APP, { sales: 2, revenue: 900 });
  assert.deepEqual(w.A, { sales: 3, revenue: 3000 });
});
