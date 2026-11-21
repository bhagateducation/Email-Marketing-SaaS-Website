import { markdownFor } from "@/lib/agent";
import { PRODUCT } from "@/components/ui";

// A small read-only MCP server (streamable HTTP, JSON replies, no sessions) that lets AI agents read the public site.
const NONE = { type: "object", properties: {}, additionalProperties: false };
const TOOLS = [
  { name: "get_overview", description: `What ${PRODUCT} does, its plans and page links`, inputSchema: NONE, path: "/" },
  { name: "get_pricing", description: "Plans and prices, with what each plan includes", inputSchema: NONE, path: "/pricing" },
  { name: "get_faqs", description: "Frequently asked questions and answers", inputSchema: NONE, path: "/faq" },
  { name: "get_contact", description: "How to contact the team", inputSchema: NONE, path: "/contact" },
];
const H = { "content-type": "application/json", "access-control-allow-origin": "*" };
const reply = (id: unknown, result: unknown) => Response.json({ jsonrpc: "2.0", id, result }, { headers: H });
const fail = (id: unknown, code: number, message: string) => Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { headers: H });

export async function POST(req: Request) {
  let m: { id?: unknown; method?: string; params?: { name?: string; protocolVersion?: string } };
  try { m = await req.json(); } catch { return fail(null, -32700, "Parse error"); }
  if (!m || Array.isArray(m) || typeof m.method !== "string") return fail(null, -32600, "Invalid request");
  if (m.id === undefined) return new Response(null, { status: 202, headers: H }); // notification
  switch (m.method) {
    case "initialize": return reply(m.id, { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: PRODUCT.toLowerCase(), title: PRODUCT, version: "1.0.0" } });
    case "ping": return reply(m.id, {});
    case "tools/list": return reply(m.id, { tools: TOOLS.map(({ path: _p, ...t }) => t) });
    case "tools/call": {
      const t = TOOLS.find((x) => x.name === m.params?.name);
      if (!t) return fail(m.id, -32602, "Unknown tool");
      return reply(m.id, { content: [{ type: "text", text: (await markdownFor(t.path)) ?? "" }] });
    }
    default: return fail(m.id, -32601, "Method not found");
  }
}

export const GET = () => new Response("This MCP endpoint accepts POST requests.", { status: 405, headers: { allow: "POST, OPTIONS" } });
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...H, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type, mcp-protocol-version, accept" } });
