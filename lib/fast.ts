import { bump } from "./live";
import { memo } from "./memo";

const took = new Map<string, number>(); // how long each kind of read last took, per business

/**
 * Numbers for a page that must open at once and stay live. The last known answer is served immediately (up to 30 minutes old)
 * while a new one is read; when that differs, the business's live version goes up and every open page redraws by itself.
 * A read is repeated at most every 5 seconds, and a slow one less often (20 times as long as it takes, at most 2 minutes),
 * so a busy day never keeps the database counting. Key: "name|business id|...": forget("name|id|") drops it after a change.
 */
export function fast<T>(key: string, wsId: number, fn: () => Promise<T>) {
  const kind = key.split("|", 2).join("|");
  return memo(key, Math.min(120_000, Math.max(5_000, 20 * (took.get(kind) ?? 0))), async () => {
    const t = Date.now(), r = await fn();
    took.set(kind, Date.now() - t);
    return r;
  }, 30 * 60_000, () => { setTimeout(() => bump(wsId), 3_000).unref?.(); }); // 3 s: a page that is still loading starts listening first
}
