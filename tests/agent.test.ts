import { test } from "node:test";
import assert from "node:assert/strict";
import { draftHtml, hideEmails, mcpReply, ToolError } from "../lib/mcp.ts";
import { bestAudience, emailAdvice } from "../lib/email-advice.ts";

const call = async (body: unknown) => {
  const r = await mcpReply(new Request("http://x.test", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), { name: "t", title: "T", tools: [{ name: "a", description: "", inputSchema: {} }],
    call: async (_n, args) => { if (args.bad) throw new ToolError("Wrong value"); if (args.crash) throw new Error("password=1"); return "fine"; } });
  return r.status === 202 ? null : r.json();
};
test("the agent server answers the MCP calls and never leaks an internal error", async () => {
  assert.equal((await call({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).result.protocolVersion, "2025-06-18");
  assert.equal(await call({ method: "notifications/initialized" }), null);
  assert.equal((await call({ id: 2, method: "tools/list" })).result.tools.length, 1);
  assert.equal((await call({ id: 3, method: "tools/call", params: { name: "a" } })).result.content[0].text, "fine");
  assert.equal((await call({ id: 4, method: "tools/call", params: { name: "toString" } })).error.code, -32602);
  assert.equal((await call({ id: 5, method: "tools/call", params: { name: "a", arguments: { bad: 1 } } })).result.content[0].text, "Wrong value");
  const crash = await call({ id: 6, method: "tools/call", params: { name: "a", arguments: { crash: 1 } } });
  assert.ok(crash.result.isError && !JSON.stringify(crash).includes("password"));
  assert.equal((await call("{")).error.code, -32700);
});
test("addresses are hidden and a draft is plain text", () => {
  assert.equal(hideEmails("550 <a.b+c@x.in>: no mailbox a@y.co.in"), "550 <[address]>: no mailbox [address]");
  assert.equal(draftHtml("Sale today\n\n<script>x</script>"), "<p>Hi {{first_name|there}},</p><p>Sale today</p><p>&lt;script&gt;x&lt;/script&gt;</p><p>Team {{institute}}</p>");
  assert.equal(draftHtml("Hello,\nA\n\nTeam {{institute}}"), "<p>Hello,<br>A</p><p>Team {{institute}}</p>");
});
test("advice: urgent first, rates need 100 emails, quiet when all is well", () => {
  const ok = { sent: 1000, opened: 300, clicked: 50, failed: 10, retry: 0, used: 100, limit: 3000, waiting: 20, halted: false };
  assert.deepEqual(emailAdvice(ok), []);
  assert.deepEqual(emailAdvice({ ...ok, sent: 5, clicked: 0, failed: 5 }), []);
  assert.deepEqual(emailAdvice({ ...ok, failed: 100, clicked: 1, retry: 4, waiting: 2901 }).map((a) => a.key), ["bounce", "quota", "retry", "clicks"]);
  assert.equal(emailAdvice({ ...ok, halted: true })[0].key, "off");
  assert.equal(emailAdvice({ ...ok, limit: 0, waiting: 99999 }).length, 0); // no quota
  const a = (key: string, mailable: number, recent: number) => ({ key, def: { label: key }, mailable, recent });
  assert.equal(bestAudience([a("signup_not_bought", 50, 0), a("cancelled_not_bought", 5, 5), a("demo_not_bought", 5, 1)])?.key, "demo_not_bought");
  assert.equal(bestAudience([]), null);
});
