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

const P = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, `{{${k}}}`]));
const PERSON = ["name", "email", "phone", "district"];
// The JSON the institute pastes into Appx's “Custom Payload (JSON)” box for each event.
export const APPX_TEMPLATES: Record<AppxEvent, Record<string, string>> = {
  signup: P([...PERSON, "datetime", "info1", "info2"]),
  purchase: P([...PERSON, "itemName", "courseId", "transactionId", "paymentAmount", "paymentMode", "purchaseDate", "invoiceNumber", "status", "purchaseLink", "validity"]),
  "payment-cancelled": P([...PERSON, "itemName", "courseId", "transactionId", "paymentAmount", "purchaseLink", "status", "datetime"]),
  "demo-lead": P([...PERSON, "courseName", "scheduledAt", "info1", "info2"]),
  "test-submitted": P(["userName", "userEmail", "userPhone", "testTitle", "testSeriesName", "marksObtained", "totalMarks", "timeTaken", "submittedAt"]),
  "course-published": P(["courseId", "title", "price", "mrp", "validity", "category", "purchaseLink", "thumbnail", "publishedAt"]),
  "test-uploaded": P(["testTitle", "testSeriesName", "totalQuestions", "duration", "uploadedBy", "scheduledAt"]),
  contact: P([...PERSON, "info1", "info2", "info3", "datetime"]),
  refund: P([...PERSON, "itemName", "courseId", "transactionId", "paymentAmount", "invoiceNumber", "datetime"]),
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
  };
}
