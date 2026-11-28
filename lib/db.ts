import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from "mysql2/promise";

const g = globalThis as unknown as { __pool?: Pool };

export function pool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__pool = mysql.createPool({ uri: url, connectionLimit: 8, enableKeepAlive: true, maxIdle: 2, idleTimeout: 60000, timezone: "Z", charset: "utf8mb4", dateStrings: false, decimalNumbers: true });
    // created_at defaults (CURRENT_TIMESTAMP) must be UTC like the UTC_TIMESTAMP() every query compares them with, whatever zone the DB server runs in.
    g.__pool.pool.on("connection", (c) => { c.query("SET time_zone = '+00:00'"); });
  }
  return g.__pool;
}

type Q = Pool | PoolConnection;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export async function q<T = Row>(sql: string, params: unknown[] = [], c: Q = pool()): Promise<T[]> {
  const [rows] = await c.query(sql, params);
  return rows as T[];
}
export const one = async <T = Row>(sql: string, params: unknown[] = [], c: Q = pool()) => (await q<T>(sql, params, c))[0] ?? null;
export async function run(sql: string, params: unknown[] = [], c: Q = pool()) {
  const [r] = await c.query(sql, params);
  return r as ResultSetHeader;
}
export async function tx<T>(fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  const c = await pool().getConnection();
  try {
    await c.beginTransaction();
    const out = await fn(c);
    await c.commit();
    return out;
  } catch (e) {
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
export const setSetting = (k: string, v: unknown) =>
  run("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, JSON.stringify(v)]);

export type PlatformBrand = { name: string; logo: string; icon: string; company: string; email: string; phone: string; address: string; website: string; profiles: string };
/** The owner's brand from Site settings; the name falls back to NEXT_PUBLIC_PRODUCT_NAME. Never throws. */
export async function platformBrand(): Promise<PlatformBrand> {
  const b = await getSetting<Partial<PlatformBrand>>("brand", {}).catch(() => ({} as Partial<PlatformBrand>));
  return { name: b.name || process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow", logo: b.logo ?? "", icon: b.icon ?? "", company: b.company ?? "", email: b.email ?? "", phone: b.phone ?? "", address: b.address ?? "", website: b.website ?? "", profiles: b.profiles ?? "" };
}
