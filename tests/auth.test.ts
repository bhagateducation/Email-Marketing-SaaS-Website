import { test } from "node:test";
import assert from "node:assert/strict";
import { afterResetUrl, passwordProblem, platformFlag, resetKey, resetLinkPath, sessionCookie, tokenKinds, WEAK_PASSWORD } from "../lib/auth-rules.ts";
import { hashPassword, verifyPassword } from "../lib/pure.ts";

const client = tokenKinds(false), owner = tokenKinds(true);

test("owner and client flows never share a token kind", () => {
  const c = Object.values(client), o = Object.values(owner);
  for (const k of o) assert.ok(!c.includes(k as never), `client flow would accept ${k}`);
  for (const k of c) assert.ok(!o.includes(k as never), `owner flow would accept ${k}`);
  assert.deepEqual(client, { link: "reset", code: "reset_code", mfa: "mfa_email", email: "email_change" });
  assert.deepEqual(owner, { link: "owner_reset", code: "owner_reset_code", mfa: "owner_mfa", email: "owner_email_change" });
});

test("a reset code hashes differently per account kind", () => {
  assert.notEqual(resetKey(false, "a@b.in", "123456"), resetKey(true, "a@b.in", "123456"));
  assert.equal(resetKey(true, "a@b.in", "123 456"), resetKey(true, "a@b.in", "123456"));
  assert.notEqual(resetKey(false, "a@b.in", "123456"), resetKey(false, "c@b.in", "123456"));
});

test("password strength", () => {
  for (const pw of ["", "short1", "abcdefghijk", "12345678901"]) assert.equal(passwordProblem(pw), WEAK_PASSWORD, pw);
  assert.equal(passwordProblem("abcdefghi1"), null);
});

test("the current password is recognised as the same password", () => {
  const h = hashPassword("Mypassword1");
  assert.ok(verifyPassword("Mypassword1", h));
  assert.ok(!verifyPassword("Mypassword2", h));
});

test("lookups, cookies and redirects per account kind", () => {
  assert.equal(platformFlag(false), 0);
  assert.equal(platformFlag(true), 1);
  assert.equal(sessionCookie(false), "sid");
  assert.equal(sessionCookie(true), "osid");
  assert.equal(afterResetUrl(false), "/login?reset=1");
  assert.equal(afterResetUrl(true), "/cmsone?reset=1");
  assert.equal(resetLinkPath(false), "/reset/");
  assert.equal(resetLinkPath(true), "/cmsone/reset/");
});
