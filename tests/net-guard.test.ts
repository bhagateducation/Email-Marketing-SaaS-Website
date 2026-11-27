import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicMailHost, isPrivateIp } from "../lib/net-guard.ts";

test("private, loopback and link-local addresses are refused as mail servers", () => {
  for (const ip of ["127.0.0.1", "10.2.3.4", "172.16.0.1", "172.31.255.255", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1"]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "153.92.0.1", "2a02:4780::1"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("only real public mail server names pass", async () => {
  await assert.rejects(assertPublicMailHost("localhost"), /not a public mail server/);
  await assert.rejects(assertPublicMailHost("127.0.0.1"), /not a public mail server/); // bare addresses are not allowed
  await assert.rejects(assertPublicMailHost("db.internal"), /not a public mail server/);
});
