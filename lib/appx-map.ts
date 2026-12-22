// Pure mapping for Appx webhooks: no database or framework imports, so it is unit-tested directly.

const classChange = (label: string) => ({ label, hint: "Records the class, course, subject and date in the event log.", benefit: "Use the log to check timetable changes before updating students. This event sends no emails and leaves your course catalogue unchanged." });
export const CLASS_EVENTS = {
  "live-class-created": classChange("Live Class Created"), "recorded-class-created": classChange("Recorded Class Created"),
  "live-class-deleted": classChange("Live Class Deleted"), "recorded-class-deleted": classChange("Recorded Class Deleted"),
} as const;
export const APPX_EVENTS = {
  signup: { label: "User Signup", hint: "Creates or updates the lead and starts “New enquiry” workflows.",
    benefit: "Every app install becomes a lead you can follow up. Powers the “signed up, not bought” audience and the signup trend in Analytics." },
  purchase: { label: "Successful Purchase", hint: "Records the enrollment, stops admission reminders and starts welcome workflows.",
    benefit: "Revenue, course and category sales, average order and repeat buyers in Analytics. Stops sales emails to students who already paid." },
  "payment-cancelled": { label: "Cancelled Payment", hint: "Logs the attempt and starts “Payment cancelled” recovery workflows.",
    benefit: "Your biggest quick win: students who almost paid. Feeds payment recovery emails and the call list of unrecovered payments." },
  "demo-lead": { label: "Demo Leads", hint: "Creates the lead, marks it as demo and starts demo workflows.",
    benefit: "Measures demo to purchase per course and lets you follow up every demo within a day." },
  "test-submitted": { label: "Test Submitted By Student", hint: "Logs the score on the lead and starts “Test submitted” workflows.",
    benefit: "Score bands (low, mid, high) let you send study plans to low scorers and upsell top scorers." },
  "course-published": { label: "New Course Published", hint: "Adds or updates the course with its price and purchase link.",
    benefit: "Keeps your course list, prices and categories in sync, so Analytics can split sales by category and mark new courses." },
  "test-uploaded": { label: "Test Uploaded", hint: "Logged for reference.",
    benefit: "Lets you announce new tests to test takers and track how many tests you publish." },
  contact: { label: "Website Contact Submission", hint: "Creates the lead and starts “New enquiry” workflows.",
    benefit: "Website enquiries land in the same lead list and funnel as app signups." },
  refund: { label: "Payment Refund", hint: "Marks the enrollment as refunded.",
    benefit: "Net sales and refund rate per course stay accurate, and refunded students get a feedback email instead of sales emails." },
  "video-watched": { label: "Video Watched", hint: "Logs the video on the student and adds to their intent score. Students with only a phone number are accepted.",
    benefit: "Shows who is actually studying: demo and free videos point to students close to buying, so they rise in Hot Leads." },
  ...CLASS_EVENTS,
} as const;
export type AppxEvent = keyof typeof APPX_EVENTS;
export const isAppxEvent = (value: unknown): value is AppxEvent => typeof value === "string" && Object.hasOwn(APPX_EVENTS, value);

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
  // userPhone on the User Phone field. Appx's own AdmitFlow refund webhook has userName there (R3); that still works, but the key is wrong.
  refund: [["transactionId", "TransactionId"], ["paymentAmount", "amount"], ["userPhone", "User Phone"], ["userEmail", "User Email"]],
  "live-class-created": [["title", "Title"], ["courseName", "Course name"], ["category", "category"], ["subject", "Subject"], ["datetime", "Datetime"]],
  "recorded-class-created": [["title", "Title"], ["courseName", "Course name"], ["category", "category"], ["subject", "Subject"], ["datetime", "Datetime"]],
  "live-class-deleted": [["title", "Title"], ["courseName", "Course name"], ["category", "category"], ["subject", "Subject"], ["datetime", "Datetime"]],
  "recorded-class-deleted": [["title", "Title"], ["courseName", "Course name"], ["category", "category"], ["subject", "Subject"], ["datetime", "Datetime"]],
  // AdmitFlow has no Video Watched webhook yet: these are the keys to add in Appx (lowercase Multiple-style keys work too).
  "video-watched": [["name", "Student Name"], ["phone", "Student Phone"], ["email", "Student Email"], ["itemName", "Course Name"], ["videoTitle", "Video Title"], ["isDemo", "Is Demo (only if your app offers it)"], ["watchedAt", "Timestamp"]],
};

const STUDENT = ["name", "phone", "email", "userName", "userEmail", "userPhone"];
const CONTACT_KEYS = new Set(["phone", "email", "userEmail", "userPhone"]);
// Keys the receiver cannot do without; every student event also needs an email or a phone.
const REQUIRED: Partial<Record<AppxEvent, string[]>> = { purchase: ["itemName"], "course-published": ["title"] };
/** The rows of an event's card on the Appx page: key to type, the Appx field to pick, and whether it must be there. */
export function appxKeyRows(event: AppxEvent): { key: string; field: string; need: "required" | "email or phone" | "optional" }[] {
  const keys = APPX_KEYS[event], student = keys.some(([k]) => STUDENT.includes(k));
  return keys.map(([key, field]) => ({ key, field, need: REQUIRED[event]?.includes(key) ? "required" : student && CONTACT_KEYS.has(key) ? "email or phone" : "optional" }));
}

/** "Last received 5 min ago" / "Not received yet", for the event cards. */
export function receivedAgo(last: Date | null, now: Date = new Date()) {
  if (!last) return "Not received yet";
  const s = Math.max(0, (+now - +last) / 1000);
  if (s < 60) return "Last received just now";
  if (s < 3600) return `Last received ${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `Last received ${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return `Last received ${d} day${d === 1 ? "" : "s"} ago`;
}

export type EventStat = { event: string; last: Date | null; day: number; rejected: number };
/** Per event: when it last arrived and how many in 24 hours; and how many of the events have arrived at least once. */
export function connectionSummary(rows: EventStat[]) {
  // Class schedule notifications are shown in the event log, outside the ten core connection cards.
  const events = (Object.keys(APPX_EVENTS).filter((e) => !(e in CLASS_EVENTS)) as AppxEvent[]);
  const by = Object.fromEntries(events.map((e) => [e, { last: null as Date | null, day: 0, rejected: 0 }])) as Record<AppxEvent, { last: Date | null; day: number; rejected: number }>;
  for (const r of rows) if (r.event in by) by[r.event as AppxEvent] = { last: r.last ? new Date(r.last) : null, day: Number(r.day) || 0, rejected: Number(r.rejected) || 0 };
  return { by, total: events.length, connected: events.filter((e) => by[e].last).length };
}

/** Accepts a JSON body or a key=value form body. */
/** What a webhook from any other tool can be mapped to: [field the panel reads, label]. */
export const MAP_FIELDS: [string, string][] = [["name", "Name"], ["email", "Email"], ["phone", "Phone"], ["courseName", "Course or product name"], ["courseId", "Course or product ID"], ["transactionId", "Payment or order ID"], ["paymentAmount", "Amount paid"], ["status", "Status"], ["purchaseLink", "Purchase link"], ["scheduledAt", "Date and time"], ["testTitle", "Test name"], ["marksObtained", "Marks obtained"], ["totalMarks", "Total marks"], ["category", "Category"], ["message", "Note"]];
/** Copies the sender's own keys (map: panel field → sender key or path like data.customer.email) onto the names the panel reads. Unmapped keys still work when they have the usual names. */
export function applyMap(b: Record<string, string>, map: Record<string, string> = {}): Record<string, string> {
  const out = { ...b }, sq = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
  const byName = new Map(Object.keys(b).map((k) => [sq(k), k]));
  for (const [to, from] of Object.entries(map)) {
    const key = from && (from in b ? from : byName.get(sq(from)));
    if (key && b[key] !== undefined && b[key] !== "") out[to] = b[key];
  }
  return out;
}

export function parseBody(raw: string, contentType = ""): Record<string, string> {
  const flat = (o: unknown, path = ""): Record<string, string> => {
    const out: Record<string, string> = {};
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object" && !Array.isArray(v)) { const inner = flat(v, `${path}${k}.`); Object.assign(out, inner); } // nested { data: {...} }
      else { out[k] = v == null ? "" : String(v); if (path) out[`${path}${k}`] = out[k]; } // also reachable by its full path, for example data.customer.email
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
// The same few dozen keys come back in every event, so each is cleaned once. Capped: keys arrive from outside.
const SQUASHED = new Map<string, string>();
const squash = (k: string) => {
  let v = SQUASHED.get(k);
  if (v === undefined) { v = k.toLowerCase().replace(/[^a-z0-9]/g, ""); if (SQUASHED.size < 2000 && k.length <= 100) SQUASHED.set(k, v); }
  return v;
};
const LOWERED = new WeakMap<Record<string, string>, Record<string, string>>();
/** Body keys normalised once per body, so many picks on the same body stay cheap. */
const lowered = (b: Record<string, string>) => {
  let l = LOWERED.get(b);
  if (!l) { l = {}; for (const k in b) l[squash(k)] = b[k]; LOWERED.set(b, l); }
  return l;
};
export function pick(b: Record<string, string>, ...keys: string[]) {
  const lower = lowered(b);
  for (const k of keys) {
    const v = (lower[squash(k)] ?? "").trim();
    if (v && !UNFILLED.test(v) && v.toLowerCase() !== "null" && v.toLowerCase() !== "undefined") return v;
  }
  return "";
}
// Appx sends links like "yourinstitute.classx.co.in/quick-pay/3/86" with no scheme.
export const withScheme = (s: string) => (!s || /^https?:\/\//i.test(s) ? s : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s) ? `https://${s}` : "");
/** Score band used for tags and segments: under 40% low, under 70% mid, else high. */
export const scoreBand = (marks: string, total: string) => {
  const m = Number(marks), t = Number(total);
  if (!marks.trim() || !(t > 0) || !Number.isFinite(m)) return null;
  const pct = Math.round((m / t) * 100);
  return { pct, band: pct < 40 ? "low" : pct < 70 ? "mid" : "high" };
};
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "16 Dec 2026, 10:11 PM" (Appx's own format, in IST), also with a full month name or a 24-hour time. */
const parseDayMonthName = (s: string) => {
  const m = s.match(/^(\d{1,2})[\s-]+([a-z]{3,9})\.?[\s,-]+(\d{4})(?:\s*,?\s*(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]\.?m\.?)?)?$/i);
  if (!m) return undefined;
  const w = m[2].toLowerCase(), mon = MONTHS.findIndex((x) => x === w || x.slice(0, 3) === w || (w === "sept" && x === "september"));
  const day = Number(m[1]), year = Number(m[3]), min = Number(m[5] ?? 0);
  // 31 Feb and the like are refused, not rolled over into March.
  if (mon < 0 || day < 1 || new Date(Date.UTC(year, mon, day)).getUTCDate() !== day || min > 59) return null;
  let h = Number(m[4] ?? 0);
  const ap = m[6]?.[0]?.toLowerCase();
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === "p" ? 12 : 0); }
  else if (h > 23) return null;
  const pad = (n: number | string) => String(n).padStart(2, "0");
  return new Date(`${year}-${pad(mon + 1)}-${pad(day)}T${pad(h)}:${pad(min)}:00+05:30`);
};
/** Appx dates arrive as ISO strings, "YYYY-MM-DD HH:mm:ss", "16 Dec 2026, 10:11 PM" (IST) or epoch seconds/ms. */
export const parseWhen = (raw: string) => {
  const s = (raw || "").trim();
  if (!s) return null;
  let d: Date;
  const named = parseDayMonthName(s);
  if (named !== undefined) d = named ?? new Date(NaN);
  else if (/^\d{9,13}$/.test(s)) d = new Date(Number(s) < 1e12 ? Number(s) * 1000 : Number(s));
  else if (/[T ]\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(s)) d = new Date(s);
  else {
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?\s*([ap]m)?)?/i); // Indian DD-MM-YYYY
    const ymd = s.match(/^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?\s*([ap]m)?)?/i);
    const p = dmy ? [dmy[3], dmy[2], dmy[1], dmy[4], dmy[5], dmy[6], dmy[7]] : ymd ? [ymd[1], ymd[2], ymd[3], ymd[4], ymd[5], ymd[6], ymd[7]] : null;
    if (p) {
      let hour = Number(p[3] ?? 0); const suffix = p[6]?.toLowerCase();
      if (suffix) hour = (hour % 12) + (suffix === "pm" ? 12 : 0);
      d = new Date(`${p[0]}-${p[1].padStart(2, "0")}-${p[2].padStart(2, "0")}T${String(hour).padStart(2, "0")}:${p[4] ?? "00"}:${p[5] ?? "00"}+05:30`);
    } else d = new Date(s); // no zone given: IST
  }
  return isNaN(+d) ? null : d;
};
/** When an event happened: its own time when it has a readable one that is not in the future, else when it was received (R4). */
export const eventTime = (raw: string, received: Date = new Date()) => {
  const d = parseWhen(raw);
  return d && +d <= +received ? d : received;
};
export const amountOf =(s: string) => { const n = Number(s.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? Math.round(n) : 0; };
export const paymentAmount = (b: Record<string, string>) => amountOf(pick(b, "paymentAmount", "amount", "price"));
export const courseOfVideo = (name: string) => name.replace(/\s*\*\s*$/, "").trim();

/** A phone number's last 10 digits (what leads.phone_key stores); "" when it has fewer than 8 digits. */
export const phoneKey = (s: string) => { const d = String(s ?? "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-10) : ""; };
/** Text that is only a phone number (8+ digits once +, spaces, dashes, dots and brackets are removed). */
const looksLikePhone = (s: string) => /^\+?[\d\s\-().]+$/.test(s) && s.replace(/\D/g, "").length >= 8;
/** Students who arrive with only a phone number are stored under this address. It is never emailed (lib/mail.ts and MAILABLE skip it). */
export const PLACEHOLDER_DOMAIN = "noemail.invalid";
export const placeholderEmail = (phone: string) => { const k = phoneKey(phone); return k ? `${k}@${PLACEHOLDER_DOMAIN}` : ""; };
export const isPlaceholderEmail = (email: string) => String(email ?? "").toLowerCase().endsWith(`@${PLACEHOLDER_DOMAIN}`);
/**
 * Which lead an Appx event belongs to (Review Focus 2). An email in the payload wins: that address may get consent, and a placeholder lead
 * of the same phone (and name) takes it over when no lead has it yet. Without an email, a lead with the same phone is used only when its
 * name is empty or the same (siblings and parents share phones); else the phone's placeholder. Without an email nothing is ever consented
 * and stored names and phones are only filled in. Null: neither a valid email nor a phone.
 */
export function resolveStudent(p: { email: string; phone: string; name: string }, samePhone: { id: number; email: string; name: string }[], emailTaken: boolean):
  { email: string; consent: boolean; fillOnly: boolean; upgradeFrom: number | null } | null {
  const email = String(p.email ?? "").trim().toLowerCase(), valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 190 && !isPlaceholderEmail(email);
  const ph = placeholderEmail(p.phone), norm = (s: string) => String(s ?? "").trim().toLowerCase();
  const fits = (stored: string) => !norm(stored) || !norm(p.name) || norm(stored) === norm(p.name);
  if (valid) {
    const old = ph && !emailTaken ? samePhone.find((l) => l.email === ph && fits(l.name)) : undefined;
    return { email, consent: true, fillOnly: false, upgradeFrom: old?.id ?? null };
  }
  if (!ph) return null;
  const match = [...samePhone].sort((a, b) => Number(isPlaceholderEmail(a.email)) - Number(isPlaceholderEmail(b.email)) || b.id - a.id).find((l) => fits(l.name));
  return { email: match?.email ?? ph, consent: false, fillOnly: true, upgradeFrom: null };
}
/** A demo or free video: the isDemo flag says so, or the title has one of the words (default "demo", "free"). */
export function isDemoVideo(title: string, words: string[] = ["demo", "free"], flag = "") {
  if (/^(1|true|yes|y)$/i.test(flag.trim())) return true;
  const t = ` ${String(title ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return words.some((w) => w && t.includes(` ${w.toLowerCase().trim()} `));
}

/**
 * The fields the panel reads, from a webhook body in either Appx key style (R1): AdmitFlow camelCase (phone, itemName, paymentAmount, userPhone…)
 * or Multiple lowercase (number, item, coursename, amount, mode, time, testname…). Keys match in any case. `event` settles the keys whose meaning
 * depends on it: on a video event `title` is the video, on a test upload it is the test.
 */
export function normalize(b: Record<string, string>, event = "") {
  const video = event === "video-watched";
  const rawName = pick(b, "name", "userName", "studentName", "fullName");
  // Appx's refund webhook maps userName to the User Phone field (R3): a "name" that is only a phone number is the phone.
  const nameIsPhone = looksLikePhone(rawName);
  return {
    name: nameIsPhone ? "" : rawName,
    email: pick(b, "email", "userEmail", "studentEmail", "emailId").toLowerCase(),
    phone: (pick(b, "phone", "userPhone", "studentPhone", "number", "mobile", "phoneNumber") || (nameIsPhone ? rawName : "")).slice(0, 30),
    district: pick(b, "district", "city"),
    // Course names on video events end with a stray "*" (R2): trailing stars and spaces never belong to the name.
    course: video ? courseOfVideo(pick(b, "courseName", "itemName", "item")) : pick(b, "courseName", "itemName", "item", "title", "testSeriesName"),
    courseId: pick(b, "courseId", "itemId"),
    // Appx sends the same text "free_course" for every free order: as an ID it made each one after the first look like a duplicate.
    txn: pick(b, "transactionId", "orderId", "invoiceNumber", "paymentId").replace(/^free_course$/i, ""),
    amount: amountOf(pick(b, "paymentAmount", "amount", "price")),
    price: amountOf(pick(b, "price", "mrp")),
    link: withScheme(pick(b, "purchaseLink", "link", "url")),
    mrp: amountOf(pick(b, "mrp")),
    status: pick(b, "status").toLowerCase().slice(0, 30),
    expiry: pick(b, "expiryDate", "validTill"),
    when: pick(b, "scheduledAt", "purchaseDate", "submittedAt", "watchedAt", "datetime", "timestamp", "time", "publishedAt"),
    test: event === "test-uploaded" ? pick(b, "testTitle", "testName", "title", "testSeriesName") : pick(b, "testTitle", "testName", "testSeriesName"),
    marks: pick(b, "marksObtained"),
    total: pick(b, "totalMarks"),
    note: ["info1", "info2", "info3", "info4", "info5", "message"].map((k) => pick(b, k)).filter(Boolean).join(" · ").slice(0, 400),
    category: pick(b, "category"),
    validity: pick(b, "validity"),
    state: pick(b, "state"),
    mode: pick(b, "paymentMode", "mode"),
    coupon: pick(b, "couponCode", "coupon"),
    product: pick(b, "productType"),
    video: (video ? pick(b, "videoTitle", "videoName", "lectureName", "title") : pick(b, "videoTitle", "videoName", "lectureName")).slice(0, 190),
    isDemo: pick(b, "isDemo", "demo", "isFree"),
  };
}


/**
 * Every key normalize() can read, in any of its spellings (matched the way pick() matches: case and punctuation ignored).
 * Keep in step with normalize: tests/slim-body.test.ts fails when normalize reads a key that is not listed here.
 */
export const NORMALIZE_KEYS = [
  "name", "userName", "studentName", "fullName", "email", "userEmail", "studentEmail", "emailId",
  "phone", "userPhone", "studentPhone", "number", "mobile", "phoneNumber", "district", "city",
  "courseName", "itemName", "item", "title", "testSeriesName", "courseId", "itemId",
  "transactionId", "orderId", "invoiceNumber", "paymentId", "paymentAmount", "amount", "price", "mrp",
  "purchaseLink", "link", "url", "status", "expiryDate", "validTill",
  "scheduledAt", "purchaseDate", "submittedAt", "watchedAt", "datetime", "timestamp", "time", "publishedAt",
  "testTitle", "testName", "marksObtained", "totalMarks", "info1", "info2", "info3", "info4", "info5", "message",
  "category", "validity", "state", "paymentMode", "mode", "couponCode", "coupon", "productType",
  "videoTitle", "videoName", "lectureName", "isDemo", "demo", "isFree",
];
const READ = new Set(NORMALIZE_KEYS.map(squash));
/** The events that arrive by the tens of thousands a day and are read back only through normalize(). */
export const SLIM_EVENTS = new Set(["test-submitted", "demo-lead"]);
/**
 * A smaller copy of a stored webhook body: only the fields normalize() reads, so analytics, the Monitor page and exports show exactly
 * what they showed with the full body, at a fraction of the storage. Returns the body unchanged when it would not get smaller
 * or is not a flat set of fields. Safe to run twice.
 */
export function slimBody(raw: string): string {
  const t = raw.trim();
  if (!t || t.length < 200) return raw;
  const b = parseBody(t), slim: Record<string, string> = {};
  for (const k in b) if (READ.has(squash(k))) slim[k] = b[k];
  const out = JSON.stringify(slim);
  return out.length < t.length * 0.9 ? out : raw;
}

/** The Appx events a business switched off (saved with its Appx settings as `off`). Anything unreadable or unknown counts as nothing switched off. */
export function eventsOff(integration: unknown): Set<AppxEvent> {
  let v: unknown = integration;
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { return new Set(); } }
  const off = v && typeof v === "object" ? (v as { off?: unknown }).off : null;
  return new Set(Array.isArray(off) ? off.filter((e): e is AppxEvent => typeof e === "string" && isAppxEvent(e)) : []);
}

/** What to do about a refused webhook call, from the reason stored with it. */
export function rejectFix(note: string) {
  if (/X-(Webhook-Secret|Razorpay-Signature)/i.test(note)) return "Copy the secret from this page into the webhook in the sending tool.";
  if (/valid email or phone/i.test(note)) return "The student has no valid email or phone, or both keys are missing in the webhook. Add the email or phone key (phone, or number), then send the event again.";
  if (/valid email/i.test(note)) return "The student has no valid email, or the email key is missing in the webhook. Check the key, then add the student by hand in Leads.";
  if (/No course/i.test(note)) return "Add the course name key (itemName, or title for a new course) to the webhook.";
  if (/limit reached/i.test(note)) return "Your plan is full. Upgrade it on Billing or remove old leads.";
  return "Check the reason, correct it in the sending tool and send the event again.";
}

export type EventRow = { event: string; created_at: Date; payload: string };
const inc = <T extends Record<string, number>>(m: Map<string, T>, k: string, blank: T, add: Partial<T>) => {
  const r = m.get(k) ?? { ...blank };
  for (const [f, v] of Object.entries(add)) (r as Record<string, number>)[f] += v as number;
  m.set(k, r);
};
const sorted = <T,>(m: Map<string, T>, by: (v: T) => number, n = 15) => [...m.entries()].sort((a, b) => by(b[1]) - by(a[1])).slice(0, n).map(([label, v]) => ({ label, ...v }));
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const COURSE_EVENTS = new Set(["purchase", "payment-cancelled", "demo-lead", "refund", "course-published"]);
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Everything the Appx analytics page shows, computed from stored webhook bodies (oldest first).
 * `course` keeps only events about that course; `tz` buckets days, weekdays and hours in your business's zone.
 */
export function appxStats(rows: EventRow[], opt: { course?: string; tz?: string; category?: string; categoryOf?: Record<string, string>; guess?: (name: string) => string; kind?: string; kindOf?: (name: string) => string; hourly?: boolean } = {}) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: opt.tz || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" });
  const catOf = (c: string) => (c && (opt.categoryOf?.[c.toLowerCase()] || opt.guess?.(c))) || "Uncategorised";
  // Formatting dates in a zone is slow; every zone offset is a multiple of 15 minutes, so cache per quarter hour.
  const zoneCache = new Map<number, { day: string; hour: number; wd: number }>();
  const local = (d: Date) => {
    const key = Math.floor(+d / 9e5);
    let v = zoneCache.get(key);
    if (!v) {
      const p = Object.fromEntries(parts.formatToParts(new Date(key * 9e5)).map((x) => [x.type, x.value]));
      v = { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, wd: WEEKDAYS.indexOf(p.weekday) };
      zoneCache.set(key, v);
    }
    return v;
  };
  const count: Record<string, number> = {};
  const emails: Record<string, Set<string>> = { signup: new Set(), "demo-lead": new Set(), contact: new Set(), purchase: new Set(), "test-submitted": new Set() };
  const C = { purchases: 0, revenue: 0, cancelled: 0, refunds: 0, refunded: 0, demos: 0 };
  const category = new Map<string, typeof C & { courses: number }>(), month = new Map<string, { revenue: number; refunded: number; purchases: number }>();
  const courseBuyers = new Map<string, Set<string>>(), catBuyers = new Map<string, Set<string>>(), catCourses = new Map<string, Set<string>>();
  const published: { title: string; price: number; mrp: number; category: string; at: Date }[] = [];
  const course = new Map<string, typeof C>(), mode = new Map<string, { n: number; amt: number }>(), coupon = new Map<string, { n: number; amt: number }>(), product = new Map<string, { n: number; amt: number }>();
  const place = new Map<string, { signups: number; purchases: number }>();
  const stateMap = new Map<string, { signups: number; purchases: number; revenue: number }>();
  const ST = { signups: 0, purchases: 0, revenue: 0 };
  const test = new Map<string, { n: number; pct: number; best: number; low: number }>();
  const series = new Map<string, { signups: number; purchases: number; revenue: number; cancelled: number }>();
  const S = { signups: 0, purchases: 0, revenue: 0, cancelled: 0 };
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]); // purchases by weekday x hour
  const scoreBuckets = [0, 0, 0, 0, 0]; // 0-19, 20-39, 40-59, 60-79, 80-100
  const status = new Map<string, number>(); // Appx lead status on cancelled payments, such as "hot"
  let gross = 0, refundAmt = 0;
  const firstTouch = new Map<string, Date>(), firstBuy = new Map<string, Date>(), buyCount = new Map<string, number>(), spend = new Map<string, number>();
  const bought = new Map<string, Date[]>(); // email|course -> purchase times
  const txnCourse = new Map<string, string>(); // Appx refunds carry only the transaction ID
  const shown = new Map<string, string>(); // student key -> the address to show
  const cancels: { who: string; email: string; name: string; phone: string; course: string; link: string; status: string; at: Date }[] = [];
  const purchases: { email: string; name: string; course: string; amount: number; mode: string; coupon: string; at: Date }[] = [];
  const tests: { email: string; name: string; test: string; marks: string; total: string; at: Date }[] = [];
  const best = new Map<string, { email: string; name: string; test: string; pct: number; at: Date }>(); // each student's best score in the period

  for (const r of rows) {
    const d = normalize(parseBody(r.payload || ""), r.event);
    // One student is one key: their phone when sent (so phone-only and email events of the same person count once), else their email.
    const pk = phoneKey(d.phone), who = pk ? `ph:${pk}` : d.email;
    if (!d.email) d.email = placeholderEmail(d.phone); // shown as the lead is stored
    if (who && d.email && (!shown.has(who) || isPlaceholderEmail(shown.get(who)!))) shown.set(who, d.email);
    const at = new Date(r.created_at);
    if (r.event === "purchase" && d.txn) txnCourse.set(d.txn, d.course);
    const courseName = d.course || (r.event === "refund" ? txnCourse.get(d.txn) ?? "" : "");
    if (opt.course && (!COURSE_EVENTS.has(r.event) || courseName !== opt.course)) continue;
    const cat = catOf(courseName);
    if (opt.category && (!COURSE_EVENTS.has(r.event) || cat !== opt.category)) continue;
    if (opt.kind && (!COURSE_EVENTS.has(r.event) || opt.kindOf?.(courseName) !== opt.kind)) continue; // product type: courses, test series, digital, other
    const CB = { purchases: 0, revenue: 0, cancelled: 0, refunds: 0, refunded: 0, demos: 0, courses: 0 };
    if (COURSE_EVENTS.has(r.event) && courseName) { catCourses.set(cat, (catCourses.get(cat) ?? new Set()).add(courseName)); }
    count[r.event] = (count[r.event] ?? 0) + 1;
    if (who && emails[r.event]) emails[r.event].add(who);
    if (who && r.event !== "purchase" && r.event !== "refund" && !firstTouch.has(who)) firstTouch.set(who, at);
    const L = local(at);
    const loc = d.state || d.district;
    if (r.event === "signup") { inc(series, opt.hourly ? `${L.day} ${String(L.hour).padStart(2, "0")}` : L.day, S, { signups: 1 }); if (loc) inc(place, loc, { signups: 0, purchases: 0 }, { signups: 1 }); if (d.state) inc(stateMap, d.state, ST, { signups: 1 }); }
    if (r.event === "demo-lead" && courseName) { inc(course, courseName, C, { demos: 1 }); inc(category, cat, CB, { demos: 1 }); }
    if (r.event === "course-published") published.push({ title: d.course, price: d.price, mrp: d.mrp, category: d.category || cat, at });
    if (r.event === "purchase") {
      gross += d.amount;
      inc(series, opt.hourly ? `${L.day} ${String(L.hour).padStart(2, "0")}` : L.day, S, { purchases: 1, revenue: d.amount });
      inc(course, courseName || "Unknown", C, { purchases: 1, revenue: d.amount });
      inc(category, cat, CB, { purchases: 1, revenue: d.amount });
      inc(month, L.day.slice(0, 7), { revenue: 0, refunded: 0, purchases: 0 }, { revenue: d.amount, purchases: 1 });
      if (who) { courseBuyers.set(courseName || "Unknown", (courseBuyers.get(courseName || "Unknown") ?? new Set()).add(who)); catBuyers.set(cat, (catBuyers.get(cat) ?? new Set()).add(who)); }
      inc(mode, d.mode || "Not reported", { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.coupon) inc(coupon, d.coupon.toUpperCase(), { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.product) inc(product, d.product, { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (loc) inc(place, loc, { signups: 0, purchases: 0 }, { purchases: 1 });
      if (d.state) inc(stateMap, d.state, ST, { purchases: 1, revenue: d.amount });
      if (L.wd >= 0) heat[L.wd][L.hour]++;
      if (who) {
        if (!firstBuy.has(who)) firstBuy.set(who, at);
        buyCount.set(who, (buyCount.get(who) ?? 0) + 1);
        spend.set(who, (spend.get(who) ?? 0) + d.amount);
      }
      const key = `${who}|${courseName}`;
      const list = bought.get(key); if (list) list.push(at); else bought.set(key, [at]);
      purchases.push({ email: d.email, name: d.name, course: courseName, amount: d.amount, mode: d.mode, coupon: d.coupon, at });
    }
    if (r.event === "payment-cancelled") {
      inc(course, courseName || "Unknown", C, { cancelled: 1 });
      inc(category, cat, CB, { cancelled: 1 });
      inc(series, opt.hourly ? `${L.day} ${String(L.hour).padStart(2, "0")}` : L.day, S, { cancelled: 1 });
      if (d.status) status.set(d.status, (status.get(d.status) ?? 0) + 1);
      cancels.push({ who, email: d.email, name: d.name, phone: d.phone, course: courseName, link: d.link, status: d.status, at });
    }
    if (r.event === "refund") {
      refundAmt += d.amount;
      inc(course, courseName || "Unknown", C, { refunds: 1, refunded: d.amount });
      inc(category, cat, CB, { refunds: 1, refunded: d.amount });
      inc(month, L.day.slice(0, 7), { revenue: 0, refunded: 0, purchases: 0 }, { refunded: d.amount });
      if (who) spend.set(who, (spend.get(who) ?? 0) - d.amount);
    }
    if (r.event === "test-submitted") {
      const sb = scoreBand(d.marks, d.total);
      const pct = sb?.pct ?? 0;
      if (sb) scoreBuckets[Math.min(4, Math.floor(Math.min(100, Math.max(0, pct)) / 20))]++;
      const cur = test.get(d.test || "Untitled") ?? { n: 0, pct: 0, best: 0, low: 0 };
      test.set(d.test || "Untitled", { n: cur.n + 1, pct: cur.pct + pct, best: Math.max(cur.best, pct), low: cur.low + (sb?.band === "low" ? 1 : 0) });
      tests.push({ email: d.email, name: d.name, test: d.test, marks: d.marks, total: d.total, at });
      if (sb && who && pct >= (best.get(who)?.pct ?? -1)) best.set(who, { email: d.email, name: d.name, test: d.test || "Untitled", pct: Math.round(pct), at });
    }
  }
  // A cancelled payment is recovered when the same student later buys the same course.
  const recovered = cancels.filter((c) => (bought.get(`${c.who}|${c.course}`) ?? []).some((t) => t >= c.at));
  const rec = new Set(recovered), open = cancels.filter((c) => !rec.has(c)).reverse();
  const reach = new Set([...emails.signup, ...emails["demo-lead"], ...emails.contact]);
  const demoed = new Set(emails["demo-lead"]);
  const buyers = emails.purchase, testTakers = emails["test-submitted"];
  // Each student once: an open cancelled payment, or reached the funnel and never bought.
  const winBack = new Set([...open.map((c) => c.who).filter(Boolean), ...[...reach].filter((e) => !buyers.has(e))]).size;
  const days = [...firstBuy].filter(([e, t]) => firstTouch.has(e) && firstTouch.get(e)! <= t).map(([e, t]) => (+t - +firstTouch.get(e)!) / 864e5);
  return {
    count, gross, refundAmt, net: gross - refundAmt,
    funnel: { reached: reach.size, demo: [...reach].filter((e) => demoed.has(e)).length, bought: [...reach].filter((e) => buyers.has(e)).length, buyers: buyers.size },
    recovery: { cancelled: cancels.length, recovered: recovered.length, open: open.slice(0, 100) }, winBack,
    buyers: {
      count: buyers.size, repeat: [...buyCount.values()].filter((n) => n > 1).length, perBuyer: buyers.size ? Math.round((gross - refundAmt) / buyers.size) : 0,
      daysToBuy: median(days), testTakers: testTakers.size, testTakersBought: [...testTakers].filter((e) => buyers.has(e)).length,
    },
    topSpenders: [...spend.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w, amt]) => ({ email: shown.get(w) ?? w, amt, n: buyCount.get(w) ?? 0 })),
    byCourse: sorted(course, (v) => v.revenue + v.purchases + v.cancelled + v.demos, 50).map((c) => ({ ...c, buyers: courseBuyers.get(c.label)?.size ?? 0, category: catOf(c.label) })),
    byCategory: sorted(category, (v) => v.revenue + v.purchases + v.demos, 30).map((c) => ({ ...c, buyers: catBuyers.get(c.label)?.size ?? 0, courses: catCourses.get(c.label)?.size ?? 0 })),
    months: [...month.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, v]) => ({ label, ...v, net: v.revenue - v.refunded })),
    published: published.reverse(),
    byMode: sorted(mode, (v) => v.amt), byCoupon: sorted(coupon, (v) => v.n), byProduct: sorted(product, (v) => v.amt),
    byPlace: sorted(place, (v) => v.signups + v.purchases, 20),
    byState: sorted(stateMap, (v) => v.purchases * 1e6 + v.signups, 200),
    byTest: sorted(test, (v) => v.n, 30).map((t) => ({ ...t, avg: t.n ? Math.round(t.pct / t.n) : 0 })),
    byStatus: sorted(new Map([...status].map(([k, n]) => [k, { n }])), (v) => v.n),
    scoreBuckets, heat,
    series: [...series.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, v]) => ({ label, ...v })),
    recentPurchases: purchases.reverse().slice(0, 25), recentTests: tests.reverse().slice(0, 25),
    // 70%+ best score and no purchase in the period; the page also drops anyone with an active enrollment.
    topScorers: [...best].filter(([w, x]) => x.pct >= 70 && !buyers.has(w)).map(([, x]) => x).sort((a, b) => b.pct - a.pct || +b.at - +a.at).slice(0, 200),
  };
}

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/**
 * A Razorpay webhook body as one of the panel's events: payment.captured / order.paid = purchase, payment.failed = cancelled payment, refund.processed = refund.
 * Amounts arrive in paise. The student comes from the payment (email, contact) and its notes (name, course, coupon); put those in the payment link or checkout notes.
 */
export function razorpayEvent(p: Any): { event: AppxEvent; body: Record<string, string>; id: string } | null {
  const name = String(p?.event ?? ""), pay: Any = p?.payload?.payment?.entity ?? {}, refund: Any = p?.payload?.refund?.entity ?? {};
  const event: AppxEvent | null = name === "payment.captured" || name === "order.paid" ? "purchase" : name === "payment.failed" ? "payment-cancelled" : name === "refund.processed" ? "refund" : null;
  if (!event || !pay?.id) return null;
  const notes: Any = Array.isArray(pay.notes) ? {} : pay.notes ?? {}, str = (v: unknown) => (v == null ? "" : String(v));
  const rupees = (paise: unknown) => String(Math.round(Number(paise ?? 0)) / 100);
  const course = str(notes.course ?? notes.course_name ?? notes.item ?? notes.product ?? pay.description);
  const body: Record<string, string> = {
    name: str(notes.name ?? notes.student_name ?? notes.student), email: str(pay.email ?? notes.email), phone: str(pay.contact ?? notes.phone),
    itemName: course, courseName: course, transactionId: str(event === "refund" ? refund.id || pay.id : pay.id), paymentAmount: rupees(event === "refund" ? refund.amount ?? pay.amount_refunded : pay.amount),
    paymentMode: str(pay.method), currency: str(pay.currency || "INR"), status: str(event === "payment-cancelled" ? "failed" : pay.status),
    purchaseDate: pay.created_at ? new Date(Number(pay.created_at) * 1000).toISOString() : "", couponCode: str(notes.coupon ?? notes.coupon_code), category: str(notes.category),
    info1: event === "payment-cancelled" ? str(pay.error_description) : "",
  };
  return { event, body, id: str(p?.id ?? p?.payload?.payment?.entity?.id) };
}
