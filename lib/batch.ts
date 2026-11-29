import { one, pj, q, run, tx, type Row } from "./db";
import { randomToken } from "./pure";

/** A "batch" in the live sending view is one campaign, one automation (`w${workflowId}`), the other automatic emails, or all single emails.
 *  Key = `${campaignId}-${0|1 automatic}`, `w${workflowId}`, or "all". */
export function batchFilter(key: string): { sql: string; params: number[]; cid: number } {
  const w = /^w(\d+)$/.exec(key);
  if (w) return { sql: " AND m.campaign_id IS NULL AND m.run_id IN (SELECT wr.id FROM workflow_runs wr WHERE wr.workflow_id=?)", params: [Number(w[1])], cid: 0 };
  const m = /^(\d+)-([01])$/.exec(key);
  if (!m) return { sql: "", params: [], cid: 0 };
  const cid = Number(m[1]), auto = m[2] === "1";
  const run = auto ? "m.run_id IS NOT NULL" : "m.run_id IS NULL";
  return cid ? { sql: ` AND m.campaign_id=? AND ${run}`, params: [cid], cid } : { sql: ` AND m.campaign_id IS NULL AND ${run}`, params: [], cid: 0 };
}

/** Left "sending" for over 10 minutes: the worker that claimed it is gone. */
export const STUCK = "m.status='sending' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)";
export const BATCH_WINDOW = "m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 DAY)";

/**
 * Before an email is sent (and before a failed one is sent again): rebuilds its subject and text from its campaign or automation step with
 * today's data (course name, the latest payment link...), and drops it when the student has bought since (sales follow-ups) or its source
 * is gone. Returns the ids still worth sending. Emails without a source (tests, single emails) keep their text.
 * Errors are not hidden: a failure here stops the send, so the job retries and finally marks the email failed with the reason.
 */
export async function freshen(ids: number[]) {
  if (!ids.length) return ids;
  const { mergeVars, WELCOME_TRIGGERS } = await import("./domain");
  const { personalize, sourceText } = await import("./pure");
  const keep: number[] = [], wsCache = new Map<number, Row>(), camps = new Map<number, Row | null>();
  const skip = (id: number, why: string) => run("UPDATE messages SET status='skipped', error=? WHERE id=?", [why, id]);
  for (const m of await q("SELECT id, workspace_id, lead_id, campaign_id, run_id, step_id, dedupe FROM messages WHERE id IN (?)", [ids])) {
    const id = Number(m.id);
    if (!m.lead_id) { keep.push(id); continue; } // tests and internal emails: no student, no source to rebuild from
    const ws = wsCache.get(m.workspace_id) ?? (await one("SELECT * FROM workspaces WHERE id=?", [m.workspace_id]))!;
    wsCache.set(m.workspace_id, ws);
    const lead = await one("SELECT * FROM leads WHERE id=? AND workspace_id=?", [m.lead_id, ws.id]);
    if (!lead) { await skip(id, "Lead removed"); continue; }
    let ctx: Record<string, unknown> = {}, src: import("./pure").EmailSource = { kind: "none" };
    if (m.campaign_id) {
      if (!camps.has(m.campaign_id)) camps.set(m.campaign_id, await one("SELECT subject, html FROM campaigns WHERE id=?", [m.campaign_id]));
      src = { kind: "campaign", row: camps.get(m.campaign_id) as never };
    } else if (m.run_id) {
      const r = await one("SELECT r.context, r.course_id, r.is_test, w.steps, w.draft_steps, w.trigger_type, w.trigger_config FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id WHERE r.id=?", [m.run_id]);
      const idx = Number(/^wf:\d+:(\d+)(?::correct:[a-f0-9]+)?$/.exec(String(m.dedupe ?? ""))?.[1] ?? -1);
      if (r) {
        ctx = { ...pj<Record<string, unknown>>(r.context, {}), timerHours: pj<Row>(r.trigger_config, {}).timer_hours };
        // A sales follow-up is pointless once the student bought that course.
        if (!WELCOME_TRIGGERS.includes(r.trigger_type) && (await one("SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=? AND status='active'" + (r.course_id ? " AND course_id=?" : ""), [ws.id, lead.id, ...(r.course_id ? [r.course_id] : [])]))) {
          await skip(id, "Already bought, not resent"); continue;
        }
      }
      // The step is found by its own id, so moving steps in the editor does not change which email this is.
      // Emails queued before steps had ids fall back to their position.
      const steps = r ? pj<Row[]>(r.is_test ? r.draft_steps : r.steps, []) : [];
      src = { kind: "step", run: !!r, step: (m.step_id ? steps.find((x) => x.id === m.step_id) : steps[idx]) as never };
    }
    const t = sourceText(src);
    if ("skip" in t) { await skip(id, t.skip); continue; }
    if ("subject" in t) {
      const vars = await mergeVars(ws, lead, ctx as never);
      await run("UPDATE messages SET subject=?, html=?, to_email=? WHERE id=?", [personalize(t.subject, vars, false).slice(0, 250), personalize(t.html, vars), lead.email, id]);
    }
    keep.push(id);
  }
  return keep;
}

/** Puts emails back in the send queue and schedules one send job each. `fresh` rebuilds them first (see freshen). Returns how many were put back. */
export async function requeue(where: string, params: unknown[], fresh = false) {
  return tx(async (c) => {
  // Rebuilding with fresh data costs a few queries per email, so one click handles 2,000 of them; clicking again does the rest.
  let ids = (await q(`SELECT m.id FROM messages m WHERE ${where} LIMIT ${fresh ? 2000 : 20000} FOR UPDATE`, params, c)).map((r) => Number(r.id));
  if (fresh) ids = await freshen(ids);
  const stamp = randomToken(8);
  for (let i = 0; i < ids.length; i += 1000) {
    const part = ids.slice(i, i + 1000);
    await run("UPDATE messages SET status='queued', error=NULL, reviewed_at=NULL WHERE id IN (?)", [part], c);
    await run("INSERT INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT workspace_id, 'message.send', JSON_OBJECT('id', id), UTC_TIMESTAMP(), CONCAT('msg:', id, ':r', ?) FROM messages WHERE id IN (?)", [stamp, part], c);
  }
  return ids.length;
  });
}
