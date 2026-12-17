import { parseBody, paymentAmount, type EventRow } from "./appx-map.ts";

/** The dashboard and monthly goal only need amounts. Avoid building the entire
 * analytics report (students, course rankings, tests and trajectories) for them.
 * Use the same 15-minute local-date buckets and amount parser as appxStats. */
export function salesDays(rows: EventRow[], tz: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const dates = new Map<number, string>();
  const days = new Map<string, { purchases: number; revenue: number; refunded: number }>();
  for (const row of rows) {
    if (row.event !== "purchase" && row.event !== "refund") continue;
    const key = Math.floor(+new Date(row.created_at) / 900_000);
    let day = dates.get(key);
    if (!day) {
      day = fmt.format(key * 900_000);
      dates.set(key, day);
    }
    const amount = paymentAmount(parseBody(row.payload || ""));
    const d = days.get(day) ?? { purchases: 0, revenue: 0, refunded: 0 };
    if (row.event === "purchase") {
      d.purchases++;
      d.revenue += amount;
    } else d.refunded += amount;
    days.set(day, d);
  }
  return days;
}
