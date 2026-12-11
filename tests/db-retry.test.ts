import { test } from "node:test";
import assert from "node:assert/strict";
const { neverSent } = await import("../lib/db.ts");

test("a socket that failed while writing never reached the server: safe to send again", () => {
  assert.equal(neverSent(Object.assign(new Error("write ECONNRESET"), { code: "ECONNRESET", syscall: "write" })), true);
  assert.equal(neverSent(new Error("Can't add new command when connection is in closed state")), true);
  assert.equal(neverSent(Object.assign(new Error("write EPIPE"), { code: "EPIPE" })), true);
});
test("a reset while reading, or a SQL error, is never retried (the statement may have run)", () => {
  assert.equal(neverSent(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET", syscall: "read" })), false);
  assert.equal(neverSent(Object.assign(new Error("Connection lost"), { code: "PROTOCOL_CONNECTION_LOST" })), false);
  assert.equal(neverSent(Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY" })), false);
});
