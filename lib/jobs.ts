import { q, run, one, pj, isDup, type Row } from "./db";
import { randomToken } from "./pure";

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
    case "campaign.send": return (await import("./domain")).sendCampaignChunk(p.id);
    case "workflow.step": return (await import("./domain")).runStep(p.runId);
    case "meta.event": return (await import("./ads")).sendMetaEvent(p);
    default: throw new Error(`Unknown job type ${job.type}`);
  }
}

/** Claims due jobs with a single atomic UPDATE, so overlapping ticks (cron + in-process timer) never run a job twice. */
let ticking = false;
export async function tick(max = 25) {
  if (ticking) return { claimed: 0, ok: 0, failed: 0 };
  ticking = true;
  try { return await tickOnce(max); } finally { ticking = false; }
}
async function tickOnce(max: number) {
  await run("UPDATE jobs SET status='pending', lock_id=NULL WHERE status='running' AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)");
  const lock = randomToken(8);
  await run("UPDATE jobs SET status='running', lock_id=?, locked_at=UTC_TIMESTAMP(), attempts=attempts+1 WHERE status='pending' AND run_at <= UTC_TIMESTAMP() ORDER BY run_at LIMIT ?", [lock, max]);
  const jobs = await q("SELECT * FROM jobs WHERE lock_id=? AND status='running'", [lock]);
  let ok = 0, failed = 0;
  for (const job of jobs) {
    try {
      await handle(job);
      await run("UPDATE jobs SET status='done', lock_id=NULL, last_error=NULL WHERE id=?", [job.id]);
      ok++;
    } catch (e) {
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
  const r = await run(
    `INSERT INTO rate_limits (k, n, reset_at) VALUES ('periodic', 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 55 SECOND))
     ON DUPLICATE KEY UPDATE n = IF(reset_at < UTC_TIMESTAMP(), n + 1, n), reset_at = IF(reset_at < UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 55 SECOND), reset_at)`,
  );
  if (!r.affectedRows) return; // unchanged row: another tick already ran this minute
  const { scheduledScan } = await import("./domain");
  await scheduledScan();
  await (await import("./mail")).rescueSends();
  await (await import("./halt")).haltSweep();
  await (await import("./bounce")).bounceSweep().catch((e) => console.error("[bounces]", e));
  await (await import("./reports")).dailyReports();
  await (await import("./ads")).adsSync();
  const sweep = await one("SELECT n FROM rate_limits WHERE k='periodic'");
  if (sweep && sweep.n % 30 === 1) await (await import("./billing")).billingSweep();
  await run("DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()");
}
