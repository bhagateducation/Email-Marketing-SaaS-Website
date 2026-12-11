import { audit, wsCtx } from "@/lib/auth";
import { csvCell } from "@/lib/csv";
import { ARCHIVE, archiveRows } from "@/lib/retention";

// One year of the email log or app events as a CSV download, streamed a page at a time so a year with millions of rows
// never sits in memory. Workspace-scoped, needs settings.manage, always audited.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug);
  if (!ctx.can("settings.manage")) return new Response("You do not have permission to download archives.", { status: 403 });
  const sp = new URL(req.url).searchParams, kind = sp.get("kind"), year = Number(sp.get("year"));
  if ((kind !== "emails" && kind !== "events") || !Number.isInteger(year) || year < 2000 || year > 2100) return new Response("Choose what to download and a year.", { status: 400 });
  const a = ARCHIVE[kind], wsId = ctx.ws.id;
  await audit({ actor: ctx.user.id, type: ctx.support ? "platform" : "user", ws: wsId, action: "storage.archive_downloaded", reason: ctx.support?.reason, meta: { kind, year } });
  const enc = new TextEncoder(), cell = (v: unknown) => csvCell(v instanceof Date ? v.toISOString() : v);
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      try {
        c.enqueue(enc.encode("﻿" + a.cols.join(",") + "\r\n"));
        for await (const rows of archiveRows(wsId, kind, year)) c.enqueue(enc.encode(rows.map((r) => a.cols.map((k) => cell(r[k])).join(",")).join("\r\n") + "\r\n"));
        c.close();
      } catch (e) { c.error(e); }
    },
  });
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${kind}-${ctx.ws.slug}-${year}.csv"`, "cache-control": "no-store" } });
}
