import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFor, csvCell, discounted, hashPassword, hmac, nextTimeInZone, parseCsv, personalize, toLocalInput, totp, verifyHmac, verifyPassword, verifyTotp, zonedToUtc } from "../lib/pure.ts";

const day = 864e5, now = new Date("2026-11-16T10:00:00Z");
const ws = (o: object) => ({ status: "active", trial_ends_at: null, current_period_end: null, cancel_at_period_end: 0, grace_ends_at: null, override_until: null, ...o });

test("csv: quotes, embedded commas/newlines, BOM, blank rows", () => {
  assert.deepEqual(parseCsv('﻿name,email\r\n"Rao, Meenal","m@x.in"\n\n"a ""b""\nc",z'), [["name", "email"], ["Rao, Meenal", "m@x.in"], ['a "b"\nc', "z"]]);
});
test("csv export neutralises spreadsheet formulas", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
test("personalize: value, fallback, escaping", () => {
  assert.equal(personalize("Hi {{first_name|there}}, {{course}}!", { first_name: "", course: "<NDA>" }), "Hi there, &lt;NDA&gt;!");
  assert.equal(personalize("{{ first_name | friend }}", { first_name: "Asha" }, false), "Asha");
});
test("passwords and signatures", () => {
  const h = hashPassword("correct horse 42");
  assert.ok(verifyPassword("correct horse 42", h));
  assert.ok(!verifyPassword("wrong", h));
  assert.ok(verifyHmac("s", "body", hmac("s", "body")));
  assert.ok(!verifyHmac("s", "body2", hmac("s", "body")));
  assert.ok(!verifyHmac("s", "body", null));
});
test("totp matches RFC 6238 vector and tolerates one step of drift", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // base32 of "12345678901234567890"
  assert.equal(totp(secret, 59000), "287082");
  assert.ok(verifyTotp(secret, "287082", 59000 + 30000));
  assert.ok(!verifyTotp(secret, "287082", 59000 + 120000));
});
test("workspace access follows verified billing state", () => {
  assert.equal(accessFor(ws({}), now), "full");
  assert.equal(accessFor(ws({ status: "suspended", override_until: new Date(+now + day) }), now), "blocked");
  assert.equal(accessFor(ws({ status: "trialing", trial_ends_at: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "trialing", trial_ends_at: new Date(+now - day) }), now), "readonly");
  assert.equal(accessFor(ws({ status: "past_due", grace_ends_at: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "past_due", grace_ends_at: new Date(+now - day) }), now), "readonly");
  assert.equal(accessFor(ws({ status: "cancelled", current_period_end: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "cancelled", current_period_end: new Date(+now - day) }), now), "readonly");
  assert.equal(accessFor(ws({ cancel_at_period_end: 1, current_period_end: new Date(+now - day) }), now), "readonly");
  assert.equal(accessFor(ws({ status: "expired", override_until: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "pending" }), now), "readonly");
});
test("timezones", () => {
  assert.equal(nextTimeInZone("09:00", "Asia/Kolkata", now).toISOString(), "2026-11-17T03:30:00.000Z"); // 15:30 IST now -> tomorrow 09:00 IST
  assert.equal(nextTimeInZone("18:00", "Asia/Kolkata", now).toISOString(), "2026-11-16T12:30:00.000Z");
  assert.equal(zonedToUtc("2026-12-01T09:30", "Asia/Kolkata")!.toISOString(), "2026-12-01T04:00:00.000Z");
  assert.equal(toLocalInput(new Date("2026-12-01T04:00:00Z"), "Asia/Kolkata"), "2026-12-01T09:30");
});
test("coupon maths never goes negative", () => {
  assert.equal(discounted(1000, { percent_off: 20 }), 800);
  assert.equal(discounted(1000, { amount_off: 5000 }), 0);
  assert.equal(discounted(1000, null), 1000);
});

import { amountOf, normalize, parseBody, pick } from "../lib/appx-map.ts";
test("appx: JSON and key-value bodies, aliases, unfilled placeholders", () => {
  assert.equal(parseBody('{"userEmail":"A@B.in","data":{"itemName":"NDA"}}').itemName, "NDA");
  assert.equal(parseBody("email=a%40b.in&name=Asha", "application/x-www-form-urlencoded").email, "a@b.in");
  const d = normalize({ userName: "Asha", userEmail: "ASHA@X.IN", itemName: "NDA Foundation", paymentAmount: "₹4,999.00", transactionId: "{{transactionId}}" });
  assert.equal(d.name, "Asha");
  assert.equal(d.email, "asha@x.in");
  assert.equal(d.course, "NDA Foundation");
  assert.equal(d.amount, 4999);
  assert.equal(d.txn, ""); // placeholder Appx left unfilled is ignored
  assert.equal(pick({ Course_Id: "77" }, "courseId"), "77");
  assert.equal(amountOf("abc"), 0);
});
