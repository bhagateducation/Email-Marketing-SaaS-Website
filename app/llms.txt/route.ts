import { overview } from "@/lib/agent";

// A plain-text summary for AI assistants (llms.txt convention): what the product is and where the public pages are.
export async function GET() {
  return new Response(await overview(), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
