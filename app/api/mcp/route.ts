import { markdownFor } from "@/lib/agent";
import { mcpReply } from "@/lib/mcp";
import { PRODUCT } from "@/components/ui";

// A read-only MCP server that lets AI agents read the public site. Each business's own link is /api/mcp/<token>.
const NONE = { type: "object", properties: {}, additionalProperties: false };
const TOOLS = [
  { name: "get_overview", description: `What ${PRODUCT} does, its plans and page links`, inputSchema: NONE, path: "/" },
  { name: "get_pricing", description: "Plans and prices, with what each plan includes", inputSchema: NONE, path: "/pricing" },
  { name: "get_faqs", description: "Frequently asked questions and answers", inputSchema: NONE, path: "/faq" },
  { name: "get_contact", description: "How to contact the team", inputSchema: NONE, path: "/contact" },
];
const CORS = { "access-control-allow-origin": "*" };

export const POST = (req: Request) => mcpReply(req, {
  name: PRODUCT.toLowerCase(), title: PRODUCT, headers: CORS, tools: TOOLS.map(({ path: _p, ...t }) => t),
  call: async (name) => (await markdownFor(TOOLS.find((t) => t.name === name)!.path)) ?? "",
});
export const GET = () => new Response("This MCP endpoint accepts POST requests.", { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type, mcp-protocol-version, accept" } });
