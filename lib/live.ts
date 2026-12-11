import { pool, q, run } from "./db";

/**
 * Live updates. When a business's data changes (an app event, a new student, an email sent, opened or clicked, an
 * enrollment), its version goes up by one; open pages ask for the version every few seconds and refresh only when it moved.
 *
 * Writes are coalesced: at most one per business per second, plus one at the end of a burst so the last change is never
 * missed. A campaign of thousands of emails therefore costs about one tiny write a second, not one per email. The write
 * goes straight to the pool (never inside the caller's transaction) and never throws into the caller.
 */
const WINDOW = 1000, DELAY = 250;
const state = new Map<number, { last: number; timer: ReturnType<typeof setTimeout> | null }>();

function write(wsId: number) {
  run("INSERT INTO live_ver (workspace_id, v) VALUES (?, 1) ON DUPLICATE KEY UPDATE v = v + 1", [wsId], pool()).catch((e) => console.error("[live] bump", (e as Error).message));
}

export function bump(wsId: number | null | undefined) {
  const id = Number(wsId);
  if (!Number.isInteger(id) || id <= 0) return;
  const now = Date.now(), s = state.get(id) ?? { last: 0, timer: null };
  state.set(id, s);
  if (s.timer) return; // a write is already planned: it covers this change too
  // A short delay even for the first change: the caller's transaction commits first, so a page that refreshes on this
  // version always finds the new data.
  s.timer = setTimeout(() => { s.timer = null; s.last = Date.now(); write(id); }, Math.max(DELAY, WINDOW - (now - s.last)));
  s.timer.unref?.();
}

/** The current version for one business (0 before its first change). One primary-key read. */
export async function liveVersion(wsId: number) {
  return Number((await q("SELECT v FROM live_ver WHERE workspace_id=?", [wsId]))[0]?.v ?? 0);
}
