// Old data and uploaded images moved to cloud storage (R2), so they stop taking space in the hosting database.
//  - a past year of the email log or app events is written as one compressed CSV, streamed a page at a time (never held in memory);
//  - images already saved in the database are moved over a batch at a time, each one checked in R2 before it is removed here.
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { q, run } from "./db";
import { csvCell } from "./csv";
import { ARCHIVE, archiveRows, yearCounts } from "./retention";
import { r2Delete, r2Get, r2Head, r2List, r2Put, r2PutStream } from "./r2";

export type ArchiveKind = "emails" | "events";
const g = globalThis as typeof globalThis & { __cloudBusy?: Set<string> };
const busy = (g.__cloudBusy ??= new Set<string>());

/** One workspace's own folder in the bucket: a client's archive can only ever be reached through that client's id. */
export const archiveKey = (wsId: number, kind: ArchiveKind, year: number) => `archives/w${Math.trunc(wsId)}/${kind}-${Math.trunc(year)}.csv.gz`;
const archivePrefix = (wsId: number) => `archives/w${Math.trunc(wsId)}/`;

/** The CSV of one year, as text chunks (same columns and cleaning as the download button). */
export async function* archiveCsv(wsId: number, kind: ArchiveKind, year: number, count?: { rows: number }) {
  const a = ARCHIVE[kind];
  const cell = (v: unknown) => csvCell(v instanceof Date ? v.toISOString() : v);
  yield "\ufeff" + a.cols.join(",") + "\r\n";
  for await (const page of archiveRows(wsId, kind, year)) {
    if (count) count.rows += page.length;
    yield page.map((r) => a.cols.map((k) => cell(r[k])).join(",")).join("\r\n") + "\r\n";
  }
}

/** Saves one past year to cloud storage. Safe to run again: the file is replaced. Returns how many rows and how many bytes were stored. */
export async function archiveYearToCloud(wsId: number, kind: ArchiveKind, year: number): Promise<{ rows: number; bytes: number }> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("Choose a valid year.");
  const key = archiveKey(wsId, kind, year);
  if (busy.has(key)) throw new Error("This year is already being saved. Wait for it to finish.");
  busy.add(key);
  try {
    const count = { rows: 0 };
    // The row count lives in a tiny companion file written last. Removing the old one first means a save that stops half way never looks complete.
    await r2Delete(`${key}.rows`);
    const gz = createGzip({ level: 6 });
    // pipeline() tears the gzip stream down if the database read fails, so the upload fails instead of storing half a year as if it were whole.
    const feed = pipeline(Readable.from(archiveCsv(wsId, kind, year, count)), gz);
    const stored = r2PutStream(key, gz, "application/gzip", { kind, year: String(year) });
    const [, bytes] = await Promise.all([feed, stored]);
    await r2Put(`${key}.rows`, String(count.rows), "text/plain");
    return { rows: count.rows, bytes };
  } finally { busy.delete(key); }
}

export type CloudArchive = { kind: ArchiveKind; year: number; size: number; at: Date | null };
/** The years of this workspace already saved in cloud storage. */
export async function cloudArchives(wsId: number): Promise<CloudArchive[]> {
  const out: CloudArchive[] = [];
  for (const o of await r2List(archivePrefix(wsId))) {
    const m = /\/(emails|events)-(\d{4})\.csv\.gz$/.exec(o.key);
    if (m) out.push({ kind: m[1] as ArchiveKind, year: Number(m[2]), size: o.size, at: o.at });
  }
  return out.sort((a, b) => b.year - a.year || a.kind.localeCompare(b.kind));
}

/** True when the saved cloud copy of that year holds every row that exists now (so deleting them here loses nothing). */
export async function cloudCopyCovers(wsId: number, kind: ArchiveKind, year: number): Promise<boolean> {
  const key = archiveKey(wsId, kind, year);
  if (!(await r2Head(key))) return false;
  const f = await r2Get(`${key}.rows`);
  if (!f) return false;
  const saved = Number((await new Response(f.body).text()).trim());
  const now = (await yearCounts(wsId, true)).find((y) => y.year === year);
  const have = kind === "emails" ? now?.emails ?? 0 : now?.events ?? 0;
  return Number.isFinite(saved) && saved >= have;
}

/**
 * Moves images from the database to cloud storage, up to `max` files or `ms` milliseconds per call.
 * Each file is checked in R2 (same size) before its bytes are removed from the database, so a failed upload never loses an image.
 */
export async function moveAssetsToCloud(max = 100, ms = 20_000): Promise<{ moved: number; failed: number; remaining: number; bytes: number; error?: string }> {
  const t0 = Date.now();
  let moved = 0, failed = 0, bytes = 0, error: string | undefined;
  while (moved + failed < max && Date.now() - t0 < ms) {
    const rows = await q("SELECT id, hash, mime, data FROM assets WHERE in_r2=0 AND LENGTH(data) > 0 ORDER BY id LIMIT 10");
    if (!rows.length) break;
    for (const r of rows) {
      if (moved + failed >= max || Date.now() - t0 >= ms) break;
      const data = r.data as Buffer, key = `assets/${r.hash}`;
      try {
        await r2Put(key, data, String(r.mime), "public, max-age=31536000, immutable");
        const head = await r2Head(key);
        if (!head || head.size !== data.length) throw new Error("The uploaded copy does not match the original.");
        // data = '' last: bytes keeps the size so the storage meter still counts the file.
        await run("UPDATE assets SET in_r2=1, bytes=?, data='' WHERE id=? AND in_r2=0", [data.length, r.id]);
        moved++; bytes += data.length;
      } catch (e) {
        failed++; error = e instanceof Error ? e.message : String(e);
        // One failure (wrong key, no permission, offline) would repeat for every file: stop at the first.
        return { moved, failed, remaining: await assetsInDatabase(), bytes, error };
      }
    }
  }
  return { moved, failed, remaining: await assetsInDatabase(), bytes, error };
}

export const assetsInDatabase = async () => Number((await q("SELECT COUNT(*) n FROM assets WHERE in_r2=0 AND LENGTH(data) > 0"))[0]?.n ?? 0);
