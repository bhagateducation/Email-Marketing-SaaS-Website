// Cloudflare R2 (S3-compatible object storage), used so uploaded images and old data archives do not fill the hosting database.
// Connected with four settings in the hosting environment, never stored in the database or shown in the panel:
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET   (optional: R2_ENDPOINT to override the address)
// Without them everything keeps working exactly as before: nothing here is required.
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import type { Readable } from "node:stream";

export type R2Config = { endpoint: string; key: string; secret: string; bucket: string };

/** The connection settings, or null when R2 is not connected (or the settings are not valid). */
export function r2Config(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const t = (v: string | undefined) => (v ?? "").trim();
  const account = t(env.R2_ACCOUNT_ID), key = t(env.R2_ACCESS_KEY_ID), secret = t(env.R2_SECRET_ACCESS_KEY), bucket = t(env.R2_BUCKET);
  const endpoint = (t(env.R2_ENDPOINT) || (/^[0-9a-f]{32}$/i.test(account) ? `https://${account}.r2.cloudflarestorage.com` : "")).replace(/\/+$/, "");
  if (!key || !secret || !endpoint || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  // Credentials only ever travel over https (a plain http address is accepted for a throwaway local test server).
  if (!/^https:\/\//.test(endpoint) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(endpoint)) return null;
  return { endpoint, key, secret, bucket };
}

type Cache = { cfg: R2Config; client: S3Client };
const g = globalThis as typeof globalThis & { __r2?: Cache };

function client(): { cfg: R2Config; s3: S3Client } | null {
  const cfg = r2Config();
  if (!cfg) return null;
  const hit = g.__r2;
  if (hit && hit.cfg.endpoint === cfg.endpoint && hit.cfg.key === cfg.key && hit.cfg.secret === cfg.secret) return { cfg, s3: hit.client };
  const s3 = new S3Client({
    region: "auto", endpoint: cfg.endpoint, forcePathStyle: true, maxAttempts: 3,
    credentials: { accessKeyId: cfg.key, secretAccessKey: cfg.secret },
    // R2 does not accept the newer optional checksums the SDK adds by default.
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });
  g.__r2 = { cfg, client: s3 };
  return { cfg, s3 };
}

export const r2Ready = () => r2Config() !== null;

/** Names of the settings that are still missing, for the setup message. */
export function r2Missing(env: NodeJS.ProcessEnv = process.env): string[] {
  return ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"].filter((k) => !(env[k] ?? "").trim());
}

/** Where the bucket lives, for display (never the keys). */
export const r2Where = () => { const c = r2Config(); return c ? { bucket: c.bucket, host: c.endpoint.replace(/^https?:\/\//, "") } : null; };

function need() {
  const c = client();
  if (!c) throw new Error("Cloud storage (R2) is not connected.");
  return c;
}

/** A readable reason for the errors people actually meet while connecting. */
export function r2Reason(e: unknown): string {
  const x = e as { name?: string; Code?: string; message?: string; $metadata?: { httpStatusCode?: number } };
  const name = x?.name || x?.Code || "";
  const status = x?.$metadata?.httpStatusCode;
  if (name === "NoSuchBucket") return "The bucket name is wrong, or the bucket does not exist in this Cloudflare account.";
  if (name === "InvalidAccessKeyId") return "The Access Key ID is wrong.";
  if (name === "SignatureDoesNotMatch") return "The Secret Access Key is wrong (or was copied with a space).";
  if (name === "AccessDenied" || status === 403) return "The API token has no permission on this bucket. Create it with Object Read & Write for this bucket.";
  if (/ENOTFOUND|EAI_AGAIN/.test(`${x?.message}${name}`)) return "The R2 address cannot be found. Check R2_ACCOUNT_ID.";
  if (/ECONNREFUSED|ETIMEDOUT|ECONNRESET|socket hang up/.test(`${x?.message}`)) return "Cloudflare R2 could not be reached from this server. Try again in a moment.";
  return (x?.message || name || "Unknown error").slice(0, 200);
}

export async function r2Put(key: string, body: Buffer | Uint8Array | string, contentType: string, cache?: string): Promise<void> {
  const { cfg, s3 } = need();
  await s3.send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: cache }));
}

/** Streams a large body (a year of data) up in parts, so it never sits in memory. Returns the stored size. */
export async function r2PutStream(key: string, body: Readable, contentType: string, metadata?: Record<string, string>): Promise<number> {
  const { cfg, s3 } = need();
  const up = new Upload({ client: s3, queueSize: 2, partSize: 8 * 1024 * 1024, leavePartsOnError: false, params: { Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType, Metadata: metadata } });
  await up.done();
  return (await r2Head(key))?.size ?? 0;
}

export type R2Head = { size: number; type: string; meta: Record<string, string>; at: Date | null };
/** Size and details of one stored file, or null when it is not there. */
export async function r2Head(key: string): Promise<R2Head | null> {
  const { cfg, s3 } = need();
  try {
    const r = await s3.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
    return { size: Number(r.ContentLength ?? 0), type: r.ContentType ?? "", meta: r.Metadata ?? {}, at: r.LastModified ?? null };
  } catch (e) {
    if ((e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404 || (e as { name?: string })?.name === "NotFound") return null;
    throw e;
  }
}

/** A stored file as a web stream, or null when it is not there. */
export async function r2Get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number; type: string } | null> {
  const { cfg, s3 } = need();
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
    if (!r.Body) return null;
    return { body: r.Body.transformToWebStream() as ReadableStream<Uint8Array>, size: Number(r.ContentLength ?? 0), type: r.ContentType ?? "application/octet-stream" };
  } catch (e) {
    if ((e as { name?: string })?.name === "NoSuchKey" || (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

export async function r2Delete(key: string): Promise<void> {
  const { cfg, s3 } = need();
  await s3.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
}

/** Files under a prefix (one page of up to 1,000). */
export async function r2List(prefix: string): Promise<{ key: string; size: number; at: Date | null }[]> {
  const { cfg, s3 } = need();
  const r = await s3.send(new ListObjectsV2Command({ Bucket: cfg.bucket, Prefix: prefix, MaxKeys: 1000 }));
  return (r.Contents ?? []).map((o) => ({ key: String(o.Key), size: Number(o.Size ?? 0), at: o.LastModified ?? null }));
}

/** Writes, reads back and deletes a tiny file, so a wrong key, bucket or permission shows up here and not on a customer's upload. */
export async function r2Test(): Promise<{ ok: true; ms: number } | { ok: false; error: string }> {
  const t0 = Date.now();
  try {
    const key = `healthcheck/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`, text = "ok";
    await r2Put(key, text, "text/plain");
    const back = await r2Get(key);
    const got = back ? new TextDecoder().decode(new Uint8Array(await new Response(back.body).arrayBuffer())) : "";
    await r2Delete(key);
    if (got !== text) return { ok: false, error: "The test file was written but could not be read back." };
    return { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: r2Reason(e) };
  }
}
