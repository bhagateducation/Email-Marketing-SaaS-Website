/** perMinute: how fast this business's mailbox may send (0 = the platform default, MAIL_PER_MINUTE). Mail providers block bursts, so it is a ceiling per mailbox, never shared between businesses. */
export type SendingPolicy = { dailyLimit: number; window: boolean; start: string; end: string; perMinute: number };
/** Hard ceiling for one mailbox. Above this, shared mail hosts (Hostinger, Zoho, GoDaddy...) start refusing or flagging mail. */
export const MAX_PER_MINUTE = 300;
/** Default speed per mailbox when the business has not chosen one. */
export const defaultPerMinute = (env: Record<string, string | undefined> = process.env) => { const n = Number(env.MAIL_PER_MINUTE); return Number.isSafeInteger(n) && n > 0 ? Math.min(n, MAX_PER_MINUTE) : 30; };
export const effectivePerMinute = (p: Pick<SendingPolicy, "perMinute">, env: Record<string, string | undefined> = process.env) => (p.perMinute > 0 ? Math.min(p.perMinute, MAX_PER_MINUTE) : defaultPerMinute(env));
export type SendingDecision = { allowed: boolean; reason: "quota" | "window" | null; resumeAt: Date | null; checkAt: Date; day: string; dayStart: Date; dayEnd: Date; used: number; policy: SendingPolicy };
const time = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function readSendingPolicy(raw: unknown): SendingPolicy {
  let v: Record<string, unknown> = {};
  try { const p = typeof raw === "string" ? JSON.parse(raw) : raw; v = p?.sending ?? {}; } catch { /* legacy settings */ }
  const limit = Number(v.dailyLimit), pm = Number(v.perMinute);
  return { dailyLimit: Number.isSafeInteger(limit) && limit >= 0 ? limit : 0, window: v.window === true, start: time(v.start) ? v.start : "09:00", end: time(v.end) ? v.end : "18:00", perMinute: Number.isSafeInteger(pm) && pm >= 0 ? Math.min(pm, MAX_PER_MINUTE) : 0 };
}
export function validateSendingPolicy(p: SendingPolicy): SendingPolicy {
  if (!Number.isSafeInteger(p.dailyLimit) || p.dailyLimit < 0) throw new Error("Daily quota must be a whole number, or 0 for unlimited.");
  if (!time(p.start) || !time(p.end)) throw new Error("Choose valid opening and closing times.");
  if (p.window && p.start === p.end) throw new Error("Opening and closing times must differ. Switch off the time window for 24-hour sending.");
  if (!Number.isSafeInteger(p.perMinute) || p.perMinute < 0 || p.perMinute > MAX_PER_MINUTE) throw new Error(`Emails per minute must be a whole number from 0 to ${MAX_PER_MINUTE} (0 = recommended speed).`);
  return p;
}

const formats = new Map<string, Intl.DateTimeFormat>();
function wall(at: Date, zone: string) {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  const p = Object.fromEntries(formats.get(zone)!.formatToParts(at).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const addDay = (day: string) => new Date(Date.parse(day + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
const instants = new Map<string, number>();
/** Convert a local boundary without assuming every day has 24 hours. */
function instant(day: string, hhmm: string, zone: string): Date {
  const target = `${day}T${hhmm}`, key = zone + target;
  if (instants.has(key)) return new Date(instants.get(key)!);
  const utc = Date.parse(target + ":00Z");
  const candidates = [...new Set([-86400000, 0, 86400000].map(delta => {
    const at = utc + delta;
    return utc - (Date.parse(wall(new Date(at), zone) + ":00Z") - at);
  }))].sort((a, b) => a - b);
  let result = candidates.find(at => wall(new Date(at), zone) === target);
  if (result == null) {
    // A DST jump can erase the selected minute. Open at the first real minute after it.
    for (let at = candidates[0] - 10800000; at <= candidates[candidates.length - 1] + 10800000; at += 60000) {
      const local = wall(new Date(at), zone);
      if (local.slice(0, 10) === day && local >= target) { result = at; break; }
    }
  }
  if (result == null) throw new Error("Could not calculate the sending window in this timezone.");
  if (instants.size > 1000) instants.clear();
  instants.set(key, result);
  return new Date(result);
}
function nextOpen(p: SendingPolicy, zone: string, at: Date): Date {
  if (!p.window) return at;
  const local = wall(at, zone), day = local.slice(0, 10), clock = local.slice(11);
  const open = p.start < p.end ? clock >= p.start && clock < p.end : clock >= p.start || clock < p.end;
  if (open) return at;
  return instant(clock < p.start ? day : addDay(day), p.start, zone);
}
export function sendingDecision(policy: SendingPolicy, zone: string, used: number, now = new Date()): SendingDecision {
  const day = wall(now, zone).slice(0, 10), dayStart = instant(day, "00:00", zone), dayEnd = instant(addDay(day), "00:00", zone);
  const quota = policy.dailyLimit > 0 && used >= policy.dailyLimit;
  const opening = nextOpen(policy, zone, quota ? dayEnd : now);
  const allowed = !quota && +opening === +now;
  const clock = wall(now, zone).slice(11);
  const closing = policy.window && allowed ? instant(policy.start > policy.end && clock >= policy.start ? addDay(day) : day, policy.end, zone) : dayEnd;
  const checkAt = allowed ? new Date(Math.min(+dayEnd, +closing)) : opening;
  return { allowed, reason: quota ? "quota" : allowed ? null : "window", resumeAt: allowed ? null : opening, checkAt, day, dayStart, dayEnd, used, policy };
}
