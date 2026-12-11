import { test } from "node:test";
import assert from "node:assert/strict";
import { readBody, TooLarge } from "../lib/body.ts";

const chunked = (parts: string[]) => new Request("http://x/", { method: "POST", body: new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }), duplex: "half" } as RequestInit);

test("reads a normal body", async () => {
  assert.equal(await readBody(new Request("http://x/", { method: "POST", body: "hello" }), 10), "hello");
  assert.equal(await readBody(chunked(["ab", "c"]), 10), "abc");
});
test("stops at the limit even when no Content-Length was sent (chunked)", async () => {
  await assert.rejects(readBody(chunked(["x".repeat(6), "y".repeat(6)]), 10), TooLarge);
});
test("refuses at once when the declared length is too big", async () => {
  await assert.rejects(readBody(new Request("http://x/", { method: "POST", body: "x".repeat(50), headers: { "content-length": "50" } }), 10), TooLarge);
});
test("multi-byte text split across chunks is decoded whole", async () => {
  const b = new TextEncoder().encode("₹500"), r = new Request("http://x/", { method: "POST", body: new ReadableStream({ start(c) { c.enqueue(b.slice(0, 2)); c.enqueue(b.slice(2)); c.close(); } }), duplex: "half" } as RequestInit);
  assert.equal(await readBody(r, 20), "₹500");
});
