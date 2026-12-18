import test from "node:test";
import assert from "node:assert/strict";
import { appxStats } from "../lib/appx-map.ts";
import { chartKey, forgetStudents, memo } from "../lib/memo.ts";
import { salesDays } from "../lib/sales-days.ts";
import { fmtDate } from "../lib/pure.ts";

test("table timestamps stay in the requested zone and format when the formatter is reused", () => {
  for (const zone of ["UTC", "Asia/Kolkata", "America/New_York", "UTC"]) {
    for (const time of [true, false, true]) {
      const d = new Date("2026-11-01T18:31:00Z");
      const expected = new Intl.DateTimeFormat("en-IN", { timeZone: zone, dateStyle: "medium", ...(time ? { timeStyle: "short", hour12: true } : {}) }).format(d);
      assert.equal(fmtDate(d, zone, time), expected.replace(/\b(am|pm)\b/, (x) => x.toUpperCase()));
    }
  }
  assert.equal(fmtDate(null), "—");
});

test("sales-only totals reproduce Appx charts through month boundaries and DST", () => {
  const rows = [
    { event: "purchase", created_at: new Date("2026-03-31T18:29:59Z"), payload: '{"paymentAmount":"₹1,050.50"}' },
    { event: "refund", created_at: new Date("2026-03-31T18:30:00Z"), payload: "amount=40" },
    { event: "purchase", created_at: new Date("2026-03-31T18:30:01Z"), payload: '{"data":{"price":"499"}}' },
    { event: "purchase", created_at: new Date("2026-11-01T05:00:00Z"), payload: "payment_amount=310" },
    { event: "purchase", created_at: new Date("2026-11-01T06:00:00Z"), payload: "" },
    { event: "contact", created_at: new Date("2026-11-02T00:00:00Z"), payload: "amount=600" },
  ];
  for (const tz of ["Asia/Kolkata", "Asia/Kathmandu", "America/New_York", "UTC"]) {
    const full = appxStats(rows, { tz }), days = salesDays(rows, tz);
    for (const s of full.series) {
      assert.equal(days.get(s.label)?.revenue, s.revenue);
      assert.equal(days.get(s.label)?.purchases, s.purchases);
    }
    for (const month of full.months) {
      const net = [...days].reduce((n, [key, d]) => key.startsWith(month.label) ? n + d.revenue - d.refunded : n, 0);
      assert.equal(net, month.net);
    }
  }
});

test("moving chart keys reuse a minute, respect scope, and only invalidate the workspace edited", async () => {
  const start = new Date("2026-11-01T00:00:00Z");
  const key = (ws: number, ms: number, zone = "UTC", source = "manual") => {
    const end = new Date(+start + ms);
    return chartKey("lc", ws, zone, "source=? AND created_at>=? AND created_at<?", [source, start, end], start, end);
  };
  assert.equal(key(1, 50), key(1, 59000));
  for (const other of [key(1, 60000), key(10, 50), key(1, 50, "Asia/Kolkata"), key(1, 50, "UTC", "appx")]) {
    assert.notEqual(key(1, 50), other);
  }
  let calls = 0;
  const read = (k: string) => memo(k, 60_000, async () => ++calls);
  assert.deepEqual(await Promise.all([read(key(1, 50)), read(key(1, 200)), read(key(10, 50)), read("dcall|1"), read("dcall|10")]), [1, 1, 2, 3, 4]);
  forgetStudents(1);
  assert.deepEqual(await Promise.all([read(key(1, 50)), read(key(10, 50)), read("dcall|1"), read("dcall|10")]), [5, 2, 6, 4]);
});

test("Overview recent results are reused and invalidated only for the edited workspace", async () => {
  let reads = 0;
  const read = (ws: number) => memo(`ov|${ws}|recent|today`, 60_000, async () => ++reads);
  assert.deepEqual(await Promise.all([read(91), read(91), read(92)]), [1, 1, 2]);
  forgetStudents(91);
  assert.deepEqual(await Promise.all([read(91), read(92)]), [3, 2]);
});
