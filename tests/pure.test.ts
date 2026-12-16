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
  assert.equal(accessFor(ws({ status: "trialing", trial_ends_at: new Date(+now - day) }), now), "free");
  assert.equal(accessFor(ws({ status: "past_due", grace_ends_at: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "past_due", grace_ends_at: new Date(+now - day) }), now), "free");
  assert.equal(accessFor(ws({ status: "cancelled", current_period_end: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "cancelled", current_period_end: new Date(+now - day) }), now), "free");
  assert.equal(accessFor(ws({ cancel_at_period_end: 1, current_period_end: new Date(+now - day) }), now), "free");
  assert.equal(accessFor(ws({ status: "expired", override_until: new Date(+now + day) }), now), "full");
  assert.equal(accessFor(ws({ status: "pending" }), now), "free");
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

import { APPX_KEYS, amountOf, appxStats, normalize, parseBody, pick } from "../lib/appx-map.ts";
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

test("appx stats: revenue, refunds, recovery, funnel, tests", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 10, 17, h));
  const s = appxStats([
    { event: "signup", created_at: at(1), payload: "name=A&email=a@x.in&state=Rajasthan" },
    { event: "demo-lead", created_at: at(2), payload: "email=a@x.in&itemName=Batch" },
    { event: "payment-cancelled", created_at: at(3), payload: "email=a@x.in&itemName=Batch" },
    { event: "payment-cancelled", created_at: at(3), payload: "email=b@x.in&itemName=Batch" },
    { event: "purchase", created_at: at(4), payload: '{"email":"a@x.in","itemName":"Batch","paymentAmount":"999","paymentMode":"UPI","transactionId":"T1","couponCode":"save10","state":"Rajasthan"}' },
    { event: "refund", created_at: at(5), payload: "userEmail=a@x.in&amount=499&transactionId=T1" },
    { event: "test-submitted", created_at: at(6), payload: "userEmail=a@x.in&testTitle=Mock&marksObtained=30&totalMarks=40" },
  ]);
  assert.equal(s.gross, 999); assert.equal(s.net, 500);
  assert.deepEqual([s.recovery.cancelled, s.recovery.recovered, s.recovery.open[0].email], [2, 1, "b@x.in"]);
  assert.deepEqual(s.funnel, { reached: 1, demo: 1, bought: 1, buyers: 1 });
  assert.equal(s.byCourse[0].refunds, 1); assert.equal(s.byCoupon[0].label, "SAVE10"); assert.equal(s.byTest[0].avg, 75);
  assert.deepEqual(s.byPlace[0], { label: "Rajasthan", signups: 1, purchases: 1 });
});

test("appx helpers: links, dates, score bands, range", async () => {
  const { withScheme, parseWhen, scoreBand } = await import("../lib/appx-map.ts");
  const { appxRange } = await import("../lib/appx-range.ts");
  assert.equal(withScheme("demo.classx.co.in/quick-pay/3/86"), "https://demo.classx.co.in/quick-pay/3/86");
  assert.equal(withScheme("https://x.in/a"), "https://x.in/a");
  assert.equal(withScheme("javascript:alert(1)"), "");
  assert.equal(parseWhen("2026-12-01")?.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(parseWhen("01-12-2026 10:00")?.toISOString(), "2026-12-01T04:30:00.000Z");
  assert.equal(parseWhen("1796083200")?.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(parseWhen("2026-12-01T10:00:00Z")?.toISOString(), "2026-12-01T10:00:00.000Z");
  assert.equal(parseWhen("soon"), null);
  assert.deepEqual([scoreBand("30", "100")?.band, scoreBand("50", "100")?.band, scoreBand("35", "50")?.band, scoreBand("5", "")], ["low", "mid", "high", null]);
  const now = new Date("2026-11-18T06:00:00Z");
  const r = appxRange({ from: "2026-11-01", to: "2026-11-10" }, "Asia/Kolkata", now);
  assert.equal(r.from.toISOString(), "2026-10-31T18:30:00.000Z"); assert.equal(r.to.toISOString(), "2026-11-10T18:30:00.000Z");
  assert.equal(appxRange({ days: "7" }, "Asia/Kolkata", now).days, 7);
  const t = appxRange({ days: "999" }, "Asia/Kolkata", now); // unknown or missing: Today, from midnight IST
  assert.equal(t.days, 1); assert.equal(t.from.toISOString(), "2026-11-17T18:30:00.000Z");
});

test("appx stats: course filter, heatmap in IST, refunds follow transaction", () => {
  const rows = [
    { event: "signup", created_at: new Date("2026-11-16T04:00:00Z"), payload: "email=a@x.in" },
    { event: "purchase", created_at: new Date("2026-11-16T04:00:00Z"), payload: "email=a@x.in&itemName=A&paymentAmount=100&transactionId=T1" },
    { event: "purchase", created_at: new Date("2026-11-16T05:00:00Z"), payload: "email=b@x.in&itemName=B&paymentAmount=50" },
    { event: "refund", created_at: new Date("2026-11-17T05:00:00Z"), payload: "userEmail=a@x.in&amount=100&transactionId=T1" },
  ];
  const a = appxStats(rows, { course: "A", tz: "Asia/Kolkata" });
  assert.deepEqual([a.count.signup, a.count.purchase, a.count.refund, a.net], [undefined, 1, 1, 0]);
  const all = appxStats(rows, { tz: "Asia/Kolkata" });
  assert.equal(all.heat[0][9], 1); // Monday 09:30 IST
  assert.equal(all.buyers.daysToBuy, 0);
});

test("automatic emails are opt-in: main switch and type switch both required", async () => {
  const { autoMailAllowed, readAutoMail } = await import("../lib/pure.ts");
  assert.equal(autoMailAllowed(null, "app.signup"), false);
  assert.equal(autoMailAllowed("not json", "app.signup"), false);
  assert.equal(autoMailAllowed('{"on":false,"types":{"app.signup":true}}', "app.signup"), false);
  assert.equal(autoMailAllowed('{"on":true,"types":{"app.signup":false}}', "app.signup"), false);
  assert.equal(autoMailAllowed('{"on":true,"types":{"app.signup":true}}', "app.signup"), true);
  assert.equal(autoMailAllowed('{"on":true,"types":{"app.signup":true}}', "payment.cancelled"), false);
  assert.deepEqual(readAutoMail(undefined), { on: false, types: {} });
});

test("storage sizes read as MB, GB or Unlimited", async () => {
  const { fmtMb } = await import("../lib/fmt.ts");
  assert.equal(fmtMb(512), "512 MB");
  assert.equal(fmtMb(1536), "1.5 GB");
  assert.equal(fmtMb(5120), "5 GB");
  assert.equal(fmtMb(1_000_000_000), "Unlimited");
});

test("Lifetime is full access until its end date, then free", async () => {
  const { accessFor } = await import("../lib/pure.ts");
  const base = { status: "active", trial_ends_at: null, current_period_end: null, cancel_at_period_end: 0, grace_ends_at: null, billing_interval: "lifetime" };
  assert.equal(accessFor({ ...base, override_until: new Date(Date.now() + 864e5) }), "full");
  assert.equal(accessFor({ ...base, override_until: new Date(Date.now() - 864e5) }), "free");
  assert.equal(accessFor({ ...base, override_until: null }), "free");
  assert.equal(accessFor({ ...base, status: "suspended", override_until: new Date(Date.now() + 864e5) }), "blocked");
});

test("courseKind sorts products into course, digital and test series", async () => {
  const { courseKind } = await import("../lib/pure.ts");
  assert.equal(courseKind("Army GD Foundation Batch - 2027"), "course");
  assert.equal(courseKind("Army Clerk Mini Mock Test Series"), "test");
  assert.equal(courseKind("Handwritten Notes PDF"), "digital");
});

test("ad report periods: presets and custom dates, with the equal period before", async () => {
  const { periodRange, adPeriodOf } = await import("../lib/pure.ts");
  assert.deepEqual(periodRange("c:2026-11-10:2026-11-16", "2026-11-25"), { since: "2026-11-10", until: "2026-11-16", prevSince: "2026-11-03", prevUntil: "2026-11-09", days: 7 });
  assert.equal(adPeriodOf({ from: "2026-11-10", to: "2026-11-16" }, "today"), "c:2026-11-10:2026-11-16");
  assert.equal(adPeriodOf({ from: "2026-11-16", to: "2026-11-10" }, "today"), "today", "to before from is ignored");
  assert.equal(adPeriodOf({ from: "2026-01-01", to: "2026-11-16" }, "last_7d"), "last_7d", "more than 92 days is ignored");
  assert.equal(adPeriodOf({ p: "last_30d" }, "today"), "last_30d");
});

test("Razorpay webhooks become the panel's own events, with rupees and the student from notes", async () => {
  const { razorpayEvent } = await import("../lib/appx-map.ts");
  const pay = { id: "pay_1", amount: 499900, currency: "INR", status: "captured", method: "upi", email: "a@b.in", contact: "+919000000001", description: "Foundation", created_at: 1767225600, notes: { name: "Asha", course: "Foundation Course", coupon: "NEW10" } };
  const p = razorpayEvent({ event: "payment.captured", id: "evt_1", payload: { payment: { entity: pay } } })!;
  assert.equal(p.event, "purchase");
  assert.equal(p.body.paymentAmount, "4999");
  assert.equal(p.body.name, "Asha");
  assert.equal(p.body.courseName, "Foundation Course");
  assert.equal(p.body.couponCode, "NEW10");
  assert.equal(razorpayEvent({ event: "payment.failed", payload: { payment: { entity: { ...pay, status: "failed", error_description: "Bank declined" } } } })!.event, "payment-cancelled");
  const r = razorpayEvent({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_1", amount: 100000 } }, payment: { entity: pay } } })!;
  assert.equal(r.event, "refund");
  assert.equal(r.body.paymentAmount, "1000");
  assert.equal(razorpayEvent({ event: "subscription.charged", payload: {} }), null, "other events are left alone");
  assert.equal(razorpayEvent({ event: "payment.captured", payload: { payment: { entity: { ...pay, notes: [] } } } })!.body.courseName, "Foundation", "empty notes fall back to the description");
});

test("date filter: Today by default, All time on purpose, filtered links show everything", async () => {
  const { spanOf, spanParams, listDefault } = await import("../lib/range.ts");
  const now = new Date("2026-11-18T06:00:00Z");
  assert.equal(spanOf({}, "Asia/Kolkata", "today", now)?.key, "today");
  assert.equal(spanOf({ range: "all" }, "Asia/Kolkata", "today", now), null);
  assert.deepEqual(spanParams(null), { range: "all" });
  assert.equal(listDefault({ tab: "log", page: "2" }), "today");
  assert.equal(listDefault({ status: "hot" }), null);
});

test("visitor IP: each IP_FROM mode reads its header, and falls back instead of returning nothing", async () => {
  const { ipFrom } = await import("../lib/pure.ts");
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  const req = h({ "x-forwarded-for": "6.6.6.6, 1.2.3.4", "x-real-ip": "1.2.3.4", "cf-connecting-ip": "9.9.9.9" });
  assert.equal(ipFrom(req), "1.2.3.4"); // default: X-Real-IP, set by the host's proxy
  assert.equal(ipFrom(req, "first"), "6.6.6.6");
  assert.equal(ipFrom(req, "last"), "1.2.3.4");
  assert.equal(ipFrom(req, "real"), "1.2.3.4");
  assert.equal(ipFrom(req, "cf"), "9.9.9.9");
  assert.equal(ipFrom(h({ "x-forwarded-for": "5.5.5.5" }), "cf"), "5.5.5.5");
  assert.equal(ipFrom(h({}), "last"), "unknown");
});

test("email text before sending: rebuilt from its source, skipped when the source is gone, never the old saved text", async () => {
  const { sourceText } = await import("../lib/pure.ts");
  assert.deepEqual(sourceText({ kind: "none" }), { keep: true }); // tests and single emails keep their own text
  assert.deepEqual(sourceText({ kind: "campaign", row: { subject: "New link", html: "<p>{{purchase_link}}</p>" } }), { subject: "New link", html: "<p>{{purchase_link}}</p>" });
  assert.deepEqual(sourceText({ kind: "campaign", row: null }), { skip: "Campaign deleted" });
  assert.deepEqual(sourceText({ kind: "step", run: false, step: null }), { skip: "Automation run removed" });
  assert.deepEqual(sourceText({ kind: "step", run: true, step: undefined }), { skip: "This email was removed from the automation" });
  assert.deepEqual(sourceText({ kind: "step", run: true, step: { type: "delay" } }), { skip: "This email was removed from the automation" });
  assert.deepEqual(sourceText({ kind: "step", run: true, step: { type: "email", subject: "Hi", html: "x" } }), { subject: "Hi", html: "x" });
});

test("settings writes refuse unreadable saved JSON instead of treating it as empty (which would wipe it)", async () => {
  process.env.DATABASE_URL ??= "mysql://x:y@127.0.0.1:1/none"; // importing db.ts creates no connection until a query runs
  const { readJsonStrict } = await import("../lib/db.ts");
  assert.deepEqual(readJsonStrict(null), {});
  assert.deepEqual(readJsonStrict(""), {});
  assert.deepEqual(readJsonStrict('{"halt":{"mode":"pause"}}'), { halt: { mode: "pause" } });
  assert.throws(() => readJsonStrict('{"halt": broken', "mailprefs"), /could not be read/);
  assert.throws(() => readJsonStrict("[1,2]"), /could not be read/);
});

test("no mail server, no sending: the platform mailbox counts only when it is set up; pretend-sending never in production", async () => {
  const { canSendWith } = await import("../lib/pure.ts");
  const smtp = { SMTP_HOST: "smtp.x", SMTP_USER: "u", SMTP_PASS: "p" };
  assert.equal(canSendWith(true, false, {}), true); // own mailbox
  assert.equal(canSendWith(false, true, smtp), true); // platform mailbox, set up
  assert.equal(canSendWith(false, true, {}), false); // allowed but not set up: was the fake "sent" before
  assert.equal(canSendWith(false, false, smtp), false); // not allowed to use the platform mailbox
  assert.equal(canSendWith(false, true, { MAIL_SIMULATE: "1", NODE_ENV: "development" }), true);
  assert.equal(canSendWith(false, true, { MAIL_SIMULATE: "1", NODE_ENV: "production" }), false);
});

test("every stored webhook rejection reason gets its own fix", async () => {
  const { rejectFix } = await import("../lib/appx-map.ts");
  assert.match(rejectFix("missing or wrong X-Webhook-Secret header"), /secret/);
  assert.match(rejectFix("wrong or missing X-Razorpay-Signature: check the webhook secret"), /secret/);
  assert.match(rejectFix("No valid email in payload (map email or userEmail)."), /email/);
  assert.match(rejectFix("No course in payload (map ItemName)."), /itemName/);
  assert.match(rejectFix("Contacts limit reached (500 of 500). Upgrade your plan to add more."), /Billing/);
  assert.match(rejectFix("payload too large"), /Check the reason/);
});

test("Appx's free_course marker is not a transaction ID", () => {
  assert.equal(normalize({ userEmail: "a@x.in", transactionId: "free_course" }).txn, "");
  assert.equal(normalize({ userEmail: "a@x.in", transactionId: "pay_1" }).txn, "pay_1");
});

test("appx refund: a phone number sent as userName is the phone, never the student's name", () => {
  // Appx's Payment Refund event has no name field, and our guide used to map userName to its "User Phone".
  const d = normalize({ transactionId: "T1", paymentAmount: "699", userName: "9000000001", userEmail: "a@x.in" });
  assert.equal(d.name, ""); assert.equal(d.phone, "9000000001");
  assert.equal(normalize({ userName: "+91 90000-00001" }).phone, "+91 90000-00001");
  // A phone that came in its own key wins, and the number still does not become the name.
  const both = normalize({ userName: "9000000001", userPhone: "9000000002" });
  assert.equal(both.name, ""); assert.equal(both.phone, "9000000002");
  // Real names stay, including ones with digits.
  assert.equal(normalize({ userName: "Asha" }).name, "Asha");
  assert.equal(normalize({ name: "Ravi 2027" }).name, "Ravi 2027");
  // The setup guide no longer asks for a name Appx cannot send.
  const keys = APPX_KEYS.refund.map(([k]) => k);
  assert.ok(keys.includes("userPhone")); assert.ok(!keys.includes("userName"));
});
