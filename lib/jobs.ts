import { q, run, one, pj, isDup, type Row } from "./db";
import { bump } from "./live";
import { randomToken } from "./pure";
import { interleave, rotate } from "./fair";
import { assertSendingOpen, emailWorkReady, EMAIL_JOB_TYPES, refreshDueSendingEngines, SendingDeferred } from "./sending-engine";

export async function enqueue(type: string, payload: unknown, o: { runAt?: Date; wsId?: number | null; dedupe?: string; maxAttempts?: number } = {}) {
  try {
    await run("INSERT INTO jobs (workspace_id, type, payload, run_at, dedupe, max_attempts) VALUES (?,?,?,?,?,?)", [
      o.wsId ?? null, type, JSON.stringify(payload), o.runAt ?? new Date(), o.dedupe ?? null, o.maxAttempts ?? 4,
    ]);
  } catch (e) {
    if (!isDup(e)) throw e; // same dedupe key = already scheduled
  }
}

async function handle(job: Row) {
  const p = pj<Row>(job.payload, {});
  switch (job.type) {
    case "message.send": return (await import("./mail")).deliver(p.id);
    case "campaign.send": return (await import("./domain")).sendCampaignChunk(p.id, Number(p.after) || 0, p.version ?? 0, p.rank == null ? undefined : Number(p.rank));
    case "workflow.step": return (await import("./domain")).runStep(p.runId);
    case "workflow.manual_send": return (await import("./domain")).manualSendChunk(p as never);
    case "meta.event": return (await import("./ads")).sendMetaEvent(p);
    case "scores.rebuild": return (await import("./scores")).rebuildSlice(Number(job.workspace_id), p, Number(job.id));
    case "billing.cancel": {
      const paymentProvider = (await import("./billing")).provider();
      const subscription = await paymentProvider.getSubscription(String(p.ref));
      if (!subscription || subscription.cancelAtCycleEnd || ["cancelled", "completed", "expired"].includes(subscription.status)) return;
      return paymentProvider.cancel(String(p.ref));
    }
    default: throw new Error(`Unknown job type ${job.type}`);
  }
}

/** Which due jobs go first: emails and automation steps of hot leads (Appx status "hot"), then warm ones
 *  (Appx "warm", or a lead marked qualified / demo), then everyone else, each group oldest first. Everyone still gets the email. */
export const PRIORITY_SQL = `COALESCE((SELECT IF(l.tags LIKE '%appx:hot%', 0, IF(l.tags LIKE '%appx:warm%' OR l.status IN ('qualified','demo'), 1, 2)) FROM leads l WHERE l.id = CASE jobs.type
  WHEN 'message.send' THEN (SELECT m.lead_id FROM messages m WHERE m.id = JSON_VALUE(jobs.payload, '$.id'))
  WHEN 'workflow.step' THEN (SELECT r.lead_id FROM workflow_runs r WHERE r.id = JSON_VALUE(jobs.payload, '$.runId')) END), 2)`;

/**
 * Runs due jobs fairly across businesses, at any backlog size.
 * 1. Which businesses have due work: read off the (status, workspace_id, run_at) index, then taken in turn (round robin)
 *    so a business waits at most a round or two whatever another business has queued.
 * 2. For each, only its own oldest few due jobs are read (one short index range each) and ranked hot / warm / rest,
 *    keeping at most PER_WS of them. One institute's 50,000-email campaign never hides another's welcome email.
 * 3. Businesses run side by side (WORKERS at once), each one's jobs in order. A job is claimed (status 'running',
 *    lock, attempt) only at the moment its worker starts it, and every later write checks that lock, so a job that is still
 *    waiting in a batch can never be taken over by the 10-minute stale sweep of another process.
 * A round stops starting new jobs after BUDGET_MS; whatever it did not start is still pending for the next round.
 */
const num = (v: string | undefined, d: number, max: number) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : d; };
export const WORKERS = num(process.env.JOB_WORKERS, 4, 16), PER_WS = num(process.env.JOB_PER_WORKSPACE, 20, 500), BUDGET_MS = 30_000;
let ticking = false, cursor = -1; // cursor: the last business served, so the next round starts after it
export async function tick(max = 60) {
  if (ticking) return { claimed: 0, ok: 0, failed: 0 };
  ticking = true;
  try { return await tickOnce(max); } finally { ticking = false; }
}
async function tickOnce(max: number) {
  await refreshDueSendingEngines();
  // A job "running" for 10+ minutes lost its worker. It gets another try only while it has tries left, so a job that kills the process cannot loop forever.
  await run("UPDATE jobs SET status=IF(attempts >= max_attempts, 'failed', 'pending'), last_error=IF(attempts >= max_attempts, 'Stopped: the worker running it went away', last_error), lock_id=NULL WHERE status='running' AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)");
  // Platform jobs (no business) count as business 0.
  const due = (await q("SELECT DISTINCT workspace_id w FROM jobs WHERE status='pending' AND run_at <= UTC_TIMESTAMP()")).map((r) => Number(r.w ?? 0));
  const turn = rotate(due, cursor, max);
  if (!turn.length) { await periodic(); return { claimed: 0, ok: 0, failed: 0 }; }
  if (turn.length < new Set(due).size) cursor = turn[turn.length - 1]; else cursor = -1;
  // Each business's oldest due jobs; e-mail work of a business whose sending gate is closed (quota, hours) waits.
  const K = PER_WS * 3, gate = (w: number) => (w ? `(type NOT IN (?) OR ${emailWorkReady(String(w))})` : "1=1");
  const parts = turn.map((w) => `(SELECT id, COALESCE(workspace_id, 0) ws, run_at FROM jobs WHERE status='pending' AND ${w ? `workspace_id=${w}` : "workspace_id IS NULL"} AND run_at <= UTC_TIMESTAMP() AND ${gate(w)} ORDER BY run_at, id LIMIT ${K})`);
  const cand = await q(parts.join(" UNION ALL "), turn.flatMap((w) => (w ? [EMAIL_JOB_TYPES] : [])));
  if (!cand.length) { await periodic(); return { claimed: 0, ok: 0, failed: 0 }; }
  const pri = new Map((await q(`SELECT jobs.id, ${PRIORITY_SQL} AS pri FROM jobs WHERE jobs.id IN (?)`, [cand.map((c) => c.id)])).map((r) => [Number(r.id), Number(r.pri)]));
  const byWs = new Map<number, Row[]>();
  for (const c of cand) byWs.set(Number(c.ws), [...(byWs.get(Number(c.ws)) ?? []), c]);
  const ranked = turn.filter((w) => byWs.has(w)).map((w) => byWs.get(w)!.sort((a, b) => (pri.get(Number(a.id)) ?? 2) - (pri.get(Number(b.id)) ?? 2) || +new Date(a.run_at) - +new Date(b.run_at) || Number(a.id) - Number(b.id)).slice(0, PER_WS));
  const chosen = new Set(interleave(ranked, max).map((c) => Number(c.id)));
  const lanes = ranked.map((l) => l.filter((c) => chosen.has(Number(c.id))).map((c) => Number(c.id))).filter((l) => l.length);
  const until = Date.now() + BUDGET_MS;
  let claimed = 0, ok = 0, failed = 0;
  const worker = async () => {
    for (let lane = lanes.shift(); lane; lane = lanes.shift()) for (const id of lane) {
      if (Date.now() > until) return; // the rest stay pending, untouched, for the next round
      const lock = randomToken(8);
      // Claimed now, as it starts: another process that also picked it finds it no longer pending and skips it.
      if (!(await run("UPDATE jobs SET status='running', lock_id=?, locked_at=UTC_TIMESTAMP(), attempts=attempts+1 WHERE id=? AND status='pending'", [lock, id])).affectedRows) continue;
      const job = await one("SELECT * FROM jobs WHERE id=? AND lock_id=?", [id, lock]);
      if (!job) continue;
      claimed++;
      if (await runOne(job, lock)) ok++; else failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, lanes.length) }, worker));
  await periodic();
  return { claimed, ok, failed };
}
/** Runs one claimed job and records how it went, only while this worker still holds its lock. True when it finished (or was only put to sleep by the sending gate). */
async function runOne(job: Row, lock: string): Promise<boolean> {
  try {
    if (job.workspace_id && job.type !== "message.send" && EMAIL_JOB_TYPES.includes(job.type)) await assertSendingOpen(Number(job.workspace_id));
    await handle(job);
    await run("UPDATE jobs SET status='done', lock_id=NULL, last_error=NULL WHERE id=? AND lock_id=?", [job.id, lock]);
    bump(job.workspace_id as number); // an email went out, an automation moved on: open pages of this business update
    return true;
  } catch (e) {
    if (e instanceof SendingDeferred) {
      // Workspace gate controls the wake-up. Keep run_at due so raising quota
      // or changing hours wakes this queue immediately, without burning retries.
      await run("UPDATE jobs SET status='pending',lock_id=NULL,attempts=GREATEST(attempts-1,0),last_error=? WHERE id=? AND lock_id=?", [e.message, job.id, lock]);
      return true;
    }
    const msg = String((e as Error)?.message ?? e).slice(0, 480);
    if (job.attempts >= job.max_attempts) {
      const r = await run("UPDATE jobs SET status='failed', lock_id=NULL, last_error=? WHERE id=? AND lock_id=?", [msg, job.id, lock]);
      if (r.affectedRows && job.type === "message.send") await (await import("./mail")).failMessage(pj<Row>(job.payload, {}).id, msg);
    } else {
      // bounded retries with backoff: 2, 4, 8 minutes
      await run("UPDATE jobs SET status='pending', lock_id=NULL, last_error=?, run_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id=? AND lock_id=?", [msg, 2 ** job.attempts, job.id, lock]);
    }
    return false;
  }
}

// Time-based scans. The rate_limits row doubles as a cross-process "ran this minute" marker.
async function periodic() {
  // Claimed with a WHERE on the time, not by "did ON DUPLICATE change the row": the DB driver reports matched rows, so that check always passed.
  await run("INSERT IGNORE INTO rate_limits (k, n, reset_at) VALUES ('periodic', 0, UTC_TIMESTAMP())");
  const r = await run("UPDATE rate_limits SET n = n + 1, reset_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 55 SECOND) WHERE k='periodic' AND reset_at <= UTC_TIMESTAMP()");
  if (!r.affectedRows) return; // another tick already ran this minute
  // Each sweep on its own: one failing (a bad ads token, say) must not stop the others.
  const safe = async (name: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.error(`[${name}]`, e); } };
  await safe("campaigns", async () => (await import("./domain")).scheduledScan());
  await safe("rescue", async () => (await import("./mail")).rescueSends());
  await safe("halt", async () => (await import("./halt")).haltSweep());
  await safe("bounces", async () => (await import("./bounce")).bounceSweep());
  await safe("reports", async () => (await import("./reports")).dailyReports());
  await safe("ads", async () => (await import("./ads")).adsSync());
  // Daily housekeeping, once a day across all processes.
  await run("INSERT IGNORE INTO rate_limits (k, n, reset_at) VALUES ('billing-sweep', 0, UTC_TIMESTAMP())");
  if ((await run("UPDATE rate_limits SET n = n + 1, reset_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY) WHERE k='billing-sweep' AND reset_at <= UTC_TIMESTAMP()")).affectedRows)
    await safe("billing", async () => (await import("./billing")).billingSweep());
  // Automatic clean-up chosen by each business (Storage page), once a day, in small batches.
  await run("INSERT IGNORE INTO rate_limits (k, n, reset_at) VALUES ('retention-sweep', 0, UTC_TIMESTAMP())");
  if ((await run("UPDATE rate_limits SET n = n + 1, reset_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY) WHERE k='retention-sweep' AND reset_at <= UTC_TIMESTAMP()")).affectedRows)
    await safe("retention", async () => (await import("./retention")).retentionSweep());
  await safe("sessions", () => run("DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()"));
  // Old counters and markers (hourly send counts, finished batch-launch markers) are no longer read.
  await safe("limits", () => run("DELETE FROM rate_limits WHERE reset_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 DAY) LIMIT 5000"));
}
