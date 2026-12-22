import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { r2Config, r2Delete, r2Get, r2Head, r2List, r2Missing, r2Put, r2PutStream, r2Ready, r2Reason, r2Test } from "../lib/r2.ts";
import { startMockR2, useMock } from "./mock-r2.ts";

const text = async (s: ReadableStream<Uint8Array>) => new Response(s).text();

test("cloud storage settings: all four are needed, the address is built from the account id, and credentials never go over plain http", () => {
  const ok = { R2_ACCOUNT_ID: "a".repeat(32), R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "my-bucket" } as NodeJS.ProcessEnv;
  assert.equal(r2Config(ok)?.endpoint, `https://${"a".repeat(32)}.r2.cloudflarestorage.com`);
  assert.equal(r2Config({ ...ok, R2_BUCKET: "" }), null);
  assert.equal(r2Config({ ...ok, R2_BUCKET: "Bad Bucket!" }), null);
  assert.equal(r2Config({ ...ok, R2_ACCOUNT_ID: "short" }), null, "an account id that is not 32 hex characters is not accepted");
  assert.equal(r2Config({ ...ok, R2_ENDPOINT: "http://evil.example.com" }), null);
  assert.equal(r2Config({ ...ok, R2_ENDPOINT: "http://127.0.0.1:9000/" })?.endpoint, "http://127.0.0.1:9000");
  assert.deepEqual(r2Missing({ R2_BUCKET: "b" } as NodeJS.ProcessEnv), ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]);
});

test("cloud storage: write, read, details, list and delete a file; a missing file is null, not an error", async () => {
  const m = await startMockR2();
  try {
    useMock(m);
    assert.ok(r2Ready());
    await r2Put("assets/abc", Buffer.from("hello"), "image/png", "public, max-age=1");
    assert.equal((await r2Head("assets/abc"))?.size, 5);
    const got = await r2Get("assets/abc");
    assert.equal(got?.type, "image/png");
    assert.equal(await text(got!.body), "hello");
    assert.deepEqual((await r2List("assets/")).map((o) => o.key), ["assets/abc"]);
    assert.deepEqual(await r2List("other/"), []);
    await r2Delete("assets/abc");
    assert.equal(await r2Head("assets/abc"), null);
    assert.equal(await r2Get("assets/abc"), null);
  } finally { useMock(null); await m.close(); }
});

test("cloud storage: a 20 MB stream is uploaded in parts and comes back identical", async () => {
  const m = await startMockR2();
  try {
    useMock(m);
    const big = randomBytes(20 * 1024 * 1024 + 123);
    const size = await r2PutStream("archives/w1/test.bin", Readable.from([big.subarray(0, 7_000_000), big.subarray(7_000_000)]), "application/octet-stream", { rows: "9" });
    assert.equal(size, big.length);
    assert.ok(m.calls.some((c) => /partNumber=2/.test(c)), "went up as several parts");
    const back = Buffer.from(await new Response((await r2Get("archives/w1/test.bin"))!.body).arrayBuffer());
    assert.equal(createHash("sha256").update(back).digest("hex"), createHash("sha256").update(big).digest("hex"));
  } finally { useMock(null); await m.close(); }
});

test("the connection test passes with the right settings and says what is wrong for each common mistake", async () => {
  const m = await startMockR2();
  try {
    useMock(m);
    const t = await r2Test();
    assert.equal(t.ok, true);
    assert.equal(m.objects.size, 0, "the test file is removed again");
    process.env.R2_BUCKET = "other-bucket";
    const b = await r2Test(); assert.equal(b.ok, false); assert.match((b as { error: string }).error, /bucket/i);
    process.env.R2_BUCKET = m.bucket; process.env.R2_ACCESS_KEY_ID = "WRONG";
    const k = await r2Test(); assert.equal(k.ok, false); assert.match((k as { error: string }).error, /Access Key ID/);
    process.env.R2_ACCESS_KEY_ID = m.key; m.mode = "fail";
    const f = await r2Test(); assert.equal(f.ok, false);
    assert.ok(!(f as { error: string }).error.includes(m.secret), "an error never shows the secret key");
  } finally { useMock(null); await m.close(); }
  assert.equal((await r2Test()).ok, false, "not connected: the test fails cleanly");
  assert.match(r2Reason({ name: "SignatureDoesNotMatch" }), /Secret Access Key/);
});
