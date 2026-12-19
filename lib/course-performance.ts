import { q } from "./db";
import { memo, memoTime } from "./memo";
import { kindSql, leadKindSql, type CourseKind } from "./pure";
import type { Span } from "./range";

export type CourseRevenue = { id: number; name: string; sales: number; revenue: number };
export type DemoResult = { name: string; demos: number; buyers: number };

/** One payment per active paid enrollment. Revenue and conversion use the same product scope.
 * Demo signals are retained for 90 days, keyed by course name, one per student per day. */
export function coursePerformance(id: number, scope: CourseKind | "", span: Span | null) {
  const key = `course-performance|${id}|${scope}|${memoTime(span?.from)}|${memoTime(span?.to)}`;
  return memo(key, 30_000, async () => {
    const dates = span ? [span.from, span.to] : [];
    const filter = scope ? ` AND ${kindSql("c")}=?` : "";
    const paid = `FROM enrollments e LEFT JOIN courses c ON c.id=e.course_id AND c.workspace_id=e.workspace_id
      WHERE e.workspace_id=? AND e.status='active' AND e.amount>0${span ? " AND e.created_at >= ? AND e.created_at < ?" : ""}${filter}`;
    const params = [id, ...dates, ...(scope ? [scope] : [])];
    const [courses, [totals], [population], demos] = await Promise.all([
      q<CourseRevenue>(`SELECT e.course_id id, COALESCE(c.name,'Archived course') name, COUNT(*) sales, SUM(e.amount) revenue
        ${paid} GROUP BY e.course_id,c.name ORDER BY revenue DESC,sales DESC,e.course_id`, params),
      q(`SELECT COUNT(DISTINCT e.lead_id) buyers ${paid}`, params),
      // Include buyers who originally enquired about a different product type.
      q(`SELECT COUNT(*) students FROM leads l WHERE l.workspace_id=?${span ? " AND l.created_at < ?" : ""}
        ${scope ? ` AND (${leadKindSql(scope)} OR EXISTS (SELECT 1 FROM enrollments e JOIN courses c ON c.id=e.course_id AND c.workspace_id=e.workspace_id
          WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active' AND e.amount>0${span ? " AND e.created_at < ?" : ""}${filter}))` : ""}`,
        [id, ...(span ? [span.to] : []), ...(scope ? [...(span ? [span.to] : []), scope] : [])]),
      q<DemoResult>(`SELECT d.course name, COUNT(*) demos, SUM(EXISTS (
        SELECT 1 FROM enrollments e JOIN courses c ON c.id=e.course_id AND c.workspace_id=e.workspace_id
        WHERE e.workspace_id=? AND e.lead_id=d.lead_id AND c.name=d.course AND e.status='active' AND e.amount>0
        AND e.created_at >= d.opened${span ? " AND e.created_at < ?" : ""}${filter}
      )) buyers FROM (
        SELECT a.course,a.lead_id,MIN(a.at) opened FROM intent_signals a
        WHERE a.workspace_id=? AND a.kind='demo' AND a.course<>'' AND a.at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY)
        ${span ? " AND a.at >= ? AND a.at < ?" : ""}
        ${scope ? ` AND a.course IN (SELECT c.name FROM courses c WHERE c.workspace_id=?${filter})` : ""}
        GROUP BY a.course,a.lead_id
      ) d GROUP BY d.course ORDER BY demos DESC,d.course`,
        [id, ...(span ? [span.to] : []), ...(scope ? [scope] : []), id, ...dates, ...(scope ? [id, scope] : [])]),
    ]);
    return {
      courses, demos,
      students: Number(population.students), buyers: Number(totals.buyers),
      revenue: courses.reduce((n, c) => n + Number(c.revenue), 0),
      sales: courses.reduce((n, c) => n + Number(c.sales), 0),
    };
  });
}
