// Short in-memory cache for heavy dashboard reads. shortcut: per server process, 60 s; move to a daily summary table if one institute outgrows it.
// Holds the promise, so requests that arrive while the first one is still reading wait for it instead of running the same query again.
const store = new Map<string, { at: number; v: Promise<unknown> }>();
export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as Promise<T>;
  const v = fn(), mine = { at: Date.now(), v };
  store.set(key, mine);
  v.catch(() => { if (store.get(key) === mine) store.delete(key); }); // a failed read is tried again next time
  if (store.size > 200) for (const [k, x] of store) if (Date.now() - x.at > ttlMs) store.delete(k);
  return v;
}
/** A time inside a cache key, to the minute: periods that end "now" would otherwise get a new key on every request. */
export const memoTime = (v: unknown) => (v instanceof Date ? Math.floor(+v / 60_000) : v);
