import { audit, wsCtx } from "@/lib/auth";
import { archiveKey } from "@/lib/cloud-archive";
import { r2Get, r2Ready } from "@/lib/r2";

// Downloads a year that was saved to cloud storage (compressed CSV; Excel opens it after unzipping). The file is always looked up under this
// workspace's own folder, so one client can never reach another's archive. Needs settings.manage, always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("settings.manage")) return new Response("You do not have permission to download archives.", { status: 403 });
  const sp = new URL(req.url).searchParams, kind = sp.get("kind"), year = Number(sp.get("year"));
  if ((kind !== "emails" && kind !== "events") || !Number.isInteger(year) || year < 2000 || year > 2100) return new Response("Choose what to download and a year.", { status: 400 });
  if (!r2Ready()) return new Response("Cloud storage is not connected.", { status: 503 });
  const f = await r2Get(archiveKey(ctx.ws.id, kind, year)).catch(() => undefined);
  if (f === undefined) return new Response("Cloud storage is busy. Try again in a moment.", { status: 502, headers: { "cache-control": "no-store" } });
  if (!f) return new Response("This year is not saved in cloud storage.", { status: 404, headers: { "cache-control": "no-store" } });
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: ctx.ws.id, action: "storage.cloud_archive_downloaded", reason: ctx.support?.reason, meta: { kind, year } });
  return new Response(f.body, { headers: { "content-type": "application/gzip", "content-disposition": `attachment; filename="${kind}-${ctx.ws.slug}-${year}.csv.gz"`, ...(f.size ? { "content-length": String(f.size) } : {}), "cache-control": "no-store" } });
}
