import test from "node:test";
import assert from "node:assert/strict";
import { deliveryCheck, failureCheck, type Delivery } from "../lib/appx-health.ts";
import { APPX_EVENTS, APPX_KEYS, isAppxEvent, normalize, parseWhen, paymentAmount, scoreBand } from "../lib/appx-map.ts";

test("Appx accepts field names from existing receivers and the CMS", () => {
  const sale = normalize({ number: "9000000001", item: "Mock tests", amount: "₹500", mode: "upi", time: "2026-01-02", coupon: "OFF" });
  assert.deepEqual([sale.phone, sale.course, sale.amount, sale.mode, sale.when, sale.coupon], ["9000000001", "Mock tests", 500, "upi", "2026-01-02", "OFF"]);
  const view = normalize({ "Student Name": "Asha", "Student Email": "A@X.TEST", "Student Phone": "9000000001", title: "Demo", time: "2026-01-02 10:20:45" }, "video-watched");
  assert.deepEqual([view.email, view.phone, view.video, view.course, view.when], ["a@x.test", "9000000001", "Demo", "", "2026-01-02 10:20:45"]);
  assert.equal(normalize({ testname: "Mock" }).test, "Mock");
  assert.equal(normalize({ title: "Series 1", testSeriesName: "Maths" }, "test-uploaded").test, "Series 1");
  assert.equal(paymentAmount({ paymentAmount: "1,250", amount: "500" }), 1250);
  assert.equal(scoreBand("", "100"), null);
  assert.equal(scoreBand("0", "100")?.band, "low");
  assert.equal(parseWhen("21/01/2026 2:09:17 pm")?.toISOString(), "2026-01-21T08:39:17.000Z");
  assert.equal(parseWhen("2026-01-21 14:09:17")?.toISOString(), "2026-01-21T08:39:17.000Z");
});

test("each supported event has a distinct setup key per field", () => {
  for (const event of Object.keys(APPX_EVENTS)) {
    assert.ok(isAppxEvent(event));
    const keys = APPX_KEYS[event].map(([key]) => key);
    assert.ok(keys.length);
    assert.equal(new Set(keys).size, keys.length);
  }
  assert.equal(isAppxEvent("constructor"), false);
  assert.equal(isAppxEvent(null), false);
});

test("health distinguishes missing history, old failures, silence and low volume", () => {
  const now = Date.UTC(2026, 11, 1, 10);
  const at = (hours: number) => new Date(now - hours * 36e5);
  const row: Delivery = { last: at(2), lastBad: null, received: 4, rejected: 0, priorWeek: 70 };
  assert.equal(deliveryCheck("signup", row, now).state, "OK");
  assert.equal(deliveryCheck("signup", { ...row, last: null }, now).state, "Waiting");
  assert.equal(deliveryCheck("signup", { ...row, received: 3 }, now).state, "Warning");
  assert.equal(deliveryCheck("signup", { ...row, rejected: 1, lastBad: at(1) }, now).state, "Down");
  assert.equal(deliveryCheck("signup", { ...row, rejected: 1, lastBad: at(4) }, now).state, "Warning");
  assert.equal(deliveryCheck("purchase", { ...row, last: at(3) }, now).state, "Down");
  assert.equal(deliveryCheck("test-submitted", { ...row, last: at(5) }, now).state, "OK");
  assert.equal(deliveryCheck("test-submitted", { ...row, last: at(6) }, now).state, "Down");
  assert.equal(deliveryCheck("payment-cancelled", { ...row, last: at(23) }, now).state, "OK");
  assert.equal(deliveryCheck("payment-cancelled", { ...row, last: at(24) }, now).state, "Down");
  assert.equal(deliveryCheck("refund", { ...row, last: at(240) }, now).state, "OK");
  assert.deepEqual([failureCheck(0, 0), failureCheck(99, 1), failureCheck(97, 3), failureCheck(90, 10)], ["Waiting", "OK", "Warning", "Down"]);
});
