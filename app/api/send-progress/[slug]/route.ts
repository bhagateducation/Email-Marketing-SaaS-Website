import { wsCtx } from "@/lib/auth";
import { sendProgress, type Tab, type View } from "@/app/actions/progress";

const TABS: Tab[] = ["next", "hold", "sent", "failed", "skipped"];
const noStore = { "cache-control": "no-store, private" };

/**
 * The live sending report (the same JSON as the sendProgress server action), for the progress panel to poll with a plain GET.
 * Server actions run one at a time per page, so polling through one made the person's own clicks wait behind it.
 * Same guard as the action: a member of this business with campaigns.manage. The list on screen comes as ?key=&tab=&q=&page=.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const ctx = await wsCtx(slug); // not a member: sign-in page or not found
  if (!ctx.can("campaigns.manage")) return Response.json({ error: "You do not have permission to see this." }, { status: 403, headers: noStore });
  const sp = new URL(req.url).searchParams, key = sp.get("key"), tab = sp.get("tab") as Tab;
  const view: View | undefined = key && TABS.includes(tab) ? { key, tab, q: sp.get("q") ?? "", page: Number(sp.get("page")) || 1 } : undefined;
  return Response.json(await sendProgress(slug, view), { headers: noStore });
}
