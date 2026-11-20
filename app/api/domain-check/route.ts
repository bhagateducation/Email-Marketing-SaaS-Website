// Lets the domain check in Settings confirm a custom domain really reaches this app over HTTPS.
export function GET() {
  return Response.json({ app: "panel" }, { headers: { "cache-control": "no-store" } });
}
