import { zonedToUtc } from "./pure.ts";

/** Quick periods for the date filter. More (90, 365) work in the URL; a page lists them by passing its own presets. */
export const PRESETS: [string, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "Weekly"], ["30", "Monthly"]];
export const LONG_PRESETS: [string, string][] = [...PRESETS, ["90", "3 months"], ["365", "12 months"]];

export type Span = { from: Date; to: Date; key: string; custom: boolean; label: string; fromDay: string; toDay: string };

const dayKey = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
const isDay = (s?: string) => !!s && /^\d{4}-\d\d-\d\d$/.test(s);

/**
 * The period picked in the URL, in your business's time zone: range=today|yesterday|7|30|90|365, or from and to as YYYY-MM-DD.
 * `from` is included, `to` is not (a custom "to" day is included whole). With nothing picked: the `def` preset (pages use "today"), or null for "all time"; range=all is always all time.
 */
export function spanOf(sp: Record<string, string | undefined>, tz: string, def: string | null = null, now = new Date()): Span | null {
  const midnight = (day: string) => zonedToUtc(`${day}T00:00`, tz)!;
  const today = midnight(dayKey(now, tz));
  const short = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short" }).format(d);
  const make = (from: Date, to: Date, key: string, custom: boolean, name?: string): Span => {
    const last = new Date(+to - 1), one = dayKey(from, tz) === dayKey(last, tz);
    return { from, to, key, custom, fromDay: dayKey(from, tz), toDay: dayKey(last, tz), label: name ?? (one ? short(from) : `${short(from)} – ${short(last)}`) };
  };
  if (isDay(sp.from) || isDay(sp.to)) {
    const from = isDay(sp.from) ? midnight(sp.from!) : new Date(+now - 30 * 864e5);
    const to = isDay(sp.to) ? new Date(+midnight(sp.to!) + 864e5) : now;
    if (to > from) return make(from, to, "custom", true);
  }
  const key = sp.range && /^(today|yesterday|7|30|90|365|all)$/.test(sp.range) ? sp.range : def;
  if (!key || key === "all") return null; // "all" = All time, picked on purpose
  if (key === "today") return make(today, now, key, false, "Today");
  if (key === "yesterday") return make(midnight(dayKey(new Date(+today - 36e5), tz)), today, key, false, "Yesterday");
  const n = Number(key); // calendar days back, today included
  return make(midnight(dayKey(new Date(+now - (n - 1) * 864e5), tz)), now, key, false, `Last ${n} days`);
}

/** Default period of a list page: Today when opened plainly; a link that already filters the list (status, search...) shows all of it. */
export const listDefault = (sp: Record<string, string | undefined>, ignore: string[] = []) => (Object.entries(sp).some(([k, v]) => v && !["page", "tab", "new", ...ignore].includes(k)) ? null : "today");

/**
 * Day keys (YYYY-MM-DD) of every calendar day the span touches, in the business's time zone, newest `cap` days at most.
 * Counted on calendar dates, not 24-hour steps from `from`: a span starting mid-day (for example "the last 7 days
 * from now") still ends with today.
 */
export function daysOf(from: Date, to: Date, tz: string, cap = 92): string[] {
  const first = dayKey(from, tz), last = dayKey(new Date(Math.max(+from, +to - 1)), tz), out: string[] = [];
  for (let d = Date.parse(`${first}T12:00:00Z`), guard = 0; guard < 4000; d += 864e5, guard++) {
    const k = new Date(d).toISOString().slice(0, 10);
    if (k > last) break;
    out.push(k);
  }
  return out.slice(-cap);
}

/**
 * The time steps a chart of this span uses. One calendar day is shown hour by hour (up to the current hour when it is
 * today), so "Today" is a live line and not a single dot; longer spans are shown day by day. `fmt` is the matching MySQL
 * DATE_FORMAT pattern, so a query groups rows into exactly these keys.
 */
export type Buckets = { hourly: boolean; keys: string[]; labels: string[]; fmt: string; per: "hour" | "day" };
export function bucketsOf(from: Date, to: Date, tz: string, cap = 92): Buckets {
  const days = daysOf(from, to, tz, cap);
  if (days.length === 1) {
    const end = new Date(Math.max(+from, +to - 1));
    const lastHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(end));
    const hours = Array.from({ length: lastHour + 1 }, (_, h) => String(h).padStart(2, "0"));
    return { hourly: true, per: "hour", fmt: "%Y-%m-%d %H", keys: hours.map((h) => `${days[0]} ${h}`), labels: hours.map((h) => { const n = Number(h); return `${n % 12 || 12} ${n < 12 ? "AM" : "PM"}`; }) };
  }
  return { hourly: false, per: "day", fmt: "%Y-%m-%d", keys: days, labels: days.map((d) => `${d.slice(8)}/${d.slice(5, 7)}`) };
}

/** URL parameters that carry a span to another page. */
/** All time travels as range=all, because a page opened with no period shows Today. */
export const spanParams = (s: Span | null): Record<string, string> => (!s ? { range: "all" } : s.custom ? { from: s.fromDay, to: s.toDay } : { range: s.key });

/** The span as a query string for links to other pages (empty for no span). */
export const spanQuery = (s: Span | null) => new URLSearchParams(spanParams(s)).toString();
