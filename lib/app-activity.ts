import { q } from "./db";
import { memo, memoTime } from "./memo";
import type { EventRow } from "./appx-map";
import { salesDays } from "./sales-days";
import { eventPages } from "./event-pages";
import { zoneOffsetSql } from "./pure";

export type DayActivity = { revenue: number; purchases: number; signups: number; cancelled: number };

/** Appx sales, signups and cancelled payments per local day. Only purchases need their payload (the amount); the rest are counted by the database. */
export function appActivity(wsId: number, tz: string, from: Date, to: Date): Promise<Map<string, DayActivity>> {
  return memo(`act|${wsId}|${tz}|${memoTime(from)}|${memoTime(to)}`, 60_000, async () => {
    const where = "workspace_id=? AND source='appx' AND status IN ('processed','logged') AND created_at >= ? AND created_at < ?", p = [wsId, from, to];
    const [buys, counts] = await Promise.all([
      eventPages(`SELECT id,event,created_at,payload FROM inbound_events WHERE ${where} AND event='purchase'`, p) as Promise<EventRow[]>,
      q(`SELECT DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', ${zoneOffsetSql(tz, "created_at", from, to)}), '%Y-%m-%d') d, SUM(event='signup') signups, SUM(event='payment-cancelled') cancelled
         FROM inbound_events WHERE ${where} AND event IN ('signup','payment-cancelled') GROUP BY d`, p),
    ]);
    const days = new Map<string, DayActivity>();
    for (const [day, { revenue, purchases }] of salesDays(buys, tz)) days.set(day, { revenue, purchases, signups: 0, cancelled: 0 });
    for (const c of counts) days.set(c.d, { ...(days.get(c.d) ?? { revenue: 0, purchases: 0 }), signups: Number(c.signups), cancelled: Number(c.cancelled) });
    return days;
  });
}
