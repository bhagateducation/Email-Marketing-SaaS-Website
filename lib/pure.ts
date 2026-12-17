// Pure logic with no framework or database imports, so `npm test` can run it directly.
import { createHmac, timingSafeEqual, randomBytes, scryptSync, createHash } from "node:crypto";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 24) => randomBytes(bytes).toString("hex");

export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
}
export function verifyPassword(pw: string, stored: string | null) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const a = Buffer.from(hash, "hex"), b = scryptSync(pw, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const hmac = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");
/** Constant-time string comparison for secrets. */
export function safeEqual(a: string, b: string | null) {
  if (!a || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function verifyHmac(secret: string, body: string, signature: string | null) {
  if (!secret || !signature) return false;
  const a = Buffer.from(hmac(secret, body)), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// RFC 6238 TOTP (SHA-1, 30s, 6 digits) so platform MFA works with any authenticator app.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  return Array.from(randomBytes(20), (b) => B32[b % 32]).join("");
}
function b32decode(s: string) {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []);
}
export function totp(secret: string, at = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", b32decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}
export const verifyTotp = (secret: string, code: string, at = Date.now()) =>
  [-1, 0, 1].some((w) => totp(secret, at + w * 30000) === code.trim());

export { parseCsv, csvCell, toCsv } from "./csv.ts";

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 190;
export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// {{first_name|there}} -> value, or the fallback after the pipe, or empty.
export function personalize(tpl: string, vars: Record<string, string | null | undefined>, html = true) {
  return tpl.replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (_, key: string, fb?: string) => {
    const v = (vars[key.toLowerCase()] ?? "").toString().trim() || (fb ?? "").trim();
    return html ? escapeHtml(v) : v;
  });
}

/** full: paid, trial or override. free: no live subscription, so the free plan's small limits apply and premium pages are locked. */
export type Access = "full" | "free" | "blocked";
/** Pages only paid plans open. Free workspaces see them in the menu with a lock and an upgrade card. */
export const PREMIUM_PAGES: Record<string, string> = { "/meta-ads": "Meta Ads reports", "/google-ads": "Google Ads reports", "/ads": "Ads setup & ROI", "/automations": "Automations",
  "/email-automation": "Automatic emails", "/appx-marketing": "App marketing", "/growth": "Growth plan", "/offers": "Offers & scholarships" };
export type WsBilling = {
  status: string; trial_ends_at: Date | null; current_period_end: Date | null; cancel_at_period_end: number | boolean;
  grace_ends_at: Date | null; override_until: Date | null; billing_interval?: string;
};
// Single source of truth for what a workspace may do, from verified billing state only.
/** Automatic emails are opt-in: both the master switch and that trigger type's switch must be on. */
export type AutoMail = { on: boolean; types: Record<string, boolean> };
export function readAutoMail(raw: unknown): AutoMail {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return { on: v?.on === true, types: v?.types && typeof v.types === "object" ? v.types : {} };
  } catch {
    return { on: false, types: {} };
  }
}
/** Delivery priority and daily report settings. `reserve`: sends kept back from campaigns for automatic emails. */
/** The account-wide sending switch: "pause" holds every email until it is switched on, "stop" cancels them. until = switches back on by itself (null: only by hand). camps = campaigns it paused. */
export type Halt = { mode: "pause" | "stop"; until: string | null; at: string; camps: number[] };
export type MailPrefs = { reserve: number; daily: { on: boolean; time: string; to: string }; last?: string; halt?: Halt };
const readHalt = (h: unknown): Halt | undefined => {
  const v = h as Partial<Halt> | null;
  if (!v || (v.mode !== "pause" && v.mode !== "stop")) return undefined;
  return { mode: v.mode, until: typeof v.until === "string" ? v.until : null, at: typeof v.at === "string" ? v.at : new Date(0).toISOString(), camps: Array.isArray(v.camps) ? v.camps.map(Number).filter((x) => x > 0) : [] };
};
/** The switch while it is in force; a timed one that ran out no longer holds anything back. */
export const activeHalt = (h: Halt | undefined, now = Date.now()) => (h && (!h.until || Date.parse(h.until) > now) ? h : null);
export function readMailPrefs(raw: unknown): MailPrefs {
  let v: Record<string, unknown> = {};
  try { v = (typeof raw === "string" ? JSON.parse(raw) : raw) ?? {}; } catch { /* default */ }
  const d = (v.daily ?? {}) as Record<string, unknown>;
  const time = typeof d.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time) ? d.time : "20:00";
  return { reserve: Math.max(0, Math.round(Number(v.reserve) || 0)), daily: { on: d.on === true, time, to: typeof d.to === "string" ? d.to : "" }, last: typeof v.last === "string" ? v.last : undefined, ...(readHalt(v.halt) ? { halt: readHalt(v.halt) } : {}) };
}
export const autoMailAllowed = (raw: unknown, trigger: string) => { const a = readAutoMail(raw); return a.on && a.types[trigger] === true; };

export function accessFor(w: WsBilling, now = new Date()): Access {
  if (w.status === "suspended") return "blocked";
  // Lifetime = 3 years from activation (override_until holds the end date); after that the plan is free again.
  if (w.billing_interval === "lifetime") return w.override_until && new Date(w.override_until) > now ? "full" : "free";
  if (w.override_until && w.override_until > now) return "full";
  // A scheduled cancellation keeps paid access until the period ends, even if the provider's final event never arrives.
  if (w.status === "active") return w.cancel_at_period_end && w.current_period_end && w.current_period_end < now ? "free" : "full";
  if (w.status === "trialing") return w.trial_ends_at && w.trial_ends_at > now ? "full" : "free";
  if (w.status === "cancelled") return w.current_period_end && w.current_period_end > now ? "full" : "free";
  if (w.status === "past_due") return w.grace_ends_at && w.grace_ends_at > now ? "full" : "free";
  return "free";
}

/** "Day N after `start`, at HH:MM" on the wall clock of a timezone, as a UTC Date. Day 0 is the same calendar day, day 1 the next one. */
export function dayAtInZone(start: Date, days: number, hhmm: string, timeZone: string) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(start);
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return zonedToUtc(`${d.toISOString().slice(0, 10)}T${hhmm}`, timeZone)!;
}

// Next time the wall clock reads HH:MM in an IANA timezone, as a UTC Date.
export function nextTimeInZone(hhmm: string, timeZone: string, from = new Date()) {
  const [h, m] = hhmm.split(":").map(Number);
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
  const [ch, cm] = fmt.format(from).split(":").map(Number);
  let diff = (h * 60 + m) - ((ch % 24) * 60 + cm);
  if (diff <= 0) diff += 1440;
  const d = new Date(from.getTime() + diff * 60000);
  d.setSeconds(0, 0);
  return d;
}

export function discounted(amount: number, c: { percent_off?: number; amount_off?: number } | null) {
  if (!c) return amount;
  return Math.max(0, Math.round(amount * (1 - (c.percent_off || 0) / 100)) - (c.amount_off || 0));
}

// "2026-12-01T09:30" typed as wall-clock time in an IANA zone -> UTC Date (the server itself runs in UTC).
export function zonedToUtc(local: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(local)) return null;
  const guess = new Date(local.slice(0, 16) + ":00Z");
  const shown = new Date(guess.toLocaleString("en-US", { timeZone }) + " UTC");
  return new Date(+guess - (+shown - +guess));
}
// UTC Date -> value for <input type="datetime-local"> in the given zone.
export function toLocalInput(d: Date | string | null | undefined, timeZone: string) {
  if (!d) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}
/** "+05:30" style offset of a zone right now, for MySQL CONVERT_TZ without timezone tables. */
export function zoneOffset(tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const m = String(p.timeZoneName ?? "").match(/([+-])(\d\d):?(\d\d)?/);
  return m ? `${m[1]}${m[2]}:${m[3] ?? "00"}` : "+00:00";
}
/** SQL offset expression for historical UTC rows; avoids relying on MySQL timezone tables. */
export function zoneOffsetSql(tz: string, column: string, from: Date, to: Date) {
  if (!/^[a-z_][a-z_0-9.]*$/i.test(column)) throw new Error("Invalid date column");
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" });
  const offset = (at: number) => {
    const name = fmt.formatToParts(new Date(at)).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = name.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    return m ? `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}` : "+00:00";
  };
  const day = 86400000, start = Math.floor(+from / day) * day - day, end = Math.ceil(+to / day) * day + day;
  let previous = offset(start);
  const changes: { at: number; value: string }[] = [];
  for (let at = start + day; at <= end; at += day) {
    const next = offset(at);
    if (next === previous) continue;
    let low = at - day, high = at;
    while (high - low > 60000) {
      const mid = Math.floor((low + high) / 120000) * 60000;
      if (offset(mid) === previous) low = mid; else high = mid;
    }
    changes.push({ at: high, value: next });
    previous = next;
  }
  if (!changes.length) return `'${previous}'`;
  const initial = offset(start);
  return `(CASE ${changes.map((c) => `WHEN ${column} >= '${new Date(c.at).toISOString().slice(0, 19).replace("T", " ")}' THEN '${c.value}'`).reverse().join(" ")} ELSE '${initial}' END)`;
}
// Tables often format two timestamps per student. Cache the formatter, never the student's dates.
const dateFormats = new Map<string, Intl.DateTimeFormat>();
export function fmtDate(d: Date | string | null | undefined, timeZone = "Asia/Kolkata", time = false) {
  if (!d) return "—";
  const key = `${timeZone}|${time}`;
  let fmt = dateFormats.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-IN", { timeZone, dateStyle: "medium", ...(time ? { timeStyle: "short", hour12: true } : {}) });
    if (dateFormats.size < 64) dateFormats.set(key, fmt);
  }
  return fmt.format(d instanceof Date ? d : new Date(d)).replace(/\b(am|pm)\b/, (x) => x.toUpperCase());
}
/** Hour of the day (0-23) as "9 AM" / "12 PM" / "11 PM". */
export const hour12 = (h: number) => `${((h % 24) + 24) % 24 % 12 || 12} ${((h % 24) + 24) % 24 < 12 ? "AM" : "PM"}`;

/** Signed login state "ws.user.expiry.sig" for third-party logins (Facebook). Valid for 15 minutes. */
export function signState(secret: string, wsId: number, userId: number, now = Date.now()) {
  const body = `${wsId}.${userId}.${now + 15 * 60_000}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
export function readState(secret: string, state: string, now = Date.now()) {
  const [ws, user, exp, sig] = state.split(".");
  if (!sig) return null;
  const want = createHmac("sha256", secret).update(`${ws}.${user}.${exp}`).digest("base64url");
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig)) || Number(exp) < now) return null;
  return { wsId: Number(ws), userId: Number(user) };
}

/** Credits each app sale of a course to the ad campaigns promoting that course on the sale day (else the day before),
 *  split by each campaign's spend that day. Days are "YYYY-MM-DD"; course names match without case.
 *  Campaigns with no course promote the whole app: they get the sales no course campaign claimed.
 *  shortcut: counts every sale of the course while ads ran, organic ones too; exact per-student tracking needs utm_campaign links. */
export function attributeSales(runs: { key: string; course: string; day: string; spend: number }[], sales: { course: string; day: string; n: number; amount: number }[], windowDays = 1) {
  const out: Record<string, { sales: number; revenue: number }> = {};
  const back = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) - k * 86_400_000).toISOString().slice(0, 10);
  for (const s of sales) {
    const c = s.course.toLowerCase();
    let pool: typeof runs = [];
    for (let k = 0; k <= windowDays && !pool.length; k++) { const d = back(s.day, k); pool = runs.filter((r) => r.course && r.course.toLowerCase() === c && r.day === d && r.spend > 0); }
    for (let k = 0; k <= windowDays && !pool.length; k++) { const d = back(s.day, k); pool = runs.filter((r) => !r.course && r.day === d && r.spend > 0); }
    const total = pool.reduce((a, r) => a + r.spend, 0);
    for (const r of pool) {
      const o = (out[r.key] ??= { sales: 0, revenue: 0 });
      o.sales += (s.n * r.spend) / total; o.revenue += (s.amount * r.spend) / total;
    }
  }
  return out;
}

/** Totals from one Meta insights row. Ratios are worked out from the totals, so they stay right after adding or scaling rows. */
export type MetaNumbers = { spend: number; impressions: number; reach: number; clicks: number; linkClicks: number; leads: number; purchases: number; value: number; installs: number; landing: number;
  signups: number; calls: number; messages: number; videoViews: number; thruplays: number; engagement: number;
  frequency: number; ctr: number; cpc: number; cpm: number; cpl: number; cpp: number };
const META_ACTS = {
  leads: ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "complete_registration", "offsite_conversion.fb_pixel_complete_registration"],
  purchases: ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "app_custom_event.fb_mobile_purchase", "onsite_web_purchase", "onsite_conversion.purchase"],
  installs: ["mobile_app_install", "omni_app_install", "app_install"],
  landing: ["landing_page_view", "omni_landing_page_view"],
  signups: ["complete_registration", "omni_complete_registration", "offsite_conversion.fb_pixel_complete_registration", "app_custom_event.fb_mobile_complete_registration"],
  calls: ["click_to_call_native_call_placed", "click_to_call_call_confirm", "onsite_conversion.call_confirm_grouped", "click_to_call_native_20s_call_connect"],
  messages: ["onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection", "onsite_conversion.messaging_first_reply"],
  videoViews: ["video_view"],
  engagement: ["post_engagement", "page_engagement"],
};
// Meta repeats one result under several action types, so take the largest, never the sum.
const pickAct = (list: unknown, types: string[]) => (Array.isArray(list) ? list : []).filter((x) => types.includes(String(x?.action_type))).reduce((a: number, x) => Math.max(a, Number(x?.value) || 0), 0);
function ratios(n: Omit<MetaNumbers, "frequency" | "ctr" | "cpc" | "cpm" | "cpl" | "cpp">): MetaNumbers {
  const d = (a: number, b: number, k = 1) => (b > 0 ? (a / b) * k : 0);
  return { ...n, frequency: d(n.impressions, n.reach), ctr: d(n.clicks, n.impressions, 100), cpc: d(n.spend, n.clicks), cpm: d(n.spend, n.impressions, 1000), cpl: d(n.spend, n.leads), cpp: d(n.spend, n.purchases) };
}
export function metaNumbers(r: Record<string, unknown>): MetaNumbers {
  const num = (k: string) => Number(r[k]) || 0;
  return ratios({ spend: num("spend"), impressions: num("impressions"), reach: num("reach"), clicks: num("clicks"), linkClicks: num("inline_link_clicks"),
    leads: pickAct(r.actions, META_ACTS.leads), purchases: pickAct(r.actions, META_ACTS.purchases), value: pickAct(r.action_values, META_ACTS.purchases),
    installs: pickAct(r.actions, META_ACTS.installs), landing: pickAct(r.actions, META_ACTS.landing),
    signups: pickAct(r.actions, META_ACTS.signups), calls: pickAct(r.actions, META_ACTS.calls), messages: pickAct(r.actions, META_ACTS.messages),
    videoViews: pickAct(r.actions, META_ACTS.videoViews), thruplays: pickAct(r.video_thruplay_watched_actions, ["video_view"]), engagement: pickAct(r.actions, META_ACTS.engagement) });
}
/** Results an ad produced, whatever its goal: purchases, installs, leads (incl. signups), calls and messages. */
export const metaResults = (n: MetaNumbers) => n.purchases + n.installs + n.leads + n.calls + n.messages;
export type AdPeriod = "today" | "yesterday" | "last_7d" | "last_14d" | "last_30d" | "this_month" | "last_month" | `c:${string}:${string}`;
export const AD_PERIODS: [AdPeriod, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["last_7d", "Weekly"], ["last_14d", "14 days"], ["last_30d", "Monthly"], ["this_month", "This month"], ["last_month", "Last month"]];
/** Dates (YYYY-MM-DD) a report period covers and the period just before it, of equal length, for "vs before".
 *  `today` is today's date in your business's zone. N-day periods end yesterday, like Ads Manager. */
export function periodRange(p: AdPeriod, today: string) {
  const t = Date.parse(`${today}T00:00:00Z`), D = 86_400_000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const monthStart = (ms: number, back = 0) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1); };
  let a: number, b: number, pa: number, pb: number;
  if (p.startsWith("c:")) { // custom dates: c:YYYY-MM-DD:YYYY-MM-DD, compared with the period just before, of equal length
    const [, f, u] = p.split(":");
    a = Date.parse(`${f}T00:00:00Z`); b = Date.parse(`${u}T00:00:00Z`); const len = b - a + D; pa = a - len; pb = a - D;
  } else if (p === "today" || p === "yesterday") { a = b = p === "today" ? t : t - D; pa = pb = a - D; }
  else if (p === "this_month") { a = monthStart(t); b = t; pa = monthStart(t, 1); pb = Math.min(pa + (b - a), a - D); }
  else if (p === "last_month") { a = monthStart(t, 1); b = monthStart(t) - D; pa = monthStart(t, 2); pb = a - D; }
  else { const n = p === "last_7d" ? 7 : p === "last_14d" ? 14 : 30; a = t - n * D; b = t - D; pa = a - n * D; pb = a - D; }
  return { since: iso(a), until: iso(b), prevSince: iso(pa), prevUntil: iso(pb), days: Math.round((b - a) / D) + 1 };
}
/** The period picked in the URL: a preset (p=last_7d) or custom dates (from and to as YYYY-MM-DD, up to 92 days). */
export function adPeriodOf(sp: Record<string, string | undefined>, def: AdPeriod): AdPeriod {
  const ok = (d?: string) => !!d && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d));
  if (ok(sp.from) && ok(sp.to) && sp.from! <= sp.to! && Date.parse(sp.to!) - Date.parse(sp.from!) <= 91 * 86_400_000) return `c:${sp.from}:${sp.to}`;
  return AD_PERIODS.find(([k]) => k === sp.p)?.[0] ?? def;
}
export const vsLabel = (p: AdPeriod) => p === "today" ? "vs yesterday" : p === "yesterday" ? "vs day before" : p === "this_month" ? "vs same days last month" : p === "last_month" ? "vs month before" : "vs previous period";
/** Today's date (YYYY-MM-DD) in a time zone. */
export const todayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

export type PurchaseOrigin = "tracked" | "likely" | "general";
const AD_SOURCES = /^(facebook|fb|instagram|ig|meta|meta_lead|google|gads|adwords|youtube)/i;
/** Where one purchase came from. tracked: the student arrived through a tagged ad link or a Meta lead form.
 *  likely: a new app signup on a day ads were running, who bought within 30 days. general: everyone else
 *  (older students, renewals, imports, signups on days without ads). Days are "YYYY-MM-DD" in your business's zone. */
export function purchaseOrigin(p: { source: string; utmSource?: string; signupDay: string; buyDay: string }, adDays: Set<string>): PurchaseOrigin {
  if (AD_SOURCES.test(p.utmSource ?? "") || AD_SOURCES.test(p.source)) return "tracked";
  if (p.source !== "appx_signup") return "general";
  const gap = (Date.parse(`${p.buyDay}T00:00:00Z`) - Date.parse(`${p.signupDay}T00:00:00Z`)) / 86_400_000;
  return adDays.has(p.signupDay) && gap >= 0 && gap <= 30 ? "likely" : "general";
}

/** CSS from an email design with the parts that can run code or pull in other files removed. Images over http(s) stay. */
export function cleanCss(css: string) {
  return css
    .replace(/<\/?[a-z][^>]*>/gi, "") // no tags inside a style block
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/(?:java|vb)script\s*:/gi, "")
    .replace(/behavior\s*:|-moz-binding\s*:/gi, "x:")
    .replace(/url\(\s*(['"]?)(?!https?:|data:image\/)[^)]*\)/gi, "none");
}


/** First path parts the site itself uses: a workspace can never take one as its address. */
export const RESERVED_SLUGS = new Set(["cmsone", "w", "a", "p", "t", "u", "admin", "api", "app", "sandbox", "verify", "account", "check-email", "checkout", "data-deletion", "demo", "faq",
  "features", "about", "contact", "forgot", "invite", "login", "logout", "no-workspace", "pricing", "privacy", "reset", "signup", "suspended", "terms", "blog", "help", "support", "static", "public", "manifest.webmanifest"]);

import { KINDS, type CourseKind } from "./kinds.ts";
export { KINDS };
export type { CourseKind };
const TEST_RX = "test|mock|quiz|practice|series", DIGITAL_RX = "pdf|notes|ebook|e-book|book|material|digital|pyq|papers|download|handwritten";
/** The app sends no product type, so it comes from the course's own setting, else from its name (test series, digital notes), else it is a course. */
export function courseKind(name: string, set?: string | null): CourseKind {
  if (set === "course" || set === "test" || set === "digital" || set === "other") return set;
  if (new RegExp(TEST_RX, "i").test(name)) return "test";
  if (new RegExp(DIGITAL_RX, "i").test(name)) return "digital";
  return "course";
}
/** The same rule in SQL for a courses row aliased `a`. */
export const kindSql = (a: string) => `COALESCE(NULLIF(${a}.kind, ''), IF(${a}.name REGEXP '${TEST_RX}', 'test', IF(${a}.name REGEXP '${DIGITAL_RX}', 'digital', 'course')))`;
/** "Only this product type" as a WHERE fragment on a leads row (kind is checked against the list, so it is safe to inline). */
export const leadKindSql = (kind: string, leadAlias = "l") => (KINDS.some(([k]) => k === kind) ? `${leadAlias}.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = ${leadAlias}.workspace_id AND ${kindSql("kc")} = '${kind}')` : "");

/** Hours a live timer in an email runs: 2 by default, between 5 minutes and 7 days. */
export const timerHours = (v: unknown) => { const h = Number(v); return h > 0 ? Math.min(168, Math.max(1 / 12, h)) : 2; };

/** Checks a mail connection (server reachable, login accepted). Returns null when it works, otherwise why not. Never waits longer than `ms`. */
export async function checkMailbox(verify: () => Promise<unknown>, ms = 20_000): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((r) => { timer = setTimeout(() => r(`no answer from the mail server in ${Math.round(ms / 1000)} seconds`), ms); });
  try { return await Promise.race([verify().then(() => null), late]); }
  catch (e) { return String((e as Error)?.message || e).slice(0, 300); }
  finally { clearTimeout(timer); }
}

/** Picks the visitor IP from request headers by IP_FROM mode (see clientIp in auth.ts). */
export function ipFrom(h: { get(k: string): string | null }, mode = "real") {
  const xff = (h.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const pick = mode === "last" ? xff[xff.length - 1] : mode === "real" ? h.get("x-real-ip")?.trim() : mode === "cf" ? h.get("cf-connecting-ip")?.trim() : xff[0];
  return pick || xff[0] || h.get("x-real-ip") || "unknown";
}

/**
 * Where a queued email's text comes from right before it is sent. Emails made from a campaign or an automation step are always rebuilt
 * from that source; if the source is gone, the email is skipped with the reason instead of sending old text. Emails without a source
 * (tests, single and system emails) keep their own text.
 */
export type EmailSource =
  | { kind: "none" }
  | { kind: "campaign"; row: { subject: string; html: string | null } | null }
  | { kind: "step"; run: boolean; step: { type: string; subject?: string; html?: string } | null | undefined };
export function sourceText(s: EmailSource): { keep: true } | { skip: string } | { subject: string; html: string } {
  if (s.kind === "none") return { keep: true };
  if (s.kind === "campaign") return s.row ? { subject: s.row.subject, html: s.row.html ?? "" } : { skip: "Campaign deleted" };
  if (!s.run) return { skip: "Automation run removed" };
  return s.step?.type === "email" && s.step.subject != null && s.step.html != null ? { subject: s.step.subject, html: s.step.html } : { skip: "This email was removed from the automation" };
}

/** Can this workspace send? With its own mailbox, or on the platform mailbox when allowed AND that mailbox is really set up
 *  (or pretend-sending is switched on for local development; never in production). */
export const canSendWith = (own: boolean, platformAllowed: boolean, env: Record<string, string | undefined>) =>
  own || (platformAllowed && (!!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) || (env.MAIL_SIMULATE === "1" && env.NODE_ENV !== "production")));
