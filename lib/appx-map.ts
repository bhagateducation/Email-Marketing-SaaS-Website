// Pure mapping for Appx webhooks: no database or framework imports, so it is unit-tested directly.

export const APPX_EVENTS = {
  signup: { label: "User Signup", hint: "Creates or updates the lead and starts “New enquiry” workflows." },
  purchase: { label: "Successful Purchase", hint: "Records the enrollment, stops admission reminders and starts welcome workflows." },
  "payment-cancelled": { label: "Cancelled Payment", hint: "Logs the attempt and starts “Payment cancelled” recovery workflows." },
  "demo-lead": { label: "Demo Leads", hint: "Creates the lead, marks it as demo and starts demo workflows." },
  "test-submitted": { label: "Test Submitted By Student", hint: "Logs the score on the lead and starts “Test submitted” workflows." },
  "course-published": { label: "New Course Published", hint: "Adds or updates the course with its price and purchase link." },
  "test-uploaded": { label: "Test Uploaded", hint: "Logged for reference." },
  contact: { label: "Website Contact Submission", hint: "Creates the lead and starts “New enquiry” workflows." },
  refund: { label: "Payment Refund", hint: "Marks the enrollment as refunded." },
} as const;
export type AppxEvent = keyof typeof APPX_EVENTS;

const same = (keys: string[]) => keys.map((k) => [k[0].toLowerCase() + k.slice(1), k] as [string, string]);
const BASE: [string, string][] = [["name", "Name"], ["phone", "Number"], ["email", "Email"]];
const INFO = same(["District", "State", "Info1", "Info2", "Info3", "Info4", "Info5", "Datetime"]);
// Appx "Key-Value Based" payload: [Key Name, the Appx field picked in its Select box]. Field lists match what Appx's CMS offers per event (checked Nov 2026).
export const APPX_KEYS: Record<AppxEvent, [string, string][]> = {
  signup: [...BASE, ...INFO],
  purchase: [...BASE, ["state", "State"], ...same(["ItemName", "TransactionId", "PaymentAmount", "Currency", "PaymentMode", "PurchaseDate", "ExpiryDate", "InvoiceNumber", "CouponCode", "productType"])],
  "payment-cancelled": [...BASE, ...same(["ItemName", "Status", "PurchaseLink"])],
  "demo-lead": [...BASE, ...same(["ItemName", "PurchaseLink"])],
  "test-submitted": same(["userName", "userEmail", "userPhone", "testTitle", "marksObtained", "totalMarks", "submittedAt"]),
  "course-published": same(["courseId", "title", "price", "mrp", "validity", "category", "thumbnail", "publishedAt"]),
  "test-uploaded": [["testTitle", "title"], ...same(["testSeriesName", "type", "uploadedBy", "totalQuestions", "totalMarks", "duration", "scheduledAt", "publishedAt"])],
  contact: [...BASE, ["datetime", "Datetime"]],
  refund: [["transactionId", "TransactionId"], ["paymentAmount", "amount"], ...same(["userName", "userEmail"])],
};

/** Accepts a JSON body or a key=value form body. */
export function parseBody(raw: string, contentType = ""): Record<string, string> {
  const flat = (o: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, flat(v)); // nested { data: {...} }
      else out[k] = v == null ? "" : String(v);
    }
    return out;
  };
  const t = raw.trim();
  if (contentType.includes("json") || t.startsWith("{")) {
    try { return flat(JSON.parse(t)); } catch { /* fall through */ }
  }
  return Object.fromEntries(new URLSearchParams(t));
}

const UNFILLED = /^\{\{.*\}\}$/; // a placeholder Appx had no value for
export function pick(b: Record<string, string>, ...keys: string[]) {
  const lower = Object.fromEntries(Object.entries(b).map(([k, v]) => [k.toLowerCase().replace(/[^a-z0-9]/g, ""), v]));
  for (const k of keys) {
    const v = (lower[k.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? "").trim();
    if (v && !UNFILLED.test(v) && v.toLowerCase() !== "null" && v.toLowerCase() !== "undefined") return v;
  }
  return "";
}
export const amountOf = (s: string) => { const n = Number(s.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? Math.round(n) : 0; };

export function normalize(b: Record<string, string>) {
  return {
    name: pick(b, "name", "userName", "studentName", "fullName"),
    email: pick(b, "email", "userEmail", "emailId").toLowerCase(),
    phone: pick(b, "phone", "userPhone", "mobile", "phoneNumber").slice(0, 30),
    district: pick(b, "district", "city"),
    course: pick(b, "courseName", "itemName", "title", "testSeriesName"),
    courseId: pick(b, "courseId", "itemId"),
    txn: pick(b, "transactionId", "orderId", "invoiceNumber", "paymentId"),
    amount: amountOf(pick(b, "paymentAmount", "amount", "price")),
    price: amountOf(pick(b, "price", "mrp")),
    link: pick(b, "purchaseLink", "link", "url"),
    when: pick(b, "scheduledAt", "purchaseDate", "submittedAt", "datetime", "timestamp"),
    test: pick(b, "testTitle", "testSeriesName"),
    marks: pick(b, "marksObtained"),
    total: pick(b, "totalMarks"),
    note: ["info1", "info2", "info3", "info4", "info5", "message"].map((k) => pick(b, k)).filter(Boolean).join(" · ").slice(0, 400),
    category: pick(b, "category"),
    validity: pick(b, "validity"),
    state: pick(b, "state"),
    mode: pick(b, "paymentMode"),
    coupon: pick(b, "couponCode", "coupon"),
    product: pick(b, "productType"),
  };
}

export type EventRow = { event: string; created_at: Date; payload: string };
const day = (d: Date) => d.toISOString().slice(0, 10);
const inc = <T extends Record<string, number>>(m: Map<string, T>, k: string, blank: T, add: Partial<T>) => {
  const r = m.get(k) ?? { ...blank };
  for (const [f, v] of Object.entries(add)) (r as Record<string, number>)[f] += v as number;
  m.set(k, r);
};
const sorted = <T,>(m: Map<string, T>, by: (v: T) => number, n = 15) => [...m.entries()].sort((a, b) => by(b[1]) - by(a[1])).slice(0, n).map(([label, v]) => ({ label, ...v }));

/** Everything the Appx analytics page shows, computed from stored webhook bodies (oldest first). */
export function appxStats(rows: EventRow[]) {
  const count: Record<string, number> = {};
  const emails: Record<string, Set<string>> = { signup: new Set(), "demo-lead": new Set(), contact: new Set(), purchase: new Set() };
  const C = { purchases: 0, revenue: 0, cancelled: 0, refunds: 0, refunded: 0, demos: 0 };
  const course = new Map<string, typeof C>(), mode = new Map<string, { n: number; amt: number }>(), coupon = new Map<string, { n: number; amt: number }>(), product = new Map<string, { n: number; amt: number }>();
  const place = new Map<string, { signups: number; purchases: number }>();
  const test = new Map<string, { n: number; pct: number; best: number }>();
  const series = new Map<string, { signups: number; purchases: number; revenue: number }>();
  const S = { signups: 0, purchases: 0, revenue: 0 };
  let gross = 0, refundAmt = 0;
  const bought = new Map<string, Date[]>(); // email|course -> purchase times
  const txnCourse = new Map<string, string>(); // Appx refunds carry only the transaction ID
  const cancels: { email: string; name: string; phone: string; course: string; link: string; at: Date }[] = [];
  const purchases: { email: string; name: string; course: string; amount: number; mode: string; coupon: string; at: Date }[] = [];
  const tests: { email: string; name: string; test: string; marks: string; total: string; at: Date }[] = [];

  for (const r of rows) {
    const d = normalize(parseBody(r.payload || ""));
    count[r.event] = (count[r.event] ?? 0) + 1;
    if (d.email && emails[r.event]) emails[r.event].add(d.email);
    const k = day(new Date(r.created_at));
    const loc = d.state || d.district;
    if (r.event === "signup") { inc(series, k, S, { signups: 1 }); if (loc) inc(place, loc, { signups: 0, purchases: 0 }, { signups: 1 }); }
    if (r.event === "demo-lead" && d.course) inc(course, d.course, C, { demos: 1 });
    if (r.event === "purchase") {
      gross += d.amount;
      inc(series, k, S, { purchases: 1, revenue: d.amount });
      inc(course, d.course || "Unknown", C, { purchases: 1, revenue: d.amount });
      inc(mode, d.mode || "Not reported", { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.coupon) inc(coupon, d.coupon.toUpperCase(), { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.product) inc(product, d.product, { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (loc) inc(place, loc, { signups: 0, purchases: 0 }, { purchases: 1 });
      if (d.txn) txnCourse.set(d.txn, d.course);
      const key = `${d.email}|${d.course}`;
      bought.set(key, [...(bought.get(key) ?? []), new Date(r.created_at)]);
      purchases.push({ email: d.email, name: d.name, course: d.course, amount: d.amount, mode: d.mode, coupon: d.coupon, at: new Date(r.created_at) });
    }
    if (r.event === "payment-cancelled") {
      inc(course, d.course || "Unknown", C, { cancelled: 1 });
      cancels.push({ email: d.email, name: d.name, phone: d.phone, course: d.course, link: d.link, at: new Date(r.created_at) });
    }
    if (r.event === "refund") { refundAmt += d.amount; inc(course, d.course || txnCourse.get(d.txn) || "Unknown", C, { refunds: 1, refunded: d.amount }); }
    if (r.event === "test-submitted") {
      const m = Number(d.marks), t = Number(d.total);
      const pct = t > 0 && Number.isFinite(m) ? Math.round((m / t) * 100) : 0;
      const cur = test.get(d.test || "Untitled") ?? { n: 0, pct: 0, best: 0 };
      test.set(d.test || "Untitled", { n: cur.n + 1, pct: cur.pct + pct, best: Math.max(cur.best, pct) });
      tests.push({ email: d.email, name: d.name, test: d.test, marks: d.marks, total: d.total, at: new Date(r.created_at) });
    }
  }
  // A cancelled payment is recovered when the same student later buys the same course.
  const recovered = cancels.filter((c) => (bought.get(`${c.email}|${c.course}`) ?? []).some((t) => t >= c.at));
  const open = cancels.filter((c) => !recovered.includes(c)).reverse();
  const reach = new Set([...emails.signup, ...emails["demo-lead"], ...emails.contact]);
  const demoed = new Set(emails["demo-lead"]);
  return {
    count, gross, refundAmt, net: gross - refundAmt,
    funnel: { reached: reach.size, demo: [...reach].filter((e) => demoed.has(e)).length, bought: [...reach].filter((e) => emails.purchase.has(e)).length, buyers: emails.purchase.size },
    recovery: { cancelled: cancels.length, recovered: recovered.length, open: open.slice(0, 50) },
    byCourse: sorted(course, (v) => v.revenue + v.purchases + v.cancelled + v.demos),
    byMode: sorted(mode, (v) => v.amt), byCoupon: sorted(coupon, (v) => v.n), byProduct: sorted(product, (v) => v.amt),
    byPlace: sorted(place, (v) => v.signups + v.purchases),
    byTest: sorted(test, (v) => v.n).map((t) => ({ ...t, avg: t.n ? Math.round(t.pct / t.n) : 0 })),
    series: [...series.entries()].map(([label, v]) => ({ label, ...v })),
    recentPurchases: purchases.reverse().slice(0, 20), recentTests: tests.reverse().slice(0, 20),
  };
}
