// Pure health rules for the Health page (REPORT 3.24, R9). No DB or framework imports, so node --test loads it directly.
//   - an event never received is "waiting", never "down" (a new institute has nothing wrong yet)
//   - silent longer than its limit (3 h; tests 6 h; cancelled payments 24 h), counting only time inside 8:00-22:00 local,
//     while it is 8:00-22:00 now: "down" for an event averaging 5+ a day, "warn" for a quieter one
//   - 24 h volume under 40% of the 7-day daily average: "warn"
//   - fail rates over 3% warn, over 10% down; the job worker silent 5+ minutes is down

export type Health = "ok" | "warn" | "down" | "waiting";

export const ACTIVE_FROM = 8, ACTIVE_TO = 22; // local hours in which silence counts
const LIMITS: Record<string, number> = { "test-submitted": 6, "test-uploaded": 6, "payment-cancelled": 24 };
export const silentLimitHours = (event: string) => LIMITS[event] ?? 3;

/** A silent event is "down" only when it usually comes at least this often (per day, 7-day average); quieter events at most warn. */
export const DOWN_MIN_AVG = 5;

/**
 * Hours of [lastAt, now] that fall inside the active windows (ACTIVE_FROM-ACTIVE_TO local time) of each day, so an overnight
 * silence never counts. `tzHour`/`tzMinute` are now's wall clock in the workspace timezone; days are taken as 24 h.
 */
export function activeSilentHours(lastAt: Date, now: Date, tzHour: number, tzMinute = 0) {
  const midnight = +now - (tzHour * 60 + tzMinute) * 60e3; // today's local 00:00
  let total = 0;
  for (let day = midnight; day + ACTIVE_TO * 3600e3 > +lastAt; day -= 24 * 3600e3) {
    const from = Math.max(day + ACTIVE_FROM * 3600e3, +lastAt), to = Math.min(day + ACTIVE_TO * 3600e3, +now);
    if (to > from) total += to - from;
    if (total > 400 * 3600e3) break; // long silences: far past every limit
  }
  return total / 3600e3;
}

export function healthStatus(input: { event: string; lastAt: Date | null; count24h: number; avg7d: number; avg30d?: number; now: Date; tzHour: number; tzMinute?: number; everReceived: boolean }): Health {
  const { event, lastAt, count24h, avg7d, avg30d = 0, now, tzHour, tzMinute = 0, everReceived } = input;
  // Busy enough to call silence an outage: 5+ a day over 7 days, or, for an event dead longer than the 7-day window, over 30 days.
  const busy = avg7d >= DOWN_MIN_AVG || (avg7d === 0 && avg30d >= DOWN_MIN_AVG);
  if (!everReceived || !lastAt) return "waiting";
  const active = tzHour >= ACTIVE_FROM && tzHour < ACTIVE_TO;
  if (active && activeSilentHours(lastAt, now, tzHour, tzMinute) > silentLimitHours(event)) return busy ? "down" : "warn";
  if (avg7d > 0 && count24h < 0.4 * avg7d) return "warn";
  return "ok";
}

/** Share of failures: over 3% warns, over 10% is down. Nothing attempted is fine. */
export function rateStatus(failed: number, total: number, warnAt = 0.03, downAt = 0.1): Health {
  if (!(total > 0)) return "ok";
  const r = failed / total;
  return r > downAt ? "down" : r > warnAt ? "warn" : "ok";
}

export const WORKER_MAX_MS = 5 * 60e3;
/** The background worker runs every minute; no run in the last 5 minutes (or none recorded) means scheduled work has stopped. */
export const workerStatus = (lastRun: Date | null, now: Date): Health => (lastRun && +now - +lastRun <= WORKER_MAX_MS ? "ok" : "down");

const RANK: Record<Health, number> = { waiting: 0, ok: 1, warn: 2, down: 3 };
/** A card shows its worst line; a card where nothing has arrived yet is waiting. */
export const cardStatus = (s: Health[]): Health => s.reduce<Health>((w, x) => (RANK[x] > RANK[w] ? x : w), "waiting");

export function summarize(s: Health[]) {
  const n = (h: Health) => s.filter((x) => x === h).length;
  return { ok: n("ok"), warn: n("warn"), down: n("down"), waiting: n("waiting"), overall: cardStatus(s) };
}

/** The hour (0-23) of `at` on the wall clock of `tz`. */
export function localHour(at: Date, tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(at));
  return Number.isFinite(h) ? h % 24 : at.getUTCHours();
}
/** The minute (0-59) of `at` on the wall clock of `tz` (half-hour zones such as Asia/Kolkata). */
export function localMinute(at: Date, tz: string) {
  const m = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, minute: "2-digit" }).format(at));
  return Number.isFinite(m) ? m % 60 : at.getUTCMinutes();
}
