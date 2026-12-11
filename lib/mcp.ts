import { escapeHtml } from "./pure.ts";
import { readBody } from "./body.ts";

/** A small MCP server: streamable HTTP, JSON replies, no sessions. Used by the public site's server and by each business's AI agent link. */
export type Tool = { name: string; description: string; inputSchema: object; annotations?: object };
type Server = { name: string; title: string; instructions?: string; tools: Tool[]; call: (name: string, args: Record<string, unknown>) => Promise<string>; headers?: Record<string, string> };
/** A refusal the agent should read, such as a wrong argument. */
export class ToolError extends Error {}

export async function mcpReply(req: Request, o: Server): Promise<Response> {
  const headers = { "content-type": "application/json", ...o.headers };
  const reply = (id: unknown, result: unknown) => Response.json({ jsonrpc: "2.0", id, result }, { headers });
  const fail = (id: unknown, code: number, message: string) => Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { headers });
  let m: { id?: unknown; method?: string; params?: { name?: string; arguments?: unknown; protocolVersion?: string } };
  let raw: string;
  try { raw = await readBody(req, 64_000); } catch { return fail(null, -32600, "Request too large"); }
  try { m = JSON.parse(raw); } catch { return fail(null, -32700, "Parse error"); }
  if (!m || Array.isArray(m) || typeof m.method !== "string") return fail(null, -32600, "Invalid request");
  if (m.id === undefined) return new Response(null, { status: 202, headers }); // notification
  switch (m.method) {
    case "initialize": return reply(m.id, { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: o.name, title: o.title, version: "1.0.0" }, ...(o.instructions ? { instructions: o.instructions } : {}) });
    case "ping": return reply(m.id, {});
    case "tools/list": return reply(m.id, { tools: o.tools });
    case "tools/call": {
      const name = m.params?.name, a = m.params?.arguments;
      if (!o.tools.some((t) => t.name === name)) return fail(m.id, -32602, "Unknown tool");
      try {
        return reply(m.id, { content: [{ type: "text", text: await o.call(name!, a && typeof a === "object" && !Array.isArray(a) ? (a as Record<string, unknown>) : {}) }] });
      } catch (e) {
        if (!(e instanceof ToolError)) console.error(`[mcp ${name}]`, e);
        return reply(m.id, { isError: true, content: [{ type: "text", text: e instanceof ToolError ? e.message : "This did not work. Try again in a minute." }] });
      }
    }
    default: return fail(m.id, -32601, "Method not found");
  }
}

/** Mail servers quote the student's address in their refusals. */
export const hideEmails = (s: string) => s.replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+/g, "[address]");
/** Plain text from the agent becomes paragraphs; anything that looks like HTML is shown as text. */
export function draftHtml(message: string) {
  const parts = message.trim().split(/\n\s*\n/).map((p) => escapeHtml(p.trim()).replace(/\n/g, "<br>"));
  if (!/^(hi|hello|dear|namaste)\b/i.test(parts[0])) parts.unshift("Hi {{first_name|there}},");
  if (!message.includes("{{institute}}")) parts.push("Team {{institute}}");
  return parts.map((p) => `<p>${p}</p>`).join("");
}
