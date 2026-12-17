// Pure model of the Live Monitor (raw Appx webhook feed): tabs, per-tab cells and masking. No DB or framework imports, so
// node --test loads it and the client feed uses the same code. Both Appx key styles are read (R1): AdmitFlow camelCase
// (phone, itemName, paymentAmount, userPhone ...) and the lowercase "Multiple" style (number, item, amount, mode, coupon, time ...).
import { APPX_EVENTS, amountOf, pick } from "./appx-map.ts";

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

const truthy = (v: string) => /^(1|true|yes|y)$/i.test(v.trim());
const digits = (v: string) => v.replace(/\D/g, "");
/** Shows only the last two digits, always as ten characters, so neither the number nor its length is given away. */
export const maskPhone = (v: string) => {
  const d = digits(v);
  if (!d) return "";
  return d.length <= 4 ? "X".repeat(d.length) : `XXXXXXXX${d.slice(-2)}`;
};
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const maskEmail = (v: string) => (EMAIL.test(v.trim()) ? `${v.trim()[0]}***@${v.trim().split("@")[1]}` : "XXXX");

const squash = (k: string) => (k.split(".").pop() ?? k).toLowerCase().replace(/[^a-z0-9]/g, "");
const PHONE_KEY = /phone|mobile|contact|whatsapp|number/;
const EMAIL_KEY = /e?mail/;
const NOT_CONTACT = /(time|date|at|id|amount|price|marks|count|total)$/; // timestamps, ids and figures that merely look like numbers
const looksLikePhone = (v: string) => /^[+\d\s().-]+$/.test(v.trim()) && digits(v).length >= 8 && digits(v).length <= 15;
const isEmailValue = (v: string) => EMAIL.test(v.trim());

/**
 * Hides phone numbers and email addresses for a viewer without leads.export, by key and by value: any key that names a
 * phone (phone, mobile, contact, whatsapp, number) or an email, nested copies (data.x.email), any value that looks like a
 * phone or an email under any key (Razorpay's `contact`, custom webhooks, Appx's refund userName (R3)).
 */
export function maskFields(f: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(f)) {
    const v = String(raw ?? ""), key = squash(k);
    if (!v) out[k] = v;
    else if (isEmailValue(v)) out[k] = maskEmail(v);
    else if (EMAIL_KEY.test(key) && v.includes("@")) out[k] = maskEmail(v);
    else if (PHONE_KEY.test(key) && digits(v).length >= 4 && !NOT_CONTACT.test(key)) out[k] = maskPhone(v);
    else if (looksLikePhone(v) && !NOT_CONTACT.test(key)) out[k] = maskPhone(v);
    else if (/[^@\s]+@[^@\s]+\.[a-z]{2,}/i.test(v)) out[k] = "XXXX"; // an email inside a longer text
    else out[k] = v;
  }
  return out;
}

/** A demo video: the stored isDemo / demo / isFree flag when the payload has one, else "demo" or "free" in the video title. */
export function isDemoRow(b: Record<string, string>) {
  const flag = pick(b, "isDemo", "demo", "isFree");
  return flag ? truthy(flag) : /\b(demo|free)\b/i.test(pick(b, "videoTitle", "videoName", "lectureName", "title"));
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
