import { test } from "node:test";
import assert from "node:assert/strict";
process.env.APP_SECRET ??= "test-secret-for-sealing-0123456789";
const { openSecret, sealSecret } = await import("../lib/secret-box.ts");

test("webhook secrets are stored sealed and open back to the same value", () => {
  const sealed = sealSecret("abc123secret");
  assert.ok(sealed.startsWith("v2."));
  assert.notEqual(sealed, "abc123secret");
  assert.equal(openSecret(sealed), "abc123secret");
});
test("secrets saved before sealing still work", () => assert.equal(openSecret("plainOldSecret"), "plainOldSecret"));
test("empty stays empty (secret check off)", () => { assert.equal(sealSecret(""), ""); assert.equal(openSecret(""), ""); assert.equal(openSecret(undefined), ""); });
test("a sealed value no key opens is never treated as a valid secret", () => assert.equal(openSecret("v2.AAAA.BBBB.CCCC"), ""));
