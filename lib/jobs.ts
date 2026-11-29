import { q, run, one, pj, isDup, type Row } from "./db";
import { randomToken } from "./pure";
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

/** Claims due jobs with a single atomic UPDATE, so overlapping ticks (cron + in-process timer) never run a job twice. */
let ticking = false;
export async function tick(max = 25) {
  if (ticking) return { claimed: 0, ok: 0, failed: 0 };
  ticking = true;
  try { return await tickOnce(max); } finally { ticking = false; }
}
async function tickOnce(max: number) {
  await refreshDueSendingEngines();
  // A job "running" for 10+ minutes lost its worker. It gets another try only while it has tries left, so a job that kills the process cannot loop forever.
  await run("UPDATE jobs SET status=IF(attempts >= max_attempts, 'failed', 'pending'), last_error=IF(attempts >= max_attempts, 'Stopped: the worker running it went away', last_error), lock_id=NULL WHERE status='running' AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)");
  const lock = randomToken(8);
  await run(`UPDATE jobs SET status='running', lock_id=?, locked_at=UTC_TIMESTAMP(), attempts=attempts+1 WHERE status='pending' AND run_at <= UTC_TIMESTAMP()
    AND (type NOT IN (?) OR workspace_id IS NULL OR ${emailWorkReady("jobs.workspace_id")}) ORDER BY ${PRIORITY_SQL}, run_at LIMIT ?`, [lock, EMAIL_JOB_TYPES, max]);
  const jobs = await q("SELECT * FROM jobs WHERE lock_id=? AND status='running'", [lock]);
  let ok = 0, failed = 0;
  for (const job of jobs) {
    try {
      if (job.workspace_id && job.type !== "message.send" && EMAIL_JOB_TYPES.includes(job.type)) await assertSendingOpen(Number(job.workspace_id));
      await handle(job);
      await run("UPDATE jobs SET status='done', lock_id=NULL, last_error=NULL WHERE id=?", [job.id]);
      ok++;
    } catch (e) {
      if (e instanceof SendingDeferred) {
        // Workspace gate controls the wake-up. Keep run_at due so raising quota
        // or changing hours wakes this queue immediately, without burning retries.
        await run("UPDATE jobs SET status='pending',lock_id=NULL,attempts=GREATEST(attempts-1,0),last_error=? WHERE id=?", [e.message, job.id]);
        continue;
      }
      failed++;
      const msg = String((e as Error)?.message ?? e).slice(0, 480);
      if (job.attempts >= job.max_attempts) {
        await run("UPDATE jobs SET status='failed', lock_id=NULL, last_error=? WHERE id=?", [msg, job.id]);
        if (job.type === "message.send") await (await import("./mail")).failMessage(pj<Row>(job.payload, {}).id, msg);
      } else {
        // bounded retries with backoff: 2, 4, 8 minutes
        await run("UPDATE jobs SET status='pending', lock_id=NULL, last_error=?, run_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id=?", [msg, 2 ** job.attempts, job.id]);
      }
    }
  }
  await periodic();
  return { claimed: jobs.length, ok, failed };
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
  await safe("sessions", () => run("DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()"));
  // Old counters and markers (hourly send counts, finished batch-launch markers) are no longer read.
  await safe("limits", () => run("DELETE FROM rate_limits WHERE reset_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 DAY) LIMIT 5000"));
}
