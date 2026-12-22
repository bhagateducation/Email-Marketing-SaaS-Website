// Storage used per client: uploaded files counted exactly, saved data (students, emails, app events...)
// estimated from MySQL's average row size per table times the client's rows. Worked out for every
// client in one pass and kept for 10 minutes, so meters and limit checks stay cheap.
import { getSetting, q, setSetting } from "./db";
import { fmtMb } from "./fmt";
export { fmtMb };

export type StorageUse = { files: number; fileCount: number; data: number; parts: Record<string, number> };
const MB = 1024 * 1024;
/** Tables that are the platform's records about a client, not the client's own data. */
const SKIP = new Set(["assets", "audit_logs", "invoices", "checkout_sessions", "support_sessions", "subscription_events", "usage_counters", "settings"]);
/** Friendly group names for the breakdown; anything else is "Other data". */
const GROUP: Record<string, string> = { leads: "Students & leads", lead_notes: "Students & leads", enrollments: "Enrollments & sales", messages: "Emails sent", inbound_events: "App events", video_views: "App events", intent_signals: "App events", lead_scores: "Students & leads", call_logs: "Students & leads", call_state: "Students & leads", campaigns: "Campaigns & templates", templates: "Campaigns & templates", pages: "Landing pages" };

type StorageCache = { memo: { at: number; data: Map<number, StorageUse> } | null; pending: Promise<Map<number, StorageUse>> | null };
const state = (globalThis as typeof globalThis & { __storageCache?: StorageCache }).__storageCache ??= { memo: null, pending: null };
const TTL = 10 * 60_000;

async function readStorage(): Promise<Map<number, StorageUse>> {
  const out = new Map<number, StorageUse>();
  const get = (id: number) => { let u = out.get(id); if (!u) out.set(id, (u = { files: 0, fileCount: 0, data: 0, parts: {} })); return u; };
  for (const r of await q("SELECT workspace_id w, COUNT(*) n, COALESCE(SUM(IF(in_r2=1, bytes, LENGTH(data))),0) b FROM assets WHERE workspace_id IS NOT NULL GROUP BY workspace_id")) {
    const u = get(Number(r.w)); u.files = Number(r.b); u.fileCount = Number(r.n); u.parts.Files = Number(r.b);
  }
  const tables = await q(`SELECT c.TABLE_NAME t, GREATEST(COALESCE(t.AVG_ROW_LENGTH,0), 200) avg FROM information_schema.COLUMNS c
    JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME
    WHERE c.TABLE_SCHEMA=DATABASE() AND c.COLUMN_NAME='workspace_id' AND t.TABLE_TYPE='BASE TABLE'`);
  // One network round trip for all table counts on a cold dashboard. Table
  // identifiers only come from the current schema and must pass the allowlist.
  const counted = tables.filter((t) => !SKIP.has(t.t) && /^[a-z0-9_]+$/.test(t.t));
  const counts = counted.map(({ t }, i) => `SELECT ${i} idx, workspace_id w, COUNT(*) n FROM \`${t}\` WHERE workspace_id IS NOT NULL GROUP BY workspace_id`);
  const rows = counts.length ? await q(counts.join(" UNION ALL ")) : [];
  for (const r of rows) {
    const t = counted[Number(r.idx)];
    const u = get(Number(r.w)), b = Number(r.n) * Number(t.avg), g = GROUP[t.t] ?? "Other data";
    u.data += b; u.parts[g] = (u.parts[g] ?? 0) + b;
  }
  return out;
}

/** Share the expensive database-wide count across concurrent requests and bundles. */
export async function storageAll(fresh = false): Promise<Map<number, StorageUse>> {
  if (!fresh && state.memo && Date.now() - state.memo.at < TTL) return state.memo.data;
  if (!state.pending) {
    state.pending = readStorage().then(data => { state.memo = { at: Date.now(), data }; return data; })
      .finally(() => { state.pending = null; });
  }
  return state.pending;
}

/** A render can use the last snapshot without waiting for the full database count. */
export function storageSnapshot(wsId: number) {
  const hit = state.memo;
  return { data: hit ? hit.data.get(wsId) ?? { files: 0, fileCount: 0, data: 0, parts: {} } : null,
    stale: !hit || Date.now() - hit.at >= TTL };
}

export const storageOf = async (wsId: number, fresh = false) => (await storageAll(fresh)).get(wsId) ?? { files: 0, fileCount: 0, data: 0, parts: {} };
/** Used storage in MB, rounded up so a nearly full client is never shown as under. */
export const usedMb = (u: StorageUse) => Math.ceil((u.files + u.data) / MB);
/** Counts a new upload straight away, so two uploads in the same 10 minutes both count. */
export function addFileBytes(wsId: number, bytes: number) {
  const u = state.memo?.data.get(wsId);
  if (u) { u.files += bytes; u.fileCount++; u.parts.Files = (u.parts.Files ?? 0) + bytes; }
}

/** Per-client storage set by the owner, in MB (UNLIMITED for no limit). null = follow the plan. */
export const storageOverride = (wsId: number) => getSetting<number | null>(`storage_mb:${wsId}`, null);
export const setStorageOverride = (wsId: number, mb: number | null) => setSetting(`storage_mb:${wsId}`, mb);

export const fmtBytes = (b: number) => (b < MB ? `${Math.max(1, Math.round(b / 1024))} KB` : fmtMb(b / MB));
