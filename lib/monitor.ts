// Pure model of the Live Monitor (raw Appx webhook feed): tabs, per-tab cells and masking. No DB or framework imports, so
// node --test loads it and the client feed uses the same code. Both Appx key styles are read (R1): AdmitFlow camelCase
// (phone, itemName, paymentAmount, userPhone ...) and the lowercase "Multiple" style (number, item, amount, mode, coupon, time ...).
import { APPX_EVENTS, amountOf, isDemoVideo, parseBody, pick } from "./appx-map.ts";

export type MonitorTab = "signup" | "purchase" | "video-watched" | "demo-lead" | "other";
export const MONITOR_TABS: { key: MonitorTab; label: string; head: string[] }[] = [
  { key: "signup", label: "Signups", head: ["Name", "Number", "Email", "District", "State", "Signup time"] },
  { key: "purchase", label: "Purchases", head: ["Name", "Mobile", "Item", "Amount", "Mode", "Coupon", "Purchase time"] },
  { key: "video-watched", label: "Video Watches", head: ["Name", "Number", "Course", "Video", "Demo?", "Watch time"] },
  { key: "demo-lead", label: "Demo Leads", head: ["Name", "Number", "Item", "Email"] },
  { key: "other", label: "Other Events", head: ["Event", "Name", "Number", "Detail", "Amount"] },
];
/** The events that have their own tab; every other event is in "Other Events". */
export const OWN_TAB_EVENTS = ["signup", "purchase", "video-watched", "demo-lead"] as const;
export const isTab = (v: unknown): v is MonitorTab => MONITOR_TABS.some((t) => t.key === v);
export const tabOf = (event: string): MonitorTab => ((OWN_TAB_EVENTS as readonly string[]).includes(event) ? (event as MonitorTab) : "other");

/** One stored webhook as the feed sends it: `fields` is the flattened payload (masked when the viewer may not export). */
export type MonitorRow = { id: number; event: string; status: string; note: string; created_at: string; fields: Record<string, string> };

export function countsByTab(rows: { event: string; n: number }[]): Record<MonitorTab, number> {
  const out: Record<MonitorTab, number> = { signup: 0, purchase: 0, "video-watched": 0, "demo-lead": 0, other: 0 };
  for (const r of rows) out[tabOf(r.event)] += Number(r.n) || 0;
  return out;
}

const digits = (v: string) => v.replace(/[^\p{Nd}]/gu, ""); // any script: 0-9, ٠-٩, ०-९ ...
/** Shows only the last two digits, always as ten characters, so neither the number nor its length is given away. */
export const maskPhone = (v: string) => {
  const d = digits(v);
  if (!d) return "";
  return d.length <= 4 ? "X".repeat(d.length) : `XXXXXXXX${d.slice(-2)}`;
};
// A real single email address (strict): only that keeps its domain when masked.
const EMAIL_PART = "[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}";
const EMAIL = new RegExp(`^${EMAIL_PART}$`);
export const maskEmail = (v: string) => (EMAIL.test(v.trim()) ? `${v.trim()[0]}***@${v.trim().split("@")[1]}` : "XXXX");

const squash = (k: string) => (k.split(".").pop() ?? k).toLowerCase().replace(/[^a-z0-9]/g, "");
const PHONE_KEY = /phone|mobile|contact|whatsapp|number/;
const TIME_KEY = /time|date|at$|stamp/;
const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
/** Values that are clearly a date or time: the only values never checked for phone numbers. */
const isTimestamp = (key: string, v: string) =>
  /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/.test(v) ||
  /^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}([ ,T]+\d{1,2}:\d{2}(:\d{2})?\s*([ap]m)?)?$/i.test(v) ||
  new RegExp(`^\\d{1,2}\\s+(${MONTHS})[a-z]*\\s+\\d{4}(,?\\s+\\d{1,2}:\\d{2}(:\\d{2})?\\s*([ap]m)?)?$`, "i").test(v) ||
  (TIME_KEY.test(key) && /^1\d{9}(\d{3})?$/.test(v)); // epoch seconds or ms under a time key
const EMAIL_TOKEN = new RegExp(EMAIL_PART, "g");
// A run of digits (any script) with the usual phone separators: space ( ) . - / _
const DIGIT_RUN = /\+?\p{Nd}[\p{Nd}\s().\-/_]*\p{Nd}/gu;
// Calendar dates inside a run (yyyy-mm-dd, dd/mm/yyyy ...) stay as they are; a "date" that is not a real one is not kept.
const DATE_IN_RUN = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}/g;
const realDate = (d: string) => {
  const p = d.split(/[-/.]/).map(Number), [y, m, day] = p[0] > 31 ? p : [p[2], p[1], p[0]];
  return y >= 1900 && y <= 2099 && m >= 1 && m <= 12 && day >= 1 && day <= 31;
};
/** One piece of a run without dates: 8-15 digits is a phone; longer is cut on spaces, and if that leaves short parts every digit goes. */
const maskSegment = (seg: string) => {
  const n = digits(seg).length;
  if (n < 8) return seg;
  const lead = seg.match(/^\s*/)![0], trail = seg.match(/\s*$/)![0], core = seg.trim();
  if (n <= 15) return lead + maskPhone(core) + trail;
  const parts = core.split(/\s+/);
  return lead + (parts.every((x) => digits(x).length >= 8 && digits(x).length <= 15) ? parts.map(maskPhone).join(" ") : core.replace(/\p{Nd}/gu, "X")) + trail;
};

/** Masks every email and every run of 8+ digits inside a text (lists, free text, JSON). Runs over 15 digits are split on spaces. */
function maskText(v: string) {
  const masked = v.replace(EMAIL_TOKEN, (m) => maskEmail(m));
  return masked.replace(DIGIT_RUN, (run) => {
    if (digits(run).length < 8) return run;
    let out = "", at = 0;
    for (const m of run.matchAll(DATE_IN_RUN)) {
      if (!realDate(m[0])) continue;
      out += maskSegment(run.slice(at, m.index)) + m[0];
      at = m.index! + m[0].length;
    }
    return out + maskSegment(run.slice(at));
  });
}

/**
 * Hides phone numbers and email addresses for a viewer without leads.export. Every value is checked, whatever its key (only
 * clear dates and times are skipped): each email and each run of 8+ digits inside it is masked, so lists, free text and
 * id-like keys never show a number (over-masking long ids is accepted: privacy first). A phone-like key (phone, mobile,
 * contact, whatsapp, number) is also masked when it holds 4+ digits.
 */
export function maskFields(f: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(f)) {
    const v = String(raw ?? ""), key = squash(k), t = v.trim();
    if (!t || isTimestamp(key, t)) out[k] = v;
    else if (PHONE_KEY.test(key) && !TIME_KEY.test(key) && digits(v).length >= 4 && /^[+\d\s().-]+$/.test(t)) out[k] = maskPhone(v);
    else out[k] = maskText(v);
  }
  return out;
}

/**
 * The stored body as flat fields for the feed: nested objects by plain key and by path (data.customer.email), lists of plain
 * values joined with ", ", lists with objects as compact JSON (never "[object Object]"). Form bodies are read as key=value.
 */
export function flattenPayload(raw: string): Record<string, string> {
  const t = raw.trim();
  if (!t) return {};
  if (t.startsWith("{")) {
    try {
      const out: Record<string, string> = {};
      const walk = (o: Record<string, unknown>, path: string) => {
        for (const [k, v] of Object.entries(o)) {
          if (v && typeof v === "object" && !Array.isArray(v)) { walk(v as Record<string, unknown>, `${path}${k}.`); continue; }
          const s = Array.isArray(v) ? (v.some((x) => x && typeof x === "object") ? JSON.stringify(v) : v.map((x) => (x == null ? "" : String(x))).join(", ")) : v == null ? "" : String(v);
          if (!(k in out) || !path) out[k] = s;
          if (path) out[`${path}${k}`] = s;
        }
      };
      walk(JSON.parse(t), "");
      return out;
    } catch { /* not JSON after all */ }
  }
  return parseBody(t);
}

/** A demo video, by the same rule as intent scoring (S1's isDemoVideo): the isDemo / demo / isFree flag, else "demo" or "free" in the title. */
export function isDemoRow(b: Record<string, string>) {
  const flag = pick(b, "isDemo", "demo", "isFree").toLowerCase();
  if (["true", "1", "yes"].includes(flag)) return true;
  return isDemoVideo(pick(b, "videoTitle", "videoName", "lectureName", "title"), ["demo", "free"]);
}

const NAME = ["name", "userName", "studentName", "fullName"];
const PHONE = ["phone", "number", "userPhone", "mobile", "phoneNumber"];
const EMAILS = ["email", "userEmail", "emailId"];
const ITEM = ["itemName", "item", "courseName", "title"];
const money = (raw: string) => (raw === "" ? "" : `₹${amountOf(raw).toLocaleString("en-IN")}`);

/** The cells of one row for its tab, after the #ID column and before "Received at" (both drawn by the page). */
export function cellsFor(tab: MonitorTab, r: MonitorRow): string[] {
  const b = r.fields, p = (...k: string[]) => pick(b, ...k);
  // Appx's refund webhook puts the phone in userName (R3): show it as the number, not as a name.
  const rawName = p(...NAME), nameIsPhone = /^[+\dX\s()-]+$/.test(rawName) && rawName.replace(/[^\dX]/g, "").length >= 8;
  const name = nameIsPhone ? "" : rawName, phone = p(...PHONE) || (nameIsPhone ? rawName : "");
  switch (tab) {
    case "signup":
      return [name, phone, p(...EMAILS), p("district", "city"), p("state"), p("datetime", "time", "signupTime", "createdAt")];
    case "purchase":
      return [name, phone, p(...ITEM), money(p("paymentAmount", "amount", "price")), p("paymentMode", "mode"), p("couponCode", "coupon"), p("purchaseDate", "time", "datetime")];
    case "video-watched": {
      const video = p("videoTitle", "videoName", "lectureName", "title");
      const demo = isDemoRow(b);
      return [name, phone, p("courseName", "itemName", "item").replace(/[\s*]+$/, ""), video, demo ? "Yes" : "No", p("watchedAt", "time", "datetime")];
    }
    case "demo-lead":
      return [name, phone, p(...ITEM), p(...EMAILS)];
    default: {
      const label = (APPX_EVENTS as Record<string, { label: string }>)[r.event]?.label ?? r.event;
      const test = p("testTitle", "testName", "testSeriesName");
      const marks = p("marksObtained"), total = p("totalMarks");
      const what = test || p(...ITEM);
      const detail = [what, test && marks ? `${marks}${total ? `/${total}` : ""}` : "", !test ? p("status") : "", p("message")].filter(Boolean).join(" · ");
      return [label, name, phone, detail || r.note, money(p("paymentAmount", "amount"))];
    }
  }
}
