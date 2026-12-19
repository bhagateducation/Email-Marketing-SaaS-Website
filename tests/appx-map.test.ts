import { test } from "node:test";
import assert from "node:assert/strict";
import { APPX_EVENTS, APPX_KEYS, appxStats, eventTime, isDemoVideo, isPlaceholderEmail, normalize, parseBody, parseWhen, phoneKey, placeholderEmail, rejectFix } from "../lib/appx-map.ts";

test("video-watched is an Appx event with its keys", () => {
  assert.ok("video-watched" in APPX_EVENTS);
  const keys = APPX_KEYS["video-watched"].map(([k]) => k);
  for (const k of ["name", "phone", "email", "itemName", "videoTitle", "isDemo", "watchedAt"]) assert.ok(keys.includes(k), k);
});

test("video event: phone, video title and course from AdmitFlow-style keys", () => {
  const d = normalize({ userPhone: "9876543210", videoName: "Demo class 1", courseName: "NDA" });
  assert.equal(d.phone, "9876543210");
  assert.equal(d.video, "Demo class 1");
  assert.equal(d.course, "NDA");
  assert.equal(normalize({ lectureName: "L1" }).video, "L1");
  assert.equal(normalize({ videoTitle: "V" }).video, "V");
});

test("video event: Multiple (lowercase) keys, `title` is the video and the stray * is stripped", () => {
  const d = normalize({ name: "Asha", number: "+91 98765-43210", email: "", coursename: "Army GD मिशन फौजी बैच- 2027* ", title: "औसत पार्ट-03", time: "16 Dec 2026, 10:12 PM" }, "video-watched");
  assert.equal(d.phone, "+91 98765-43210");
  assert.equal(d.course, "Army GD मिशन फौजी बैच- 2027");
  assert.equal(d.video, "औसत पार्ट-03");
  assert.equal(d.when, "16 Dec 2026, 10:12 PM");
  // without a course, a video event never takes the video title as the course
  assert.equal(normalize({ title: "Lecture 4" }, "video-watched").course, "");
});

test("isDemoVideo: by words in the title, or the isDemo flag", () => {
  assert.equal(isDemoVideo("Demo class 1", ["demo", "free"]), true);
  assert.equal(isDemoVideo("FREE Lecture", ["demo", "free"]), true);
  assert.equal(isDemoVideo("Algebra part 2", ["demo", "free"]), false);
  assert.equal(isDemoVideo("Algebra part 2"), false);
  assert.equal(isDemoVideo("Algebra", ["demo"], "true"), true);
  assert.equal(isDemoVideo("Algebra", ["demo"], "1"), true);
  assert.equal(isDemoVideo("Algebra", ["demo"], "false"), false);
  assert.equal(normalize({ isFree: "yes" }).isDemo, "yes");
  assert.equal(normalize({ demo: "1" }).isDemo, "1");
});

test("Multiple (lowercase) keys: purchase, cancelled, test, course published", () => {
  const p = normalize(parseBody(JSON.stringify({ name: "Ravi", number: "9876543210", email: "R@X.IN", item: "Navy SSR Batch", amount: "699", mode: "Online", coupon: "SAVE", time: "16 Dec 2026, 10:09 PM", transactionid: "T9" })), "purchase");
  assert.deepEqual([p.phone, p.email, p.course, p.amount, p.mode, p.coupon, p.txn, p.when], ["9876543210", "r@x.in", "Navy SSR Batch", 699, "Online", "SAVE", "T9", "16 Dec 2026, 10:09 PM"]);
  const c = normalize({ number: "9876543210", coursename: "Army Batch", purchaselink: "x.classx.co.in/quick-pay/1/2" }, "payment-cancelled");
  assert.equal(c.course, "Army Batch"); assert.equal(c.link, "https://x.classx.co.in/quick-pay/1/2");
  const t = normalize({ number: "9876543210", testname: "Ranking Test 10", marksobtained: "30", totalmarks: "40" }, "test-submitted");
  assert.deepEqual([t.test, t.marks, t.total], ["Ranking Test 10", "30", "40"]);
  const u = normalize({ title: "Mock 3", coursename: "Series A", testtype: "ONLINE_TEST" }, "test-uploaded");
  assert.equal(u.test, "Mock 3");
  const cp = normalize({ coursename: "New Batch", courseid: "55", time: "16 Dec 2026, 09:00 AM" }, "course-published");
  assert.deepEqual([cp.course, cp.courseId], ["New Batch", "55"]);
  // keys in any case
  assert.equal(normalize({ NUMBER: "9876543210", ITEMNAME: "B" }).phone, "9876543210");
  assert.equal(normalize({ NUMBER: "9876543210", ITEMNAME: "B" }).course, "B");
});

test("AdmitFlow camelCase keys keep working", () => {
  const d = normalize({ name: "A", phone: "98", email: "a@x.in", itemName: "NDA", paymentAmount: "4999", paymentMode: "UPI", couponCode: "C1", purchaseDate: "2026-12-01", transactionId: "T1" });
  assert.deepEqual([d.course, d.amount, d.mode, d.coupon, d.when, d.txn], ["NDA", 4999, "UPI", "C1", "2026-12-01", "T1"]);
  assert.equal(normalize({ title: "New course" }, "course-published").course, "New course");
  assert.equal(normalize({ testTitle: "T", testSeriesName: "S" }, "test-uploaded").test, "T");
  assert.equal(normalize({ userName: "Asha", userEmail: "a@x.in", userPhone: "9" }).name, "Asha");
});

test("refund: a phone number in userName is the phone (R3)", () => {
  const r = normalize({ transactionId: "T1", paymentAmount: "499", userName: "+91 98765 43210", userEmail: "a@x.in" }, "refund");
  assert.equal(r.phone, "+91 98765 43210");
  assert.equal(r.name, "");
  const s = normalize({ userName: "Asha Rao", userPhone: "98" });
  assert.equal(s.name, "Asha Rao");
  // a real phone key wins; the name that looks like a phone is still not a name
  const both = normalize({ userName: "9876543210", phone: "9123456789" });
  assert.deepEqual([both.name, both.phone], ["", "9123456789"]);
  assert.equal(normalize({ name: "1234" }).name, "1234"); // too short to be a phone
});

test("event time: '16 Dec 2026, 10:11 PM' is IST (R4)", () => {
  assert.equal(parseWhen("16 Dec 2026, 10:11 PM")?.toISOString(), "2026-12-16T16:41:00.000Z");
  assert.equal(parseWhen("16 Dec 2026, 12:05 AM")?.toISOString(), "2026-12-15T18:35:00.000Z");
  assert.equal(parseWhen("1 December 2026 09:30 am")?.toISOString(), "2026-12-01T04:00:00.000Z");
  assert.equal(parseWhen("16 Dec 2026")?.toISOString(), "2026-12-15T18:30:00.000Z");
  assert.equal(parseWhen("16 Foo 2026, 10:11 PM"), null);
  const received = new Date("2026-12-17T00:00:00Z");
  assert.equal(eventTime("16 Dec 2026, 10:11 PM", received).toISOString(), "2026-12-16T16:41:00.000Z");
  assert.equal(eventTime("", received), received);
  assert.equal(eventTime("whenever", received), received);
  assert.equal(eventTime("17 Dec 2027, 10:11 PM", received), received); // in the future: received-at
});

test("phone-only students: phone key and a placeholder email that is never sent to", () => {
  assert.equal(phoneKey("+91 98765-43210"), "9876543210");
  assert.equal(phoneKey("12-34"), "");
  assert.equal(phoneKey("1234567"), ""); // fewer than 8 digits: not a usable phone
  assert.equal(placeholderEmail("+91 98765-43210"), "9876543210@noemail.invalid");
  assert.equal(placeholderEmail("12"), "");
  assert.equal(isPlaceholderEmail("9876543210@noemail.invalid"), true);
  assert.equal(isPlaceholderEmail("9876543210@NOEMAIL.INVALID"), true);
  assert.equal(isPlaceholderEmail("a@x.in"), false);
});

test("rejection fix for a student with neither email nor phone", () => {
  assert.match(rejectFix("No valid email or phone in payload (map email or phone)."), /email or phone/);
});

test("appx stats count video events and read lowercase keys", () => {
  const at = new Date(Date.UTC(2026, 11, 16, 10));
  const s = appxStats([
    { event: "video-watched", created_at: at, payload: '{"number":"9876543210","coursename":"Batch*","title":"L1"}' },
    { event: "purchase", created_at: at, payload: '{"number":"9876543210","email":"a@x.in","item":"Batch","amount":"0"}' },
  ]);
  assert.equal(s.count["video-watched"], 1);
  assert.equal(s.count.purchase, 1);
  assert.equal(s.byCourse[0].label, "Batch");
  assert.equal(s.byCourse[0].purchases, 1); // ₹0 still a sale (R5)
  assert.equal(s.gross, 0);
});

test("Appx page: keys per event with what is required", async () => {
  const { appxKeyRows } = await import("../lib/appx-map.ts");
  const v = appxKeyRows("video-watched");
  assert.deepEqual(v.map((r) => r.key), ["name", "phone", "email", "itemName", "videoTitle", "isDemo", "watchedAt"]);
  assert.equal(v.find((r) => r.key === "phone")?.need, "email or phone");
  assert.equal(v.find((r) => r.key === "email")?.need, "email or phone");
  assert.equal(v.find((r) => r.key === "itemName")?.need, "optional");
  assert.equal(appxKeyRows("purchase").find((r) => r.key === "itemName")?.need, "required");
  assert.equal(appxKeyRows("course-published").find((r) => r.key === "title")?.need, "required");
  assert.equal(appxKeyRows("test-uploaded").every((r) => r.need === "optional"), true);
  // refund: the phone key is userPhone, not userName (Appx's AdmitFlow refund webhook has userName on User Phone, R3)
  const refund = appxKeyRows("refund");
  assert.ok(refund.some((r) => r.key === "userPhone" && r.field === "User Phone"));
  assert.ok(!refund.some((r) => r.key === "userName"));
});

test("Appx page: last received wording and connected count", async () => {
  const { receivedAgo, connectionSummary } = await import("../lib/appx-map.ts");
  const now = new Date("2026-12-17T10:00:00Z");
  assert.equal(receivedAgo(null, now), "Not received yet");
  assert.equal(receivedAgo(new Date("2026-12-17T09:59:30Z"), now), "Last received just now");
  assert.equal(receivedAgo(new Date("2026-12-17T09:55:00Z"), now), "Last received 5 min ago");
  assert.equal(receivedAgo(new Date("2026-12-17T07:00:00Z"), now), "Last received 3 h ago");
  assert.equal(receivedAgo(new Date("2026-12-14T10:00:00Z"), now), "Last received 3 days ago");
  assert.equal(receivedAgo(new Date("2026-12-16T09:00:00Z"), now), "Last received 1 day ago");
  const s = connectionSummary([
    { event: "signup", last: new Date("2026-12-17T09:00:00Z"), day: 4, rejected: 0 },
    { event: "refund", last: null, day: 0, rejected: 2 },
    { event: "not-an-event", last: new Date(), day: 9, rejected: 0 },
  ]);
  assert.equal(s.total, 10);
  assert.equal(s.connected, 1);
  assert.equal(s.by.signup.day, 4);
  assert.equal(s.by.refund.rejected, 2);
  assert.equal(s.by["video-watched"].last, null);
  assert.equal(connectionSummary([]).connected, 0); // a new institute: nothing yet, no crash
});

test("resolveStudent: payload email, phone match with the name rule, placeholder (Review Focus 2)", async () => {
  const { resolveStudent } = await import("../lib/appx-map.ts");
  const asha = { id: 1, email: "asha@x.in", name: "Asha" };
  const ph = { id: 2, email: "9876543210@noemail.invalid", name: "Ravi" };
  // phone-only video event, nobody known: accepted under the placeholder, no consent, fill-only
  assert.deepEqual(resolveStudent({ email: "", phone: "+91 98765-43210", name: "Ravi" }, [], false),
    { email: "9876543210@noemail.invalid", consent: false, fillOnly: true, upgradeFrom: null });
  // phone match to a real-email lead with the same name: that lead, but never consent for an address the payload did not carry
  assert.deepEqual(resolveStudent({ email: "", phone: "9876543210", name: " asha " }, [asha], false),
    { email: "asha@x.in", consent: false, fillOnly: true, upgradeFrom: null });
  // stored name empty, or no name in the payload: same person
  assert.equal(resolveStudent({ email: "", phone: "9876543210", name: "Ravi" }, [{ ...asha, name: "" }], false)?.email, "asha@x.in");
  assert.equal(resolveStudent({ email: "", phone: "9876543210", name: "" }, [asha], false)?.email, "asha@x.in");
  // sibling sharing the phone: not merged into Asha
  assert.equal(resolveStudent({ email: "", phone: "9876543210", name: "Ravi" }, [asha], false)?.email, "9876543210@noemail.invalid");
  // real email preferred over a placeholder when both match
  assert.equal(resolveStudent({ email: "", phone: "9876543210", name: "" }, [ph, asha], false)?.email, "asha@x.in");
  // payload email: consent allowed, full update; upgrades the matching placeholder only when the name fits and the address is free
  assert.deepEqual(resolveStudent({ email: "ravi@x.in", phone: "9876543210", name: "Ravi" }, [ph], false),
    { email: "ravi@x.in", consent: true, fillOnly: false, upgradeFrom: 2 });
  assert.equal(resolveStudent({ email: "ravi@x.in", phone: "9876543210", name: "Meena" }, [ph], false)?.upgradeFrom, null);
  assert.equal(resolveStudent({ email: "ravi@x.in", phone: "9876543210", name: "Ravi" }, [ph], true)?.upgradeFrom, null); // address taken: no duplicate key
  // neither email nor phone
  assert.equal(resolveStudent({ email: "nope", phone: "12", name: "X" }, [], false), null);
});

test("parseWhen: dashes, no space after the comma, impossible days", () => {
  assert.equal(parseWhen("16-Dec-2026 10:11 PM")?.toISOString(), "2026-12-16T16:41:00.000Z");
  assert.equal(parseWhen("16 dec 2026,10:11 PM")?.toISOString(), "2026-12-16T16:41:00.000Z");
  assert.equal(parseWhen("31 Feb 2026, 10:11 PM"), null);
  assert.equal(parseWhen("29 Feb 2028, 10:11 AM")?.toISOString(), "2028-02-29T04:41:00.000Z");
  assert.equal(parseWhen("16 Dec 2026, 25:11"), null);
});

test("appx stats: one student's phone-only and email events count once", () => {
  const at = new Date(Date.UTC(2026, 11, 16, 10));
  const s = appxStats([
    { event: "signup", created_at: at, payload: '{"number":"+91 98765 43210","name":"Ravi"}' },
    { event: "purchase", created_at: at, payload: '{"number":"9876543210","email":"ravi@x.in","item":"Batch","amount":"100"}' },
  ]);
  assert.deepEqual(s.funnel, { reached: 1, demo: 0, bought: 1, buyers: 1 });
});
