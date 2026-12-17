// Pure health rules for the Health page (REPORT 3.24, R9). No DB or framework imports, so node --test loads it directly.
//   - an event never received is "waiting", never "down" (a new institute has nothing wrong yet)
//   - silent longer than its limit (3 h; tests 6 h; cancelled payments 24 h) during 8:00-22:00 local time: "down"
//   - 24 h volume under 40% of the 7-day daily average: "warn"
//   - fail rates over 3% warn, over 10% down; the job worker silent 5+ minutes is down

export type Health = "ok" | "warn" | "down" | "waiting";

export const ACTIVE_FROM = 8, ACTIVE_TO = 22; // local hours in which silence counts
const LIMITS: Record<string, number> = { "test-submitted": 6, "test-uploaded": 6, "payment-cancelled": 24 };
export const silentLimitHours = (event: string) => LIMITS[event] ?? 3;

export function healthStatus(input: { event: string; lastAt: Date | null; count24h: number; avg7d: number; now: Date; tzHour: number; everReceived: boolean }): Health {
  const { event, lastAt, count24h, avg7d, now, tzHour, everReceived } = input;
  if (!everReceived || !lastAt) return "waiting";
  const silentHours = (+now - +lastAt) / 3600e3;
  const active = tzHour >= ACTIVE_FROM && tzHour < ACTIVE_TO;
  if (active && silentHours > silentLimitHours(event)) return "down";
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
