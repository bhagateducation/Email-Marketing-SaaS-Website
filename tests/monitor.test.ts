import { test } from "node:test";
import assert from "node:assert/strict";
import { MONITOR_TABS, cellsFor, countsByTab, flattenPayload, isDemoRow, maskEmail, maskFields, maskPhone, tabOf, type MonitorRow } from "../lib/monitor.ts";

const row = (event: string, fields: Record<string, string>, extra: Partial<MonitorRow> = {}): MonitorRow => ({ id: 7, event, status: "processed", note: "", created_at: "2026-12-16T16:35:00Z", fields, ...extra });

test("five tabs in the reference order, every event lands in exactly one", () => {
  assert.deepEqual(MONITOR_TABS.map((t) => t.label), ["Signups", "Purchases", "Video Watches", "Demo Leads", "Other Events"]);
  assert.equal(tabOf("signup"), "signup");
  assert.equal(tabOf("purchase"), "purchase");
  assert.equal(tabOf("video-watched"), "video-watched");
  assert.equal(tabOf("demo-lead"), "demo-lead");
  for (const e of ["payment-cancelled", "test-submitted", "refund", "contact", "course-published", "test-uploaded", "razorpay"]) assert.equal(tabOf(e), "other");
});

test("today's counts add up per tab, with zero for a workspace that has no events", () => {
  assert.deepEqual(countsByTab([]), { signup: 0, purchase: 0, "video-watched": 0, "demo-lead": 0, other: 0 });
  assert.deepEqual(countsByTab([{ event: "signup", n: 3 }, { event: "refund", n: 1 }, { event: "test-submitted", n: 2 }, { event: "video-watched", n: 5 }]),
    { signup: 3, purchase: 0, "video-watched": 5, "demo-lead": 0, other: 3 });
});

test("phone and email masks keep just enough to recognise the student", () => {
  assert.equal(maskPhone("+91 98765 43210"), "XXXXXXXX10");
  assert.equal(maskPhone("12"), "XX");
  assert.equal(maskPhone(""), "");
  assert.equal(maskEmail("rahul.sharma@gmail.com"), "r***@gmail.com");
  assert.equal(maskEmail("not-an-email"), "XXXX");
});

test("maskFields hides phone and email keys of both Appx key styles (R1), nested copies and an email under any key", () => {
  const f = maskFields({ name: "Rahul", number: "9876543210", userPhone: "9876500000", email: "r@x.in", userEmail: "s@y.in", "data.customer.email": "t@z.in", note: "mail me at a@b.co", itemName: "NDA" });
  assert.equal(f.name, "Rahul");
  assert.equal(f.itemName, "NDA");
  assert.equal(f.number, "XXXXXXXX10");
  assert.equal(f.userPhone, "XXXXXXXX00");
  assert.equal(f.email, "r***@x.in");
  assert.equal(f.userEmail, "s***@y.in");
  assert.equal(f["data.customer.email"], "t***@z.in");
  assert.equal(f.note, "mail me at a***@b.co");
});

test("a refund whose userName holds a phone number is masked too (R3)", () => {
  assert.equal(maskFields({ userName: "+91 98765-43210" }).userName, "XXXXXXXX10");
  assert.equal(maskFields({ userName: "Rahul Sharma" }).userName, "Rahul Sharma");
});

test("signup cells read both key styles", () => {
  const camel = cellsFor("signup", row("signup", { name: "Asha", phone: "9876543210", email: "a@b.in", district: "Pune", state: "Maharashtra", datetime: "16 Dec 2026, 10:05 PM" }));
  assert.deepEqual(camel, ["Asha", "9876543210", "a@b.in", "Pune", "Maharashtra", "16 Dec 2026, 10:05 PM"]);
  const multiple = cellsFor("signup", row("signup", { Name: "Asha", number: "98765", time: "16 Dec 2026, 10:05 PM" }));
  assert.deepEqual(multiple, ["Asha", "98765", "", "", "", "16 Dec 2026, 10:05 PM"]);
});

test("purchase cells: item, amount in rupees, mode, coupon, purchase time", () => {
  const c = cellsFor("purchase", row("purchase", { userName: "Ravi", userPhone: "999", itemName: "NDA Foundation", paymentAmount: "1299", paymentMode: "UPI", couponCode: "NEW10", purchaseDate: "2026-12-16 21:00:00" }));
  assert.deepEqual(c, ["Ravi", "999", "NDA Foundation", "₹1,299", "UPI", "NEW10", "2026-12-16 21:00:00"]);
  const m = cellsFor("purchase", row("purchase", { name: "Ravi", number: "999", item: "CDS", amount: "0", mode: "free", coupon: "", time: "x" }));
  assert.deepEqual(m, ["Ravi", "999", "CDS", "₹0", "free", "", "x"]);
});

test("video cells strip the stray * from course names (R2) and flag demo videos", () => {
  const c = cellsFor("video-watched", row("video-watched", { name: "Neha", number: "98", coursename: "NDA 2027 * ", title: "Demo class 1", time: "16 Dec 2026, 9:58 PM" }));
  assert.deepEqual(c, ["Neha", "98", "NDA 2027", "Demo class 1", "Yes", "16 Dec 2026, 9:58 PM"]);
  const paid = cellsFor("video-watched", row("video-watched", { name: "Neha", phone: "98", itemName: "NDA", videoTitle: "Lecture 4", isDemo: "false" }));
  assert.equal(paid[4], "No");
  assert.equal(cellsFor("video-watched", row("video-watched", { videoName: "Algebra", isFree: "1" }))[4], "Yes");
});

test("demo lead cells and other-event cells", () => {
  assert.deepEqual(cellsFor("demo-lead", row("demo-lead", { name: "Om", phone: "1", itemName: "AFCAT", email: "o@m.in" })), ["Om", "1", "AFCAT", "o@m.in"]);
  assert.deepEqual(cellsFor("other", row("test-submitted", { userName: "Om", userPhone: "1", testTitle: "Mock 3", marksObtained: "45", totalMarks: "100" })), ["Test Submitted By Student", "Om", "1", "Mock 3 · 45/100", ""]);
  assert.deepEqual(cellsFor("other", row("payment-cancelled", { name: "Om", phone: "1", itemName: "NDA", status: "failed", amount: "999" })), ["Cancelled Payment", "Om", "1", "NDA · failed", "₹999"]);
  assert.deepEqual(cellsFor("other", row("refund", {}, { status: "rejected", note: "No valid email" })), ["Payment Refund", "", "", "No valid email", ""]);
});

test("a refund with the phone in userName shows it as the number (R3), masked or not", () => {
  assert.deepEqual(cellsFor("other", row("refund", { userName: "+91 98765-43210", transactionId: "T1", paymentAmount: "1299" })).slice(1, 3), ["", "+91 98765-43210"]);
  assert.deepEqual(cellsFor("other", row("refund", maskFields({ userName: "+91 98765-43210" }))).slice(1, 3), ["", "XXXXXXXX10"]);
  assert.deepEqual(cellsFor("other", row("refund", { userName: "Rahul" })).slice(1, 3), ["Rahul", ""]);
});

test("phones are masked by value and by any phone-like key: a raw Razorpay payment.captured body and a custom webhook", () => {
  const rzp = maskFields({ "payload.payment.entity.contact": "+919876543210", "payload.payment.entity.email": "buyer@gmail.com", "payload.payment.entity.amount": "129900", "payload.payment.entity.id": "pay_N1abc", contact: "+919876543210" });
  assert.equal(rzp["payload.payment.entity.contact"], "XXXXXXXX10");
  assert.equal(rzp.contact, "XXXXXXXX10");
  assert.equal(rzp["payload.payment.entity.email"], "b***@gmail.com");
  assert.equal(rzp["payload.payment.entity.amount"], "129900");
  assert.equal(rzp["payload.payment.entity.id"], "pay_N1abc");
  const custom = maskFields({ studentMobileNo: "98765 43219", parent_whatsapp: "9123456780", guardianContactNumber: "8000000001", alt: "+91-98111-22233", replyTo: "x.y@school.in", fullName: "Rahul", contactName: "Rahul" });
  assert.equal(custom.studentMobileNo, "XXXXXXXX19");
  assert.equal(custom.parent_whatsapp, "XXXXXXXX80");
  assert.equal(custom.guardianContactNumber, "XXXXXXXX01");
  assert.equal(custom.alt, "XXXXXXXX33"); // no phone key, but the value is a phone
  assert.equal(custom.replyTo, "x***@school.in"); // no email key, but the value is an email
  assert.equal(custom.fullName, "Rahul");
  assert.equal(custom.contactName, "Rahul"); // a phone-like key without digits is left alone
});

test("demo videos: the stored isDemo flag first, else demo or free in the video title", () => {
  assert.equal(isDemoRow({ isDemo: "true", title: "Lecture 1" }), true);
  assert.equal(isDemoRow({ isDemo: "false", title: "Free demo" }), true); // a false flag falls back to the title (S1 isDemoVideo)
  assert.equal(isDemoRow({ isDemo: "false", title: "Lecture 2" }), false);
  assert.equal(isDemoRow({ title: "डेमो क्लास free" }), true);
  assert.equal(isDemoRow({ videoTitle: "Free class: Maths" }), true);
  assert.equal(isDemoRow({ title: "Demo class 1" }), true);
  assert.equal(isDemoRow({ title: "Algebra 4" }), false);
  assert.equal(isDemoRow({}), false);
});

test("phones and emails are masked inside any value: lists, free text and id-like keys (review round 2)", () => {
  const f = maskFields({
    alt: "+919876543210,+919876543211", spaced: "9876543210 9876543211", note: "call 9876543210 or +91 98765 43210 (wa)",
    userId: "9876543210", rollNumber: "20261234", mails: "a@b.in; c.d@e.co", text: "write to rahul@gmail.com today",
    amount: "129900", course: "NDA 2027", when: "2026-12-16 21:00:00", iso: "2026-12-16T21:00:00+05:30", ist: "16 Dec 2026, 10:11 PM", createdAt: "1734420000",
  });
  assert.equal(f.alt, "XXXXXXXX10,XXXXXXXX11");
  assert.ok(!/\d{5}/.test(f.spaced), f.spaced);
  assert.equal(f.note, "call XXXXXXXX10 or XXXXXXXX10 (wa)");
  assert.equal(f.userId, "XXXXXXXX10");
  assert.equal(f.rollNumber, "XXXXXXXX34"); // over-masking ids is accepted (privacy first)
  assert.equal(f.mails, "a***@b.in; c***@e.co");
  assert.equal(f.text, "write to r***@gmail.com today");
  assert.equal(f.amount, "129900");
  assert.equal(f.course, "NDA 2027");
  assert.equal(f.when, "2026-12-16 21:00:00");
  assert.equal(f.iso, "2026-12-16T21:00:00+05:30");
  assert.equal(f.ist, "16 Dec 2026, 10:11 PM");
  assert.equal(f.createdAt, "1734420000"); // an epoch under a time key is a timestamp, not a phone
});

test("flattenPayload: nested keys, lists of values joined, lists of objects as compact JSON (then masked)", () => {
  const f = flattenPayload(JSON.stringify({ name: "Asha", alt: ["+919876543210", "+919876543211"], items: [{ id: 1, phone: "9876543210" }], data: { customer: { email: "a@b.in" } } }));
  assert.equal(f.name, "Asha");
  assert.equal(f.alt, "+919876543210, +919876543211");
  assert.equal(f.items, '[{"id":1,"phone":"9876543210"}]');
  assert.equal(f["data.customer.email"], "a@b.in");
  assert.equal(f.email, "a@b.in");
  assert.equal(maskFields(f).items, '[{"id":1,"phone":"XXXXXXXX10"}]');
  assert.deepEqual(flattenPayload("name=Om&phone=98"), { name: "Om", phone: "98" });
  assert.deepEqual(flattenPayload(""), {});
});

test("round 3: an email next to a phone never hides the phone, Unicode digits and / _ separators, dates kept", () => {
  const f = maskFields({
    comma: "a@b.com,9876543210", pipe: "a@b.com|9876543210", json: '[{"e":"q@w.com","p":"9876543210"}]',
    slash: "98765/43210", under: "98765_43210", arabic: "١٢٣٤٥٦٧٨٩٠", devanagari: "पता ९८७६५४३२१० है",
    dated: "2026-12-17 9876543210", dmy: "17/12/2026 9876543210", fourParts: "98765 43210 98765 43211", fakeDate: "9876-54-3210",
  });
  assert.equal(f.comma, "a***@b.com,XXXXXXXX10");
  assert.equal(f.pipe, "a***@b.com|XXXXXXXX10");
  assert.equal(f.json, '[{"e":"q***@w.com","p":"XXXXXXXX10"}]');
  assert.equal(f.slash, "XXXXXXXX10");
  assert.equal(f.under, "XXXXXXXX10");
  assert.equal(f.arabic, "XXXXXXXX٩٠");
  assert.equal(f.devanagari, "पता XXXXXXXX१० है");
  assert.equal(f.dated, "2026-12-17 XXXXXXXX10");
  assert.equal(f.dmy, "17/12/2026 XXXXXXXX10");
  assert.ok(!/\d{2}/.test(f.fourParts), f.fourParts);
  assert.ok(!/\d{3}/.test(f.fakeDate), f.fakeDate); // not a real date: masked as a phone
  assert.equal(maskEmail("a@b.com,9876543210"), "XXXX"); // only a real single email keeps its domain
  assert.equal(maskEmail("a@b.com"), "a***@b.com");
});
