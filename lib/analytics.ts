import { bucketsOf } from "./range";
import { q, pj } from "./db";
import { appxStats, normalize, parseBody, parseWhen, type EventRow } from "./appx-map";
import { appxRange } from "./appx-range";
import { guessCategory } from "./insights";
import { courseKind } from "./pure.ts";
import type { WsCtx } from "./auth";
import { eventPages as eventRows } from "./event-pages";
import { memo } from "./memo";
import { salesDays } from "./sales-days";

type Loaded = Awaited<ReturnType<typeof compute>>;
const CACHE = new Map<string, { at: number; val: Loaded }>();
const RUNNING = new Map<string, Promise<Loaded>>();
const FRESH = 60_000, STALE = 30 * 60_000;
/** Drop a workspace's cached analytics, e.g. after ad spend or a goal changes. `soft` keeps the old numbers on screen
 *  while new ones are worked out in the background (used by the hourly ad sync); a person's own change uses the hard drop. */
export const clearAnalyticsCache = (wsId: number, soft = false) => {
  for (const [k, v] of CACHE) if (k.startsWith(`${wsId}|`)) { if (soft) v.at = 0; else CACHE.delete(k); }
  for (const k of RUNNING.keys()) if (k.startsWith(`${wsId}|`)) RUNNING.delete(k);
};

/**
 * Everything the analytics and growth pages need, cached per workspace and filter.
 * Under a minute old: served as is. Up to 30 minutes old: served at once and refreshed in the background, so nobody waits
 * for the heavy recount (it reads every app event in the range). Two requests for the same view share one recount.
 */
export async function loadAnalytics(ctx: Pick<WsCtx, "ws">, sp: Record<string, string>, wait = false) {
  // Only these two tabs use renewal details. Never make opening Overview wait
  // for an 800-day purchase scan. The scheduled prewarm also populates this cache.
  const wsId = ctx.ws.id;
  const [report, due] = await Promise.all([
    readAnalytics(ctx, sp, wait),
    wait || sp.tab === "metrics" || sp.tab === "revenue"
      ? memo(`renew|${wsId}`, 600_000, () => renewalsDue(wsId), 1_800_000) : [],
  ]);
  return { ...report, renewals: due.filter((x) => +x.expires > Date.now()) };
}

async function readAnalytics(ctx: Pick<WsCtx, "ws">, sp: Record<string, string>, wait: boolean) {
  const key = `${ctx.ws.id}|${JSON.stringify([ctx.ws.timezone, ctx.ws.goals, sp.days || "1", sp.from || "", sp.to || "", sp.course || "", sp.category || "", sp.kind || ""])}`;
  const hit = CACHE.get(key), age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < FRESH) return hit.val;
  const run = () => {
    let p = RUNNING.get(key);
    if (!p) {
      p = compute(ctx, sp).then((val) => {
        if (RUNNING.get(key) !== p) return val; // a change invalidated this recount before it finished
        if (!CACHE.has(key) && CACHE.size >= 200) CACHE.delete(CACHE.keys().next().value!);
        CACHE.set(key, { at: Date.now(), val });
        return val;
      }).finally(() => { if (RUNNING.get(key) === p) RUNNING.delete(key); });
      RUNNING.set(key, p);
    }
    return p;
  };
  if (hit && age < STALE && !wait) { run().catch((e) => console.error("[analytics] refresh", e)); return hit.val; }
  return run();
}
/** Works out the usual views ahead of time, one after another, for businesses whose app sent something today.
 *  shortcut: the first 3 businesses; store daily totals in a table when more of them are busy. */
export async function warmReports() {
  const { audienceCounts } = await import("./audience-counts");
  for (const ws of await q("SELECT * FROM workspaces w WHERE EXISTS (SELECT 1 FROM inbound_events e WHERE e.workspace_id=w.id AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) ORDER BY w.id LIMIT 3")) {
    for (const days of ["1", "7", "30"]) await loadAnalytics({ ws: ws as WsCtx["ws"] }, { days }, true);
    await audienceCounts(Number(ws.id));
  }
}

async function compute(ctx: Pick<WsCtx, "ws">, sp: Record<string, string>) {
  const wsId = ctx.ws.id, tz = ctx.ws.timezone;
  const range = appxRange(sp, tz);
  const span = +range.to - +range.from, prevFrom = new Date(+range.from - span);
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const first = fmt.format(range.from), last = fmt.format(+range.to - 1);
  // The heavy reads do not depend on each other, so they run side by side.
  const [published, events, monthRows, courseRows, spend, [spendTotals]] = await Promise.all([
    q("SELECT payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND event='course-published' ORDER BY id DESC LIMIT 2000", [wsId]),
    eventRows("SELECT id, event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND status IN ('processed','logged') AND created_at >= ? AND created_at < ? ", [wsId, prevFrom, range.to]) as Promise<EventRow[]>,
    eventRows("SELECT id,event,created_at,payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND event IN ('purchase','refund') AND status IN ('processed','logged') AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 32 DAY)", [wsId]) as Promise<EventRow[]>,
    q("SELECT name, description, kind FROM courses WHERE workspace_id=? ORDER BY name", [wsId]),
    q("SELECT id, spent_on, channel, course, amount, leads, note FROM ad_spend WHERE workspace_id=? AND spent_on >= ? AND spent_on <= ? ORDER BY spent_on DESC, id DESC LIMIT 500", [wsId, first, last]),
    q(`SELECT COALESCE(SUM(IF(spent_on >= ?, amount, 0)),0) total, COALESCE(SUM(IF(spent_on < ?, amount, 0)),0) prev
       FROM ad_spend WHERE workspace_id=? AND spent_on >= ? AND spent_on <= ?`, [first, first, wsId, fmt.format(prevFrom), last]),
  ]);
  // Category per course: Appx sends it with "course published"; courses created from it keep it in the description.
  const categoryOf: Record<string, string> = {};
  for (const r of courseRows) {
    const m = String(r.description ?? "").match(/^Category:\s*(.+)$/m);
    if (m) categoryOf[String(r.name).toLowerCase()] = m[1].trim();
  }
  for (const r of published) {
    const d = normalize(parseBody(r.payload || ""));
    if (d.course && d.category) categoryOf[d.course.toLowerCase()] ??= d.category;
  }
  const allCourses = courseRows.map((r) => String(r.name));
  const kindByName = new Map(courseRows.map((r) => [String(r.name).toLowerCase(), courseKind(String(r.name), r.kind)]));
  const kindOf = (name: string) => kindByName.get(name.toLowerCase()) ?? courseKind(name);
  for (const c of allCourses) { const g = guessCategory(c); if (g) categoryOf[c.toLowerCase()] ??= g; }
  const opt = { course: sp.course || "", category: sp.category || "", kind: sp.kind || "", kindOf, tz, categoryOf, guess: guessCategory };
  // Read the full selected periods in bounded database pages.
  const cur: EventRow[] = [], prev: EventRow[] = [];
  for (const r of events) (r.created_at >= range.from ? cur : prev).push(r);
  // The trend uses every step of the period, empty ones included, so quiet days (or hours, for one day) show as zero
  // instead of being skipped; one day is shown hour by hour.
  const buckets = bucketsOf(range.from, range.to, tz, 60);
  const s = appxStats(cur, { ...opt, hourly: buckets.hourly }), p = appxStats(prev, { ...opt, hourly: buckets.hourly });
  const bySeries = new Map(s.series.map((x) => [x.label, x]));
  const trend = buckets.keys.map((k, i) => ({ ...(bySeries.get(k) ?? { signups: 0, purchases: 0, revenue: 0, cancelled: 0 }), label: buckets.labels[i] }));

  const spendTotal = Number(spendTotals.total), prevSpend = Number(spendTotals.prev);

  // This calendar month in your business's zone, for the revenue goal.
  const today = fmt.format(new Date()), monthStart = `${today.slice(0, 7)}-01`;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate(), dayOfMonth = Number(today.slice(8, 10));
  let net = 0;
  for (const [day, d] of salesDays(monthRows, tz)) if (day.startsWith(today.slice(0, 7))) net += d.revenue - d.refunded;
  const goals = pj<{ monthly?: number }>(ctx.ws.goals, {});
  const categories = [...new Set(Object.values(categoryOf))].sort();
  // Retain the count for the empty state, not every raw webhook payload for every filter.
  return { range, s, p, trend, per: buckets.per, eventCount: cur.length, opt, spend, spendTotal, prevSpend, goals, courses: allCourses, categories, categoryOf, month: { net, start: monthStart, dayOfMonth, daysInMonth } };
}

/** Renewals due: the latest access expiry per student and course (a renewal replaces the older one), ending in the next 30 days. The same for every filter. */
async function renewalsDue(wsId: number) {
  const latest = new Map<string, { email: string; name: string; phone: string; course: string; amount: number; expires: Date }>();
  for (const r of await eventRows("SELECT id, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook','razorpay') AND event='purchase' AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 800 DAY) ", [wsId])) {
    const d = normalize(parseBody(r.payload || "")), exp = parseWhen(d.expiry);
    if (d.email && exp) latest.set(`${d.email}|${d.course}`, { email: d.email, name: d.name, phone: d.phone, course: d.course, amount: d.amount, expires: exp });
  }
  const soon = Date.now() + 30 * 864e5;
  return [...latest.values()].filter((x) => +x.expires > Date.now() && +x.expires <= soon).sort((a, b) => +a.expires - +b.expires);
}
