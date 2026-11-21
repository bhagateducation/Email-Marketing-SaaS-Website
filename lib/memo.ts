// Short in-memory cache for heavy dashboard reads. shortcut: per server process, 60 s; move to a daily summary table if one institute outgrows it.
const store = new Map<string, { at: number; v: unknown }>();
export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  const v = await fn();
  store.set(key, { at: Date.now(), v });
  if (store.size > 200) for (const [k, x] of store) if (Date.now() - x.at > ttlMs) store.delete(k);
  return v;
}
