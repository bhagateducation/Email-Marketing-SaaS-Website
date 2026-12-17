import { wsCtx } from "@/lib/auth";
import { isTab } from "@/lib/monitor";
import { loadMonitor } from "@/lib/monitor-db";

const noStore = { "cache-control": "no-store, private" };

/**
 * The Live Monitor feed for the page to poll every 15 s: GET ?event=<tab>&after=<id> gives the newest 50 webhooks of that tab
 * after that id, and today's count per tab. Members with leads.view only (the page's own guard); phones and emails are
 * masked for anyone without leads.export.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug); // not a member: sign-in page or not found
  if (!ctx.can("leads.view")) return Response.json({ error: "You do not have permission to see this." }, { status: 403, headers: noStore });
  const sp = new URL(req.url).searchParams, ev = sp.get("event");
  const tab = isTab(ev) ? ev : "signup";
  const data = await loadMonitor(ctx.ws, tab, { after: Number(sp.get("after")) || 0, canExport: ctx.can("leads.export") });
  return Response.json(data, { headers: noStore });
}
