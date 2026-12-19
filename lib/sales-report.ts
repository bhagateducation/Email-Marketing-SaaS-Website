import { q } from "./db";
import { kindSql, type CourseKind } from "./pure";
import { spanOf } from "./range";

type Filters = Record<string, string>;
export function salesFilters(sp: Filters, tz: string) {
  const span = spanOf(sp, tz, "7");
  const window = sp.window === "72" ? "72" : "168";
  const source = ["campaign", "workflow", "other"].includes(sp.source) ? sp.source : "";
  const type = ["same", "other", "unknown"].includes(sp.type) ? sp.type : "";
  const workflow = typeof sp.workflow === "string" && /^[1-9]\d{0,14}$/.test(sp.workflow) ? sp.workflow : "";
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  return { span, keep: { window, source: workflow ? "workflow" : source, type, workflow }, page };
}

export const SALES_PER_PAGE = 40;
export const SALES_EXPORT_LIMIT = 10_000;
/** One sale and the email credited with it; relation is null for a sale no email click came before. */
export type SaleEmail = {
  purchased: Date; clicked: Date | null; sent: Date | null; subject: string | null;
  channel: "campaign" | "workflow" | "other" | null; relation: "same" | "other" | "unknown" | null;
  campaign: string | null; rule_name: string | null;
};
type Sale = SaleEmail & {
  id: number; clicked: Date; amount: number; product: string | null; relation: "same" | "other" | "unknown";
  context_name: string | null; lead_id?: number; student?: string; email?: string;
  orders: number; revenue: number; buyers_other: number; revenue_other: number; unknowns: number;
};

export const saleSource = (s: SaleEmail) => s.channel === "campaign" ? s.campaign || "Campaign" : s.channel === "workflow" ? s.rule_name || "Workflow" : "Other email";
export const matchLabel = { same: "Same course", other: "Other course", unknown: "After an email" } as const;

/** Match clickSales' most recent click rule, but apply source and workflow filters
 * after ranking so a second channel cannot also claim an already credited order. */
export async function salesRows(id: number, scope: CourseKind | "", filters: ReturnType<typeof salesFilters>, showStudent: boolean, csv = false) {
  const { span, keep: { window, source, type, workflow }, page } = filters;
  const hours = window === "72" ? 72 : 168;
  const where = ["a.rn=1"];
  const params: unknown[] = [id];
  if (span) params.push(span.from, span.to, span.from, span.to);
  if (scope) { where.push(`${kindSql("c")}=?`); params.push(scope); }
  if (source) { where.push("a.channel=?"); params.push(source); }
  if (type) { where.push("a.relation=?"); params.push(type); }
  if (workflow) { where.push("a.workflow_id=?"); params.push(Number(workflow)); }

  return q<Sale>(`SELECT a.id,a.purchased,a.clicked,a.sent,a.subject,a.amount,a.channel,a.relation,
      c.name product, target.name context_name, cp.name campaign, wf.name rule_name
      ${showStudent ? ",l.id lead_id,l.name student,l.email" : ""}
      ${csv ? "" : `,COUNT(*) OVER() orders, SUM(a.amount) OVER() revenue,
        SUM(a.relation='other') OVER() buyers_other, SUM(IF(a.relation='other',a.amount,0)) OVER() revenue_other, SUM(a.relation='unknown') OVER() unknowns`}
    FROM (
      SELECT e.id,e.workspace_id,e.lead_id,e.course_id,e.amount,e.created_at purchased,m.clicked_at clicked,m.sent_at sent,m.subject,
        m.campaign_id,r.workflow_id,r.course_id context_id,
        CASE WHEN m.campaign_id IS NOT NULL THEN 'campaign' WHEN m.run_id IS NOT NULL THEN 'workflow' ELSE 'other' END channel,
        CASE WHEN r.course_id IS NULL THEN 'unknown' WHEN r.course_id=e.course_id THEN 'same' ELSE 'other' END relation,
        ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY m.clicked_at DESC, m.id DESC) rn
      FROM messages m JOIN enrollments e ON e.workspace_id=m.workspace_id AND e.lead_id=m.lead_id
        AND e.status='active' AND e.amount>0 AND e.created_at>=m.clicked_at AND e.created_at<DATE_ADD(m.clicked_at, INTERVAL ${hours} HOUR)
      LEFT JOIN workflow_runs r ON r.workspace_id=m.workspace_id AND r.id=m.run_id AND r.lead_id=m.lead_id
      WHERE m.workspace_id=? AND m.status='sent' AND m.clicked_at IS NOT NULL
      ${span ? `AND m.clicked_at>DATE_SUB(?, INTERVAL ${hours} HOUR) AND m.clicked_at<? AND e.created_at>=? AND e.created_at<?` : ""}
    ) a
    LEFT JOIN courses c ON c.workspace_id=a.workspace_id AND c.id=a.course_id
    LEFT JOIN courses target ON target.workspace_id=a.workspace_id AND target.id=a.context_id
    LEFT JOIN campaigns cp ON cp.workspace_id=a.workspace_id AND cp.id=a.campaign_id
    LEFT JOIN workflows wf ON wf.workspace_id=a.workspace_id AND wf.id=a.workflow_id
    ${showStudent ? "LEFT JOIN leads l ON l.workspace_id=a.workspace_id AND l.id=a.lead_id" : ""}
    WHERE ${where.join(" AND ")} ORDER BY a.purchased DESC,a.id DESC LIMIT ? OFFSET ?`,
    [...params, csv ? SALES_EXPORT_LIMIT + 1 : SALES_PER_PAGE, csv ? 0 : (page - 1) * SALES_PER_PAGE]);
}

export type LatestSale = SaleEmail & { id: number; amount: number; product: string | null; lead_id: number | null; student: string | null; email: string | null };
/** The newest paid enrollments of a period, each with the last email clicked in the 7 days before it (if any). */
export async function latestSales(id: number, from: Date, to: Date, limit = 8) {
  return q<LatestSale>(`SELECT s.id, s.amount, s.created_at purchased, c.name product, l.id lead_id, l.name student, l.email,
      m.clicked_at clicked, m.sent_at sent, m.subject, cp.name campaign, wf.name rule_name,
      CASE WHEN m.id IS NULL THEN NULL WHEN m.campaign_id IS NOT NULL THEN 'campaign' WHEN m.run_id IS NOT NULL THEN 'workflow' ELSE 'other' END channel,
      CASE WHEN m.id IS NULL THEN NULL WHEN r.course_id IS NULL THEN 'unknown' WHEN r.course_id=s.course_id THEN 'same' ELSE 'other' END relation
    FROM (SELECT e.id, e.workspace_id, e.lead_id, e.course_id, e.amount, e.created_at,
        (SELECT x.id FROM messages x WHERE x.workspace_id=e.workspace_id AND x.lead_id=e.lead_id AND x.status='sent' AND x.clicked_at <= e.created_at
          AND x.clicked_at > DATE_SUB(e.created_at, INTERVAL 7 DAY) ORDER BY x.clicked_at DESC, x.id DESC LIMIT 1) mid
      FROM enrollments e WHERE e.workspace_id=? AND e.status='active' AND e.amount>0 AND e.created_at>=? AND e.created_at<? ORDER BY e.created_at DESC, e.id DESC LIMIT ?) s
    LEFT JOIN messages m ON m.id=s.mid LEFT JOIN courses c ON c.workspace_id=s.workspace_id AND c.id=s.course_id LEFT JOIN leads l ON l.workspace_id=s.workspace_id AND l.id=s.lead_id
    LEFT JOIN workflow_runs r ON r.workspace_id=m.workspace_id AND r.id=m.run_id AND r.lead_id=m.lead_id
    LEFT JOIN workflows wf ON wf.workspace_id=s.workspace_id AND wf.id=r.workflow_id LEFT JOIN campaigns cp ON cp.workspace_id=s.workspace_id AND cp.id=m.campaign_id
    ORDER BY s.created_at DESC, s.id DESC`, [id, from, to, limit]);
}
