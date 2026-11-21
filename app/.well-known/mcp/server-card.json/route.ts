import { APP_URL } from "@/lib/billing";
import { PRODUCT } from "@/components/ui";

// MCP Server Card: tells agents this site has a read-only MCP server and where it is.
export function GET() {
  const url = `${APP_URL()}/api/mcp`;
  return Response.json({
    name: PRODUCT.toLowerCase(), title: PRODUCT, version: "1.0.0",
    description: `Read-only access to the public pages of ${PRODUCT}: overview, pricing, FAQs and contact details.`,
    protocolVersion: "2025-06-18",
    serverInfo: { name: PRODUCT.toLowerCase(), title: PRODUCT, version: "1.0.0" },
    transport: { type: "streamable-http", endpoint: url }, endpoint: url,
    capabilities: { tools: { listChanged: false } },
    tools: ["get_overview", "get_pricing", "get_faqs", "get_contact"],
    documentationUrl: `${APP_URL()}/llms.txt`,
  }, { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } });
}
