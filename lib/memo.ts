import type { AnalyticsResult } from "./analytics";

// Short in-memory cache for heavy dashboard reads. shortcut: per server process; move to a daily summary table if one institute outgrows it.
// Holds the promise, so requests that arrive while the first one is still reading wait for it instead of running the same query again.
type Entry = { at: number; keep: number; v: Promise<unknown>; next?: Promise<unknown>; later?: ReturnType<typeof setTimeout> };
// On globalThis: Next loads this file once for pages and once for actions and routes, and forget() from one must reach the other.
type Reports = Map<string, { at: number; val: AnalyticsResult }>;
type Running = Map<string, Promise<AnalyticsResult>>;
const g = globalThis as unknown as { __memo?: Map<string, Entry>; __appxCache?: Reports; __appxRunning?: Running };
export const analyticsCache: Reports = (g.__appxCache ??= new Map());
export const analyticsRunning: Running = (g.__appxRunning ??= new Map());
const store = (g.__memo ??= new Map<string, Entry>());
const plain = (_: string, v: unknown) => (v instanceof Map ? [...v] : v);

/** Small bounded-by-use TTL cache for synchronous lookups such as auth checks. */
export function ttlCache<K, V>(ttlMs: number, now: () => number = Date.now) {
  const values = new Map<K, { expires: number; value: V }>();
  return {
    get(key: K): V | undefined {
      const hit = values.get(key);
      if (!hit) return undefined;
      if (now() >= hit.expires) { values.delete(key); return undefined; }
      return hit.value;
    },
    set(key: K, value: V) { values.set(key, { value, expires: now() + ttlMs }); },
    drop(match: (key: K) => boolean) { for (const key of values.keys()) if (match(key)) values.delete(key); },
  };
}
/**
 * Under `ttlMs` old: served as is. Up to `staleMs` old: served at once and read again in the background; `changed` runs when that brought different data.
 * With `changed`, an answer served while still fresh is also read once more when its time is up: the page may have been redrawn for a change
 * that came just after the count, and nothing else would tell it.
 */
export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>, staleMs = ttlMs, changed?: () => void): Promise<T> {
  const hit = store.get(key), age = hit ? Date.now() - hit.at : Infinity;
  const again = (old: Entry) => {
    if (store.get(key) !== old) return; // forgotten or replaced meanwhile
    old.next ??= fn().then(async (r) => {
      if (store.get(key) !== old) return;
      store.set(key, { at: Date.now(), keep: staleMs, v: Promise.resolve(r) });
      if (changed && JSON.stringify(r, plain) !== JSON.stringify(await old.v, plain)) changed();
    })
      .catch((e) => { old.next = undefined; console.error("[memo] refresh", e); });
  };
  if (hit && age < ttlMs) {
    if (changed && !hit.later) (hit.later = setTimeout(() => again(hit), ttlMs - age)).unref?.();
    return hit.v as Promise<T>;
  }
  if (hit && age < staleMs) { again(hit); return hit.v as Promise<T>; }
  const v = fn(), mine = { at: Date.now(), keep: staleMs, v };
  store.set(key, mine);
  v.catch(() => { if (store.get(key) === mine) store.delete(key); }); // a failed read is tried again next time
  if (store.size > 200) for (const [k, x] of store) if (Date.now() - x.at > x.keep) store.delete(k);
  return v;
}
/** Resolves when no background refresh is running, so work that fills the cache can go one step at a time. */
export const settled = () => Promise.all([...store.values()].map((e) => e.next)).then(() => {});
/** Forget matching entries, so a change shows at once; a refresh still running for them is thrown away. */
export const forget = (prefix: string) => { for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k); };
/** Event log deletion changes both historical and recent integration totals. */
export function forgetIntegrationEvents(wsId: number) {
  forget(`integration-archive|${wsId}|`);
  forget(`integration-events|${wsId}|`);
}
/** A time inside a cache key, to the minute. A period that ends now is "now" whatever the minute, so its numbers are found again instead of being counted from nothing every minute. */
export const memoTime = (v: unknown) => (v instanceof Date ? (Math.abs(Date.now() - +v) < 60_000 ? "now" : Math.floor(+v / 60_000)) : v);

/** Moving date filters include "now" in both the query bindings and the chart window.
 * Round only Date objects in the key, never the values passed to the database. */
export function chartKey(kind: "lc" | "ec", wsId: number, zone: string, where: string, params: unknown[], from: Date, to: Date) {
  return `${kind}|${wsId}|${JSON.stringify([zone, where, params.map(memoTime), memoTime(from), memoTime(to)])}`;
}

/** Invalidate prewarmed reports and any recounts still running in the same process. */
export function forgetReports(wsId: number) {
  for (const cache of [analyticsCache, analyticsRunning]) {
    for (const key of cache.keys()) if (key.startsWith(`${wsId}|`)) cache.delete(key);
  }
  forget(`month-net|${wsId}|`);
  forget(`renew|${wsId}|`);
}

/** A user just edited or deleted a student. Drop affected tiles and call suggestions immediately. */
export function forgetStudents(wsId: number) {
  forgetReports(wsId);
  const prefixes = ["lc", "ec", "ck", "aud", "ov", "hot", "course-performance", "er"].map((name) => `${name}|${wsId}|`);
  store.delete(`dcall|${wsId}`);
  for (const key of store.keys()) if (prefixes.some((prefix) => key.startsWith(prefix))) store.delete(key);
}
