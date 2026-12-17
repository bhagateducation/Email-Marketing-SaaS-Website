// Short in-memory cache for heavy dashboard reads. shortcut: per server process; move to a daily summary table if one institute outgrows it.
// Holds the promise, so requests that arrive while the first one is still reading wait for it instead of running the same query again.
const store = new Map<string, { at: number; keep: number; v: Promise<unknown>; next?: Promise<unknown> }>();
/** Under `ttlMs` old: served as is. Up to `staleMs` old: served at once and read again in the background. */
export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>, staleMs = ttlMs): Promise<T> {
  const hit = store.get(key), age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttlMs) return hit.v as Promise<T>;
  if (hit && age < staleMs) {
    hit.next ??= fn().then((r) => { if (store.get(key) === hit) store.set(key, { at: Date.now(), keep: staleMs, v: Promise.resolve(r) }); })
      .catch((e) => { hit.next = undefined; console.error("[memo] refresh", e); });
    return hit.v as Promise<T>;
  }
  const v = fn(), mine = { at: Date.now(), keep: staleMs, v };
  store.set(key, mine);
  v.catch(() => { if (store.get(key) === mine) store.delete(key); }); // a failed read is tried again next time
  if (store.size > 200) for (const [k, x] of store) if (Date.now() - x.at > x.keep) store.delete(k);
  return v;
}
/** Forget matching entries, so a change shows at once; a refresh still running for them is thrown away. */
export const forget = (prefix: string) => { for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k); };
/** A time inside a cache key, to the minute: periods that end "now" would otherwise get a new key on every request. */
export const memoTime = (v: unknown) => (v instanceof Date ? Math.floor(+v / 60_000) : v);

/** Moving date filters include "now" in both the query bindings and the chart window.
 * Round only Date objects in the key, never the values passed to the database. */
export function chartKey(kind: "lc" | "ec", wsId: number, zone: string, where: string, params: unknown[], from: Date, to: Date) {
  return `${kind}|${wsId}|${JSON.stringify([zone, where, params.map(memoTime), memoTime(from), memoTime(to)])}`;
}

/** A user just edited or deleted a student. Drop affected tiles and call suggestions immediately. */
export function forgetStudents(wsId: number) {
  const prefixes = ["lc", "ec", "ck", "dk", "dp", "dc", "ds", "course-performance"].map((name) => `${name}|${wsId}|`);
  store.delete(`dcall|${wsId}`);
  for (const key of store.keys()) if (prefixes.some((prefix) => key.startsWith(prefix))) store.delete(key);
}
