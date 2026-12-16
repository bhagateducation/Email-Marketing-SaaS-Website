// Short in-memory cache for heavy dashboard reads. shortcut: per server process; move to a daily summary table if one institute outgrows it.
// Holds the promise, so requests that arrive while the first one is still reading wait for it instead of running the same query again.
// On globalThis: Next can load this file more than once in one process (page, route handler and action bundles), and
// forget() called from an action must reach the copy the page reads.
type MemoEntry = { at: number; keep: number; v: Promise<unknown>; next?: Promise<unknown> };
const store = ((globalThis as unknown as { __memoStore?: Map<string, MemoEntry> }).__memoStore ??= new Map<string, MemoEntry>());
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

/**
 * A small time-limited map: an entry is served for `ms` after it was set, then it is gone. `now` is injectable for tests.
 * Per server process (Hostinger runs one Node process); with several processes each keeps its own copy for at most `ms`.
 */
export function ttlCache<K, V>(ms: number, now: () => number = () => Date.now()) {
  const store = new Map<K, { at: number; v: V }>();
  return {
    get(k: K): V | undefined {
      const hit = store.get(k);
      if (!hit) return undefined;
      if (now() - hit.at >= ms) { store.delete(k); return undefined; }
      return hit.v;
    },
    set(k: K, v: V) {
      store.set(k, { at: now(), v });
      if (store.size > 500) for (const [key, x] of store) if (now() - x.at >= ms) store.delete(key);
    },
    drop(pred: (k: K) => boolean) {
      for (const k of [...store.keys()]) if (pred(k)) store.delete(k);
    },
  };
}
