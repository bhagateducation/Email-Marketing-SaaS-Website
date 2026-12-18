import { q, type Row } from "@/lib/db";
import { memo } from "@/lib/memo";

/** Aggregate each table once per workspace. A purchase is counted once per workflow,
 * even when the student entered that workflow more than once. */
export function appxMarketingResults(id: number): Promise<Row[]> {
  return memo(`appx-marketing-results|${id}`, 15_000, async () => {
    const [workflows, runs, mail, purchases] = await Promise.all([
      q("SELECT id, name, status FROM workflows WHERE workspace_id=?", [id]),
      q("SELECT workflow_id, COUNT(DISTINCT lead_id) n FROM workflow_runs WHERE workspace_id=? AND is_test=0 GROUP BY workflow_id", [id]),
      q(`SELECT r.workflow_id, SUM(m.status='sent') sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked
        FROM workflow_runs r JOIN messages m ON m.run_id=r.id AND m.workspace_id=r.workspace_id
        WHERE r.workspace_id=? AND r.is_test=0 GROUP BY r.workflow_id`, [id]),
      q(`SELECT x.workflow_id, COUNT(DISTINCT x.lead_id) bought, COALESCE(SUM(x.amount),0) revenue FROM (
          SELECT DISTINCT r.workflow_id, e.id, e.lead_id, e.amount
          FROM workflow_runs r JOIN enrollments e ON e.workspace_id=r.workspace_id AND e.lead_id=r.lead_id
            AND e.status='active' AND e.created_at >= r.created_at
          WHERE r.workspace_id=? AND r.is_test=0
        ) x GROUP BY x.workflow_id`, [id]),
    ]);
    const byRun = new Map(runs.map((r) => [r.workflow_id, r]));
    const byMail = new Map(mail.map((r) => [r.workflow_id, r]));
    const byPurchase = new Map(purchases.map((r) => [r.workflow_id, r]));
    return workflows.map((w): Row => ({
      ...w, runs: byRun.get(w.id)?.n ?? 0, sent: byMail.get(w.id)?.sent ?? 0,
      opened: byMail.get(w.id)?.opened ?? 0, clicked: byMail.get(w.id)?.clicked ?? 0,
      bought: byPurchase.get(w.id)?.bought ?? 0, revenue: byPurchase.get(w.id)?.revenue ?? 0,
    })).sort((a, b) => Number(b.runs) - Number(a.runs) || Number(a.id) - Number(b.id));
  }, 60_000);
}
