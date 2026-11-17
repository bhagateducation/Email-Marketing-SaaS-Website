import { zonedToUtc } from "./pure.ts";

export const RANGES: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "12 months"]];

/** Date range for Appx analytics and its export: preset days, or custom from/to dates (YYYY-MM-DD, in the institute's zone). */
export function appxRange(sp: Record<string, string | undefined>, tz: string, now = new Date()) {
  const isDay = (s?: string) => !!s && /^\d{4}-\d\d-\d\d$/.test(s);
  if (isDay(sp.from) || isDay(sp.to)) {
    const from = isDay(sp.from) ? zonedToUtc(`${sp.from}T00:00`, tz)! : new Date(+now - 30 * 864e5);
    const to = isDay(sp.to) ? new Date(+zonedToUtc(`${sp.to}T00:00`, tz)! + 864e5) : now;
    if (to > from) return { from, to, days: null as number | null, custom: true };
  }
  const days = RANGES.some(([d]) => d === sp.days) ? Number(sp.days) : 30;
  return { from: new Date(+now - days * 864e5), to: now, days, custom: false };
}
