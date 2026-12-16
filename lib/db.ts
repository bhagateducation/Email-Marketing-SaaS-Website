import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from "mysql2/promise";
import { AsyncLocalStorage } from "node:async_hooks";
import { forget } from "./memo.ts";

const g = globalThis as unknown as { __pool?: Pool; __writeHooks?: Map<string, (table: string) => void> };
const transactionConnection = new AsyncLocalStorage<PoolConnection>();
const connection = () => transactionConnection.getStore() ?? pool();

export function pool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__pool = mysql.createPool({ uri: url, connectionLimit: Math.min(64, Math.max(4, Number(process.env.DB_POOL) || 12)), enableKeepAlive: true, maxIdle: 2, idleTimeout: 60000, timezone: "Z", charset: "utf8mb4", dateStrings: false, decimalNumbers: true });
    // created_at defaults (CURRENT_TIMESTAMP) must be UTC like the UTC_TIMESTAMP() every query compares them with, whatever zone the DB server runs in.
    g.__pool.pool.on("connection", (c) => { c.query("SET time_zone = '+00:00'"); });
  }
  return g.__pool;
}

type Q = Pool | PoolConnection;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

/**
 * The database server (or the host's network) can close an idle pooled connection, and after a restart or a deploy
 * several at once. The pool then hands out a socket that is already dead and the query fails with ECONNRESET or
 * "connection is in closed state". When the statement provably never reached the server (the socket failed while
 * writing, or was already closed), it is sent once more on a fresh connection, so a visitor or a webhook never sees
 * the error. Inside a transaction nothing is retried: the transaction's connection itself is gone and the caller must fail.
 */
export function neverSent(e: unknown) {
  const x = e as { code?: string; syscall?: string; message?: string; fatal?: boolean };
  return (x?.code === "ECONNRESET" && x.syscall === "write") || x?.code === "EPIPE" || /closed state/i.test(String(x?.message ?? ""));
}
// Development only: DB_FAKE_LATENCY_MS adds a delay before every query, to feel a remote database (Hostinger MySQL) on a local one.
// Never set it in production.
const fakeLatency = Number(process.env.DB_FAKE_LATENCY_MS) || 0;

/**
 * Writes to the tables behind sign-in and workspace access (lib/auth.ts keeps a 15-second copy of them) are reported here,
 * so the copy is dropped at once whatever code made the change. Inside a transaction they are reported again after commit,
 * so a request that read the old row meanwhile cannot keep it.
 */
const WATCHED = /^\s*(?:UPDATE|DELETE\s+FROM|INSERT\s+(?:IGNORE\s+)?INTO|REPLACE\s+INTO)\s+`?(workspaces|memberships|permission_groups|support_sessions)\b/i;
// On globalThis like the pool: Next can load this file more than once (pages, route handlers), and a write seen by any copy must reach every listener.
const writeHooks = (g.__writeHooks ??= new Map());
const wroteInTx = new WeakSet<PoolConnection>();
/** Registers (or replaces, by name) a listener for writes to the watched tables. */
export function onWatchedWrite(name: string, fn: (table: string) => void) { writeHooks.set(name, fn); }
function reportWrite(table: string) { for (const fn of writeHooks.values()) { try { fn(table); } catch (e) { console.error("[db] write hook", e); } } }
export const watchedTable = (sql: string) => WATCHED.exec(sql)?.[1]?.toLowerCase() ?? null;

async function send(sql: string, params: unknown[], c: Q) {
  if (fakeLatency > 0) await new Promise((r) => setTimeout(r, fakeLatency));
  const table = watchedTable(sql);
  let out;
  try {
    out = (await c.query(sql, params))[0];
  } catch (e) {
    if (c !== g.__pool || !neverSent(e)) throw e; // a transaction's connection, or an error after the server got it
    console.warn("[db] connection was closed, sending again:", (e as Error).message);
    out = (await pool().query(sql, params))[0];
  }
  if (table) { reportWrite(table); if (c !== g.__pool) wroteInTx.add(c as PoolConnection); }
  return out;
}
export async function q<T = Row>(sql: string, params: unknown[] = [], c: Q = connection()): Promise<T[]> {
  return (await send(sql, params, c)) as T[];
}
export const one = async <T = Row>(sql: string, params: unknown[] = [], c: Q = connection()) => (await q<T>(sql, params, c))[0] ?? null;
export async function run(sql: string, params: unknown[] = [], c: Q = connection()) {
  return (await send(sql, params, c)) as ResultSetHeader;
}
export async function tx<T>(fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  const existing = transactionConnection.getStore();
  if (existing) return fn(existing);
  let c = await pool().getConnection();
  // A pooled connection the server already closed fails on BEGIN, before anything ran: take a fresh one once.
  try { await c.beginTransaction(); } catch (e) {
    c.destroy();
    if (!neverSent(e)) throw e;
    c = await pool().getConnection();
    await c.beginTransaction();
  }
  try {
    const out = await transactionConnection.run(c, () => fn(c));
    await c.commit();
    if (wroteInTx.has(c)) { wroteInTx.delete(c); reportWrite("commit"); }
    return out;
  } catch (e) {
    wroteInTx.delete(c);
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
// JSON columns are LONGTEXT, so they always arrive as strings.
export function pj<T>(v: unknown, fallback: T): T {
  if (v == null || v === "") return fallback;
  if (typeof v !== "string") return v as T;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}
export const isDup = (e: unknown) => (e as { code?: string })?.code === "ER_DUP_ENTRY";

export async function getSetting<T>(k: string, fallback: T): Promise<T> {
  const r = await one("SELECT v FROM settings WHERE k=?", [k]);
  return r ? pj(r.v, fallback) : fallback;
}
export const setSetting = async (k: string, v: unknown) => {
  const r = await run("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, JSON.stringify(v)]);
  if (k === "brand" || k === "seo") forget(ROOT_META_KEY); // the site-wide title and icon show the change at once
  return r;
};
/** memo() key of the root layout's brand + SEO read (app/layout.tsx). */
export const ROOT_META_KEY = "root:meta";

export type PlatformBrand = { name: string; logo: string; icon: string; company: string; email: string; phone: string; address: string; website: string; profiles: string };
/** The owner's brand from Site settings; the name falls back to NEXT_PUBLIC_PRODUCT_NAME. Never throws. */
export async function platformBrand(): Promise<PlatformBrand> {
  const b = await getSetting<Partial<PlatformBrand>>("brand", {}).catch(() => ({} as Partial<PlatformBrand>));
  return { name: b.name || process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow", logo: b.logo ?? "", icon: b.icon ?? "", company: b.company ?? "", email: b.email ?? "", phone: b.phone ?? "", address: b.address ?? "", website: b.website ?? "", profiles: b.profiles ?? "" };
}

const WS_JSON = ["mailprefs", "integration", "ads", "sender", "brand", "automail"] as const;
/**
 * Changes one JSON settings column of a workspace without losing a change saved at the same moment by someone else (a background sync,
 * another tab): the write only lands if the column still holds what was read; otherwise it reads again and re-applies `change` (up to 6 tries).
 */
export async function updateWsJson<T extends Record<string, unknown>>(wsId: number, col: (typeof WS_JSON)[number], change: (cur: T) => T | void): Promise<T> {
  if (!WS_JSON.includes(col)) throw new Error(`Not a settings column: ${col}`);
  for (let i = 0; i < 6; i++) {
    const raw = ((await one(`SELECT ${col} v FROM workspaces WHERE id=?`, [wsId]))?.v ?? null) as string | null;
    // Strict: unreadable saved JSON is never treated as empty, or this save would write over (and lose) everything stored there.
    const cur = readJsonStrict<T>(raw, col), next = change(cur) ?? cur;
    if ((await run(`UPDATE workspaces SET ${col}=? WHERE id=? AND ${col} <=> ?`, [JSON.stringify(next), wsId, raw])).affectedRows) return next;
  }
  throw new Error(`Could not save ${col}: it kept changing. Try again.`);
}

/** Parses a stored JSON object for a write. Empty means {}; anything unreadable or not an object stops the write with a clear error. */
export function readJsonStrict<T extends Record<string, unknown>>(raw: unknown, what = "settings"): T {
  if (raw == null || raw === "") return {} as T;
  let v: unknown;
  try { v = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { v = undefined; }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`Saved ${what} could not be read, so nothing was changed. Ask support to check this workspace's ${what}.`);
  return v as T;
}
