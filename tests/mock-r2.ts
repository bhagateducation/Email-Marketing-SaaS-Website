// A tiny S3-compatible server for tests (path-style: /bucket/key). Never used in the app.
// Supports PUT, GET, HEAD, DELETE, list (ListObjectsV2) and multipart upload, and checks that requests are signed with the expected key.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type MockR2 = {
  url: string; bucket: string; key: string; secret: string;
  objects: Map<string, { body: Buffer; type: string; meta: Record<string, string> }>;
  calls: string[];
  /** "fail" makes every request return 500; "truncate" stores only half of every upload (to prove a bad copy is caught). */
  mode: "ok" | "fail" | "truncate";
  /** When set, that many more requests succeed and every one after them fails (a connection that drops part way). */
  failAfter?: number;
  close: () => Promise<void>;
};

const body = (req: IncomingMessage) => new Promise<Buffer>((res, rej) => { const c: Buffer[] = []; req.on("data", (d) => c.push(d)); req.on("end", () => res(Buffer.concat(c))); req.on("error", rej); });
// The SDK may send aws-chunked bodies; strip the chunk framing back to raw bytes.
function unchunk(b: Buffer, req: IncomingMessage) {
  const enc = String(req.headers["content-encoding"] ?? ""), sha = String(req.headers["x-amz-content-sha256"] ?? "");
  if (!/aws-chunked/.test(enc) && !/STREAMING/.test(sha)) return b;
  const out: Buffer[] = []; let i = 0;
  while (i < b.length) {
    const eol = b.indexOf("\r\n", i); if (eol < 0) break;
    const size = parseInt(b.subarray(i, eol).toString().split(";")[0], 16);
    if (!Number.isFinite(size) || size === 0) break;
    out.push(b.subarray(eol + 2, eol + 2 + size)); i = eol + 2 + size + 2;
  }
  return Buffer.concat(out);
}
const xml = (res: ServerResponse, status: number, inner: string) => { res.writeHead(status, { "content-type": "application/xml" }); res.end(`<?xml version="1.0" encoding="UTF-8"?>${inner}`); };
const err = (res: ServerResponse, status: number, code: string) => xml(res, status, `<Error><Code>${code}</Code><Message>${code}</Message></Error>`);

export async function startMockR2(opts: { bucket?: string; key?: string; secret?: string } = {}): Promise<MockR2> {
  const m: MockR2 = { url: "", bucket: opts.bucket ?? "test-bucket", key: opts.key ?? "AKIATESTKEY", secret: opts.secret ?? "testsecret", objects: new Map(), calls: [], mode: "ok", close: async () => {} };
  const uploads = new Map<string, { key: string; type: string; meta: Record<string, string>; parts: Map<number, Buffer> }>();
  const server = createServer(async (req, res) => {
    try {
      const u = new URL(req.url ?? "/", "http://x"), parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const bucket = parts[0], key = parts.slice(1).join("/");
      m.calls.push(`${req.method} ${u.pathname}${u.search}`);
      const auth = String(req.headers.authorization ?? "");
      if (m.failAfter !== undefined) { if (m.failAfter <= 0) return err(res, 500, "InternalError"); m.failAfter--; }
      if (m.mode === "fail") return err(res, 500, "InternalError");
      if (!/^AWS4-HMAC-SHA256 /.test(auth)) return err(res, 403, "AccessDenied");
      if (!auth.includes(`Credential=${m.key}/`)) return err(res, 403, "InvalidAccessKeyId");
      if (bucket !== m.bucket) return err(res, 404, "NoSuchBucket");
      const meta: Record<string, string> = {};
      for (const [h, v] of Object.entries(req.headers)) if (h.startsWith("x-amz-meta-")) meta[h.slice(11)] = String(v);
      const type = String(req.headers["content-type"] ?? "application/octet-stream");
      if (req.method === "GET" && !key) {
        const prefix = u.searchParams.get("prefix") ?? "";
        const list = [...m.objects].filter(([k]) => k.startsWith(prefix));
        return xml(res, 200, `<ListBucketResult><Name>${bucket}</Name><KeyCount>${list.length}</KeyCount><IsTruncated>false</IsTruncated>${list.map(([k, o]) => `<Contents><Key>${k}</Key><LastModified>2026-12-22T10:00:00.000Z</LastModified><Size>${o.body.length}</Size></Contents>`).join("")}</ListBucketResult>`);
      }
      if (req.method === "POST" && u.searchParams.has("uploads")) {
        const id = `up${uploads.size + 1}`; uploads.set(id, { key, type, meta, parts: new Map() });
        return xml(res, 200, `<InitiateMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${key}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
      }
      if (req.method === "PUT" && u.searchParams.has("partNumber")) {
        const up = uploads.get(String(u.searchParams.get("uploadId"))); if (!up) return err(res, 404, "NoSuchUpload");
        up.parts.set(Number(u.searchParams.get("partNumber")), unchunk(await body(req), req));
        res.writeHead(200, { etag: `"part${u.searchParams.get("partNumber")}"` }); return void res.end();
      }
      if (req.method === "POST" && u.searchParams.has("uploadId")) {
        await body(req);
        const id = String(u.searchParams.get("uploadId")), up = uploads.get(id); if (!up) return err(res, 404, "NoSuchUpload");
        let all = Buffer.concat([...up.parts.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v));
        if (m.mode === "truncate") all = all.subarray(0, Math.floor(all.length / 2));
        m.objects.set(up.key, { body: all, type: up.type, meta: up.meta }); uploads.delete(id);
        return xml(res, 200, `<CompleteMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${key}</Key><ETag>"done"</ETag></CompleteMultipartUploadResult>`);
      }
      if (req.method === "PUT") {
        let b = unchunk(await body(req), req);
        if (m.mode === "truncate") b = b.subarray(0, Math.floor(b.length / 2));
        m.objects.set(key, { body: b, type, meta }); res.writeHead(200, { etag: '"x"' }); return void res.end();
      }
      if (req.method === "GET" || req.method === "HEAD") {
        const o = m.objects.get(key); if (!o) return err(res, 404, "NoSuchKey");
        res.writeHead(200, { "content-type": o.type, "content-length": String(o.body.length), "last-modified": new Date("2026-12-22T10:00:00Z").toUTCString(), ...Object.fromEntries(Object.entries(o.meta).map(([k, v]) => [`x-amz-meta-${k}`, v])) });
        return void res.end(req.method === "GET" ? o.body : undefined);
      }
      if (req.method === "DELETE") { m.objects.delete(key); res.writeHead(204); return void res.end(); }
      err(res, 400, "BadRequest");
    } catch (e) { err(res, 500, `InternalError ${(e as Error).message}`); }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  m.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  m.close = () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); });
  return m;
}

/** Points the app's R2 settings at a mock (or clears them). */
export function useMock(m: MockR2 | null) {
  for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_ENDPOINT"]) delete process.env[k];
  if (!m) return;
  Object.assign(process.env, { R2_ENDPOINT: m.url, R2_ACCESS_KEY_ID: m.key, R2_SECRET_ACCESS_KEY: m.secret, R2_BUCKET: m.bucket });
}
