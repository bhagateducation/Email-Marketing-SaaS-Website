// Pure mapping for Appx webhooks: no database or framework imports, so it is unit-tested directly.

const classChange = (label: string) => ({
  label, hint: "Records the class, course, subject and date in the event log.",
  benefit: "Use the log to check timetable changes before updating students. This event sends no emails and leaves your course catalogue unchanged.",
});
export const CLASS_EVENTS = {
  "live-class-created": classChange("Live Class Created"),
  "recorded-class-created": classChange("Recorded Class Created"),
  "live-class-deleted": classChange("Live Class Deleted"),
  "recorded-class-deleted": classChange("Recorded Class Deleted"),
} as const;

export const APPX_EVENTS = {
  signup: { label: "User Signup", hint: "Creates or updates a lead with a valid email and checks the enabled signup workflows.",
    benefit: "Track signups in Analytics and find students who signed up without buying." },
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
  "test-uploaded": { label: "Test Uploaded", hint: "Logs the test and creates a draft announcement in Campaigns when a title is supplied.",
    benefit: "Lets you announce new tests to test takers and track how many tests you publish." },
  contact: { label: "Website Contact Submission", hint: "Creates the lead and starts “New enquiry” workflows.",
    benefit: "Website enquiries land in the same lead list and funnel as app signups." },
  "video-watched": { label: "Video Watched By Student", hint: "Saves which class the student watched, once per video with a count. Creates the student if new.",
    benefit: "See what each student is really studying, and who is watching demo classes but has not bought yet." },
  refund: { label: "Payment Refund", hint: "Marks a matching enrollment as refunded and stops its renewal reminders.",
    benefit: "Track net sales and refunds per course. Enable the refund workflow to request feedback." },
  ...CLASS_EVENTS,
} as const;
export type AppxEvent = keyof typeof APPX_EVENTS;
export const isAppxEvent = (value: unknown): value is AppxEvent => typeof value === "string" && Object.hasOwn(APPX_EVENTS, value);

const same = (keys: string[]) => keys.map((k) => [k[0].toLowerCase() + k.slice(1), k] as [string, string]);
const BASE: [string, string][] = [["name", "Name"], ["phone", "Number"], ["email", "Email"]];
const ORDER: [string, string][] = [["name", "Name"], ["phone", "Number"], ["email", "E-mail"]];
const CLASS_KEYS: [string, string][] = [["title", "Title"], ["courseName", "Course name"], ["category", "category"], ["subject", "Subject"], ["datetime", "Datetime"]];
// Appx "Key-Value Based" payload: [Key Name, the Appx field picked in its Select box].
export const APPX_KEYS: Record<AppxEvent, [string, string][]> = {
  signup: [...BASE, ...same(["District", "State", "Info1", "Info2", "Info3", "Info4", "Info5", "Datetime"])],
  purchase: [...ORDER, ["state", "State"], ["itemName", "Item Name"], ["transactionId", "Transaction ID"], ["paymentAmount", "Payment Amount"], ["currency", "Currency"], ["paymentMode", "Payment Mode"], ["purchaseDate", "Purchase Date"], ["expiryDate", "Expiry Date"], ["invoiceNumber", "Invoice Number"], ["couponCode", "Coupon Code"], ["productType", "Product Type"]],
  "payment-cancelled": [...ORDER, ["itemName", "Item Name"], ["status", "Status"], ["purchaseLink", "Purchase Link"]],
  "demo-lead": [...ORDER, ["itemName", "Item Name"], ["purchaseLink", "Purchase Link"]],
  "test-submitted": [["userName", "Student Name"], ["userEmail", "Student Email"], ["userPhone", "Student Phone"], ["testTitle", "Test Title"], ["marksObtained", "Marks Obtained"], ["totalMarks", "Total Marks"], ["submittedAt", "Submitted At"]],
  "course-published": [["courseId", "Course ID"], ["title", "Course Title"], ["price", "Price"], ["mrp", "MRP"], ["validity", "Validity"], ["category", "Category"], ["thumbnail", "Thumbnail URL"], ["publishedAt", "Published At"]],
  "test-uploaded": [["testTitle", "Test Title"], ["testSeriesName", "Test Series Name"], ["type", "Test Type"], ["uploadedBy", "Uploaded By"], ["totalQuestions", "Total Questions"], ["totalMarks", "Total Marks"], ["duration", "Duration (minutes)"], ["scheduledAt", "Scheduled At"], ["publishedAt", "Published At"]],
  contact: [...BASE, ["datetime", "Datetime"]],
  "video-watched": [["name", "Student Name"], ["email", "Student Email"], ["phone", "Student Phone"], ["courseName", "Course Name"], ["videoTitle", "Video Title"], ["timestamp", "Timestamp"]],
  // Refunds carry no student name: Appx only offers the phone and the email.
  refund: [["transactionId", "Transaction ID"], ["paymentAmount", "Amount"], ["userPhone", "User Phone"], ["userEmail", "User Email"]],
  "live-class-created": CLASS_KEYS,
  "recorded-class-created": CLASS_KEYS,
  "live-class-deleted": CLASS_KEYS,
  "recorded-class-deleted": CLASS_KEYS,
};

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
  if (!marks.trim() || !(t > 0) || !Number.isFinite(t) || !Number.isFinite(m)) return null;
  const pct = Math.round((m / t) * 100);
  return { pct, band: pct < 40 ? "low" : pct < 70 ? "mid" : "high" };
};
/** Appx dates arrive as ISO strings, "YYYY-MM-DD HH:mm:ss" or epoch seconds/ms. */
export const parseWhen = (raw: string) => {
  const s = (raw || "").trim();
  if (!s) return null;
  let d: Date;
  if (/^\d{9,13}$/.test(s)) d = new Date(Number(s) < 1e12 ? Number(s) * 1000 : Number(s));
  else if (/[T ]\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(s)) d = new Date(s);
  else {
    // Preserve seconds. Two different video views can arrive in the same minute.
    const iso = s.replace(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?=$|[ T])/, "$3-$2-$1");
    const p = iso.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d\d)(?::(\d\d)(?:\.\d+)?)?\s*(am|pm)?)?$/i);
    if (p) {
      const hour = Number(p[4] ?? 0), suffix = p[7]?.toLowerCase();
      if (suffix && (hour < 1 || hour > 12)) return null;
      const h = suffix ? hour % 12 + (suffix === "pm" ? 12 : 0) : hour;
      d = new Date(`${p[1]}-${p[2].padStart(2, "0")}-${p[3].padStart(2, "0")}T${String(h).padStart(2, "0")}:${p[5] ?? "00"}:${p[6] ?? "00"}+05:30`); // no zone given: IST
    } else d = new Date(s);
  }
  return isNaN(+d) ? null : d;
};
export const amountOf =(s: string) => { const n = Number(s.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? Math.round(n) : 0; };
export const paymentAmount = (b: Record<string, string>) => amountOf(pick(b, "paymentAmount", "amount", "price"));

/** In "video watched" events Appx ends the course name with a "*" that purchases and demo leads do not have. */
export const courseOfVideo = (name: string) => name.replace(/\s*\*\s*$/, "").trim();
/** Appx does not say which videos are demos, so the word in the title decides. */
export const isDemoVideo = (title: string) => /\bdemo\b/i.test(title);

/** A phone number in a name field (older refund webhooks map userName to Appx's "User Phone"). */
const isPhone = (s: string) => /^\+?[\d\s()-]+$/.test(s) && s.replace(/\D/g, "").length >= 10;

export function normalize(b: Record<string, string>, event?: string) {
  const name = pick(b, "name", "userName", "studentName", "fullName"), numberAsName = isPhone(name);
  return {
    name: numberAsName ? "" : name,
    email: pick(b, "email", "userEmail", "studentEmail", "emailId").toLowerCase(),
    phone: (pick(b, "phone", "userPhone", "studentPhone", "mobile", "phoneNumber", "number") || (numberAsName ? name : "")).slice(0, 30),
    district: pick(b, "district", "city"),
    course: pick(b, "courseName", "itemName", "item", "courseTitle") ||
      (event === "video-watched" || event === "test-uploaded" ? pick(b, "testSeriesName") : pick(b, "title", "testSeriesName")),
    courseId: pick(b, "courseId", "itemId"),
    // Appx sends the same text "free_course" for every free order: as an ID it made each one after the first look like a duplicate.
    txn: pick(b, "transactionId", "orderId", "invoiceNumber", "paymentId").replace(/^free_course$/i, ""),
    amount: paymentAmount(b),
    price: amountOf(pick(b, "price", "mrp")),
    link: withScheme(pick(b, "purchaseLink", "link", "url")),
    mrp: amountOf(pick(b, "mrp")),
    status: pick(b, "status").toLowerCase().slice(0, 30),
    expiry: pick(b, "expiryDate", "validTill"),
    when: pick(b, "scheduledAt", "purchaseDate", "submittedAt", "datetime", "timestamp", "publishedAt", "time"),
    test: pick(b, "testTitle", "testName") || (event === "test-uploaded" ? pick(b, "title") : "") || pick(b, "testSeriesName"),
    video: pick(b, "videoTitle", "videoName", "lectureName") || (event === "video-watched" ? pick(b, "title") : ""),
    marks: pick(b, "marksObtained"),
    total: pick(b, "totalMarks"),
    note: ["info1", "info2", "info3", "info4", "info5", "message"].map((k) => pick(b, k)).filter(Boolean).join(" · ").slice(0, 400),
    category: pick(b, "category"),
    validity: pick(b, "validity"),
    state: pick(b, "state"),
    mode: pick(b, "paymentMode", "mode"),
    coupon: pick(b, "couponCode", "coupon"),
    product: pick(b, "productType"),
  };
}


/** What to do about a refused webhook call, from the reason stored with it. */
export function rejectFix(note: string) {
  if (/No class title/i.test(note)) return "Map the title key to Title in Appx and resend this class event.";
  if (/Refund email does not match/i.test(note)) return "Check the transaction ID and student email against the original purchase before resending the refund.";
  if (/X-(Webhook-Secret|Razorpay-Signature)/i.test(note)) return "Copy the secret from this page into the webhook in the sending tool.";
  if (/valid email/i.test(note)) return "Check the email key in the webhook. For a phone-only signup, confirm the student’s email before adding them in Leads.";
  if (/No course/i.test(note)) return "Add the course name key (itemName, or title for a new course) to the webhook.";
  if (/No video title/i.test(note)) return "Add the video title key (videoTitle) to the webhook.";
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
  const cancels: { email: string; name: string; phone: string; course: string; link: string; status: string; at: Date }[] = [];
  const purchases: { email: string; name: string; course: string; amount: number; mode: string; coupon: string; at: Date }[] = [];
  const tests: { email: string; name: string; test: string; marks: string; total: string; at: Date }[] = [];
  const best = new Map<string, { email: string; name: string; test: string; pct: number; at: Date }>(); // each student's best score in the period

  for (const r of rows) {
    const d = normalize(parseBody(r.payload || ""));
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
    if (d.email && emails[r.event]) emails[r.event].add(d.email);
    if (d.email && r.event !== "purchase" && r.event !== "refund" && !firstTouch.has(d.email)) firstTouch.set(d.email, at);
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
      if (d.email) { courseBuyers.set(courseName || "Unknown", (courseBuyers.get(courseName || "Unknown") ?? new Set()).add(d.email)); catBuyers.set(cat, (catBuyers.get(cat) ?? new Set()).add(d.email)); }
      inc(mode, d.mode || "Not reported", { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.coupon) inc(coupon, d.coupon.toUpperCase(), { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (d.product) inc(product, d.product, { n: 0, amt: 0 }, { n: 1, amt: d.amount });
      if (loc) inc(place, loc, { signups: 0, purchases: 0 }, { purchases: 1 });
      if (d.state) inc(stateMap, d.state, ST, { purchases: 1, revenue: d.amount });
      if (L.wd >= 0) heat[L.wd][L.hour]++;
      if (d.email) {
        if (!firstBuy.has(d.email)) firstBuy.set(d.email, at);
        buyCount.set(d.email, (buyCount.get(d.email) ?? 0) + 1);
        spend.set(d.email, (spend.get(d.email) ?? 0) + d.amount);
      }
      const key = `${d.email}|${courseName}`;
      const list = bought.get(key); if (list) list.push(at); else bought.set(key, [at]);
      purchases.push({ email: d.email, name: d.name, course: courseName, amount: d.amount, mode: d.mode, coupon: d.coupon, at });
    }
    if (r.event === "payment-cancelled") {
      inc(course, courseName || "Unknown", C, { cancelled: 1 });
      inc(category, cat, CB, { cancelled: 1 });
      inc(series, opt.hourly ? `${L.day} ${String(L.hour).padStart(2, "0")}` : L.day, S, { cancelled: 1 });
      if (d.status) status.set(d.status, (status.get(d.status) ?? 0) + 1);
      cancels.push({ email: d.email, name: d.name, phone: d.phone, course: courseName, link: d.link, status: d.status, at });
    }
    if (r.event === "refund") {
      refundAmt += d.amount;
      inc(course, courseName || "Unknown", C, { refunds: 1, refunded: d.amount });
      inc(category, cat, CB, { refunds: 1, refunded: d.amount });
      inc(month, L.day.slice(0, 7), { revenue: 0, refunded: 0, purchases: 0 }, { refunded: d.amount });
      if (d.email) spend.set(d.email, (spend.get(d.email) ?? 0) - d.amount);
    }
    if (r.event === "test-submitted") {
      const sb = scoreBand(d.marks, d.total);
      const pct = sb?.pct ?? 0;
      if (sb) scoreBuckets[Math.min(4, Math.floor(Math.min(100, Math.max(0, pct)) / 20))]++;
      const cur = test.get(d.test || "Untitled") ?? { n: 0, pct: 0, best: 0, low: 0 };
      test.set(d.test || "Untitled", { n: cur.n + 1, pct: cur.pct + pct, best: Math.max(cur.best, pct), low: cur.low + (sb?.band === "low" ? 1 : 0) });
      tests.push({ email: d.email, name: d.name, test: d.test, marks: d.marks, total: d.total, at });
      if (sb && d.email && pct >= (best.get(d.email)?.pct ?? -1)) best.set(d.email, { email: d.email, name: d.name, test: d.test || "Untitled", pct: Math.round(pct), at });
    }
  }
  // A cancelled payment is recovered when the same student later buys the same course.
  const recovered = cancels.filter((c) => (bought.get(`${c.email}|${c.course}`) ?? []).some((t) => t >= c.at));
  const rec = new Set(recovered), open = cancels.filter((c) => !rec.has(c)).reverse();
  const reach = new Set([...emails.signup, ...emails["demo-lead"], ...emails.contact]);
  const demoed = new Set(emails["demo-lead"]);
  const buyers = emails.purchase, testTakers = emails["test-submitted"];
  // Each student once: an open cancelled payment, or reached the funnel and never bought.
  const winBack = new Set([...open.map((c) => c.email).filter(Boolean), ...[...reach].filter((e) => !buyers.has(e))]).size;
  const days = [...firstBuy].filter(([e, t]) => firstTouch.has(e) && firstTouch.get(e)! <= t).map(([e, t]) => (+t - +firstTouch.get(e)!) / 864e5);
  return {
    count, gross, refundAmt, net: gross - refundAmt,
    funnel: { reached: reach.size, demo: [...reach].filter((e) => demoed.has(e)).length, bought: [...reach].filter((e) => buyers.has(e)).length, buyers: buyers.size },
    recovery: { cancelled: cancels.length, recovered: recovered.length, open: open.slice(0, 100) }, winBack,
    buyers: {
      count: buyers.size, repeat: [...buyCount.values()].filter((n) => n > 1).length, perBuyer: buyers.size ? Math.round((gross - refundAmt) / buyers.size) : 0,
      daysToBuy: median(days), testTakers: testTakers.size, testTakersBought: [...testTakers].filter((e) => buyers.has(e)).length,
    },
    topSpenders: [...spend.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([email, amt]) => ({ email, amt, n: buyCount.get(email) ?? 0 })),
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
    topScorers: [...best.values()].filter((x) => x.pct >= 70 && !buyers.has(x.email)).sort((a, b) => b.pct - a.pct || +b.at - +a.at).slice(0, 200),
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
