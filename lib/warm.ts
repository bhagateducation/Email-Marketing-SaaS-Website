import { q } from "./db";
import { hotReads } from "./hot-leads";
import { settled } from "./memo";
import { overview } from "./overview";
import { spanOf } from "./range";

/**
 * A restart or a deploy empties the numbers kept in memory. This counts the dashboard and Hot leads again before anyone opens
 * them, most opened first and one read at a time, so it never crowds out a visitor. Someone who opens a page meanwhile waits
 * for the read already running instead of starting a second one. Runs at start-up only when WARM_ON_START=1 (lib/boot.ts).
 * shortcut: the first 3 businesses whose app sent something in the last day, as in warmReports.
 */
export async function warmPages() {
  const busy = await q("SELECT id, timezone FROM workspaces w WHERE EXISTS (SELECT 1 FROM inbound_events e WHERE e.workspace_id=w.id AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) ORDER BY w.id LIMIT 3");
  const step = async (read: () => Promise<unknown>) => { await read().catch((e) => console.error("[warm]", e)); await settled(); };
  for (const ws of busy) {
    const id = Number(ws.id), tz = String(ws.timezone);
    for (const range of ["today", "7", "30", "yesterday"]) {
      const { chartFrom: _, ...reads } = overview(id, tz, spanOf({ range }, tz)!);
      for (const read of Object.values(reads)) await step(read);
      if (range !== "today") continue;
      const hot = (view?: string) => hotReads(id, { view }, "", spanOf({ range: "today" }, tz)!.from);
      for (const read of [hot().tiles, hot().list, hot().courses, hot("all").list]) await step(read);
    }
  }
}
