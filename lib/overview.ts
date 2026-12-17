// Every number on the dashboard, in one place: the page and the warm-up after a restart (lib/warm.ts) ask for exactly the same ones.
import { appActivity } from "./app-activity";
import { limitsFor, usageFor } from "./billing";
import { CALL_DUE_SQL } from "./call-log";
import { one, q } from "./db";
import { HOT_BASE, JOINED_BASE, JOINED_SCORE } from "./domain";
import { clickSales } from "./email-sales";
import { fast } from "./fast";
import { SCORED_FROM } from "./hot-leads";
import { memoTime } from "./memo";
import { latestSales } from "./sales-report";

/** The reads for one business and period. Nothing runs until one is called. */
export function overview(id: number, tz: string, { from, to }: { from: Date; to: Date }) {
  const before = new Date(+from - (+to - +from)); // the period just before, the same length: every number shows its change against it
  const chartFrom = new Date(Math.min(+from, +to - 7 * 864e5));
  const key = (part: string) => `ov|${id}|${tz}|${part}|${memoTime(from)}|${memoTime(to)}`;
  const counts = (a: Date, b: Date) => one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?) leads,
            (SELECT COUNT(*) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at >= ? AND created_at < ?) enr,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='sent' AND sent_at >= ? AND sent_at < ?) sent,
            (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND clicked_at >= ? AND clicked_at < ?) clicks`, [id, a, b, id, a, b, id, a, b, id, a, b]);
  return {
    chartFrom,
    now: () => fast(key("now"), id, () => counts(from, to)),
    was: () => fast(key("was"), id, () => counts(before, from)),
    act: () => fast(key("act"), id, () => appActivity(id, tz, chartFrom, to)),
    actWas: () => fast(key("actwas"), id, () => appActivity(id, tz, before, from)),
    mail: () => fast(key("mail"), id, () => clickSales(id, { from, to })),
    cohort: () => fast(key("cohort"), id, () => one(
        `SELECT COUNT(*) leads, COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.status='sent')),0) emailed,
            COALESCE(SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.clicked_at IS NOT NULL)),0) clicked,
            COALESCE(SUM(EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')),0) enrolled
         FROM leads l WHERE l.workspace_id=? AND l.created_at >= ? AND l.created_at < ?`, [id, from, to])),
    sources: () => fast(key("sources"), id, () => q("SELECT source, COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ? GROUP BY source ORDER BY n DESC LIMIT 12", [id, from, to])),
    sales: () => fast(key("sales"), id, () => latestSales(id, from, to)),
    todo: () => fast(`ov|${id}|todo`, id, () => Promise.all([
      one(`SELECT (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)) failed,
                  (SELECT COUNT(*) FROM scholarship_applications WHERE workspace_id=? AND status='pending') apps`, [id, id]), usageFor(id), limitsFor(id)])),
    calls: () => fast(`dcall|${id}`, id, () => q(`SELECT l.id, l.name, l.email, l.phone, ${JOINED_SCORE} score, h.top_course FROM ${SCORED_FROM} WHERE l.workspace_id=?
      AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') AND l.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY)
      AND ${CALL_DUE_SQL} AND ${JOINED_BASE} >= ${HOT_BASE} HAVING score >= 50 ORDER BY score DESC, h.seen_at DESC, l.id DESC LIMIT 6`, [id])),
  };
}
