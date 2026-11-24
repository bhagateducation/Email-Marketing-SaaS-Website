import { APP_URL } from "@/lib/billing";

// Public marketing pages are open to search and AI assistants (search=yes, ai-input=yes) but may not be used to train models.
// Signed-in areas and APIs are closed. (Private areas that already send noindex are not listed: listing them advertises them.) A route (not robots.ts) because Next's robots helper cannot emit Content-Signal.
const CLOSED = ["/w/", "/api/", "/app", "/a/", "/t/", "/u/", "/verify/", "/sandbox/", "/account", "/checkout/", "/invite/", "/reset/"];

export function GET() {
  const body = ["User-Agent: *", "Content-Signal: search=yes, ai-input=yes, ai-train=no", "Allow: /", "Allow: /api/mcp", ...CLOSED.map((p) => `Disallow: ${p}`), "", `Sitemap: ${APP_URL()}/sitemap.xml`, ""].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
