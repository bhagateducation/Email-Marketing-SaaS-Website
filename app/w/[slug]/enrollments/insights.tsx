import { BookOpen, TrendingUp } from "@/components/ico";
import { Chart, RankBars } from "@/components/charts";
import { Card, Empty } from "@/components/ui";
import { q } from "@/lib/db";
import { memo, chartKey } from "@/lib/memo";
import { kindSql, zoneOffsetSql } from "@/lib/pure";
import { bucketsOf, type Span } from "@/lib/range";

export async function EnrollmentInsights({ id, tz, span, scope, where, wp }: {
  id: number; tz: string; span: Span | null; scope: string | null | undefined; where: string; wp: unknown[];
}) {
  const to = span?.to ?? new Date(), from = span?.from ?? new Date(+to - 30 * 864e5);
  const buckets = bucketsOf(from, to, tz);
  const sc = scope ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scope}')` : "";
  const [daily, byCourse] = await memo(chartKey("ec", id, tz, where, wp, from, to), 60_000, () => Promise.all([
    q(`SELECT DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', ${zoneOffsetSql(tz, "e.created_at", from, to)}), '${buckets.fmt}') d, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)),0) rev, COALESCE(SUM(e.status<>'refunded'),0) orders, COALESCE(SUM(e.status='refunded'),0) refunds
       FROM enrollments e WHERE e.workspace_id=? AND e.created_at >= ? AND e.created_at < ?${sc} GROUP BY d`, [id, from, to]),
    q(`SELECT c.name label, COALESCE(SUM(IF(e.status='refunded', 0, e.amount)),0) rev, COALESCE(SUM(e.status<>'refunded'),0) orders FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE ${where} GROUP BY c.id, c.name ORDER BY rev DESC, orders DESC LIMIT 8`, wp),
  ]));
  const dm = new Map(daily.map((r) => [String(r.d), r]));
  return <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
    <Card title="Sales per day" icon={<TrendingUp />} sub={span?.label ?? "Last 30 days"} info={<p>Collected amounts exclude refunds. Orders and refunds use the same dates in your timezone.</p>}>
      <Chart kind="bars" per={buckets.per} labels={buckets.labels} series={[
        { name: "Collected", color: "#10b981", values: buckets.keys.map((d) => Number(dm.get(d)?.rev ?? 0)), money: true },
        { name: "Orders", color: "#2f56d6", type: "line", axis: "right", values: buckets.keys.map((d) => Number(dm.get(d)?.orders ?? 0)) },
        { name: "Refunds", color: "#ef4444", type: "line", axis: "right", values: buckets.keys.map((d) => Number(dm.get(d)?.refunds ?? 0)) },
      ]} />
    </Card>
    <Card title="Sales by course" icon={<BookOpen />} sub="Top 8 courses in the selected period">
      {byCourse.length === 0 ? <Empty title="No sales yet" /> : <RankBars money share color="#10b981" data={byCourse.map((r) => ({ key: String(r.label), label: String(r.label), value: Number(r.rev), sub: `· ${Number(r.orders).toLocaleString("en-IN")} orders` }))} />}
    </Card>
  </div>;
}
