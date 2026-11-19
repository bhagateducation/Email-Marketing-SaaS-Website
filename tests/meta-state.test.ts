import { test } from "node:test";
import assert from "node:assert/strict";
import { attributeSales, metaNumbers, purchaseOrigin, readState, scaleNumbers, signState } from "../lib/pure.ts";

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

test("Meta numbers: ratios from totals, duplicate action types not summed, scaling keeps ratios", () => {
  const n = metaNumbers({ spend: "500", impressions: "10000", reach: "4000", clicks: "200", inline_link_clicks: "150",
    actions: [{ action_type: "lead", value: "10" }, { action_type: "onsite_conversion.lead_grouped", value: "10" }, { action_type: "purchase", value: "2" }, { action_type: "omni_purchase", value: "3" }],
    action_values: [{ action_type: "omni_purchase", value: "1497" }] });
  assert.equal(n.leads, 10); assert.equal(n.purchases, 3); assert.equal(n.value, 1497);
  assert.equal(n.ctr, 2); assert.equal(n.cpc, 2.5); assert.equal(n.cpm, 50); assert.equal(n.frequency, 2.5); assert.equal(n.cpl, 50);
  const half = scaleNumbers(n, 0.5);
  assert.equal(half.spend, 250); assert.equal(half.ctr, 2); assert.equal(half.cpl, 50);
  assert.deepEqual(metaNumbers({}).cpc, 0);
});

test("purchase origin: tagged links and lead forms are tracked, new signups on ad days are likely, the rest general", () => {
  const ads = new Set(["2026-11-10"]);
  assert.equal(purchaseOrigin({ source: "landing_page", utmSource: "facebook", signupDay: "2026-11-01", buyDay: "2026-11-20" }, ads), "tracked");
  assert.equal(purchaseOrigin({ source: "meta_lead", signupDay: "2026-11-01", buyDay: "2026-11-02" }, ads), "tracked");
  assert.equal(purchaseOrigin({ source: "appx_signup", signupDay: "2026-11-10", buyDay: "2026-11-12" }, ads), "likely");
  assert.equal(purchaseOrigin({ source: "appx_signup", signupDay: "2026-11-10", buyDay: "2026-12-25" }, ads), "general");
  assert.equal(purchaseOrigin({ source: "appx_signup", signupDay: "2026-11-11", buyDay: "2026-11-12" }, ads), "general");
  assert.equal(purchaseOrigin({ source: "appx", signupDay: "2026-11-10", buyDay: "2026-11-10" }, ads), "general");
});
