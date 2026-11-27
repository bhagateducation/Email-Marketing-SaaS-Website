import { test } from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { decrypt, encrypt, onCurrentKey } from "../lib/secret-box.ts";

const withEnv = (cur: string, old: string | undefined, fn: () => void) => {
  const keep = [process.env.APP_SECRET, process.env.APP_SECRET_OLD];
  process.env.APP_SECRET = cur;
  if (old === undefined) delete process.env.APP_SECRET_OLD; else process.env.APP_SECRET_OLD = old;
  try { fn(); } finally { process.env.APP_SECRET = keep[0]; if (keep[1] === undefined) delete process.env.APP_SECRET_OLD; else process.env.APP_SECRET_OLD = keep[1]; }
};
// A value saved by the format before "v2." (key = sha256 of APP_SECRET).
const legacyBlob = (text: string, secret: string) => {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
};

test("stored secrets survive an APP_SECRET change while the old one is in APP_SECRET_OLD", () => {
  let saved = "";
  withEnv("first-secret", undefined, () => { saved = encrypt("mailbox-pässword"); assert.ok(onCurrentKey(saved)); });
  withEnv("second-secret", "first-secret", () => {
    assert.equal(decrypt(saved), "mailbox-pässword"); // old key still opens it
    assert.equal(onCurrentKey(saved), false); // so the start-up sweep rewrites it
    const moved = encrypt(decrypt(saved));
    assert.ok(onCurrentKey(moved));
  });
  withEnv("second-secret", undefined, () => assert.throws(() => decrypt(saved))); // without the old key it cannot be read
});

test("values from the older key format still open and count as not yet moved", () => {
  const old = legacyBlob("api-token", "first-secret");
  withEnv("first-secret", undefined, () => { assert.equal(decrypt(old), "api-token"); assert.equal(onCurrentKey(old), false); });
  withEnv("second-secret", " first-secret , ", () => assert.equal(decrypt(old), "api-token")); // spaces and empty entries ignored
});
