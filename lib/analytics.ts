import { q, pj } from "./db";
import { appxStats, normalize, parseBody, parseWhen, type EventRow } from "./appx-map";
import { appxRange } from "./appx-range";
import { guessCategory } from "./insights";
import type { WsCtx } from "./auth";

type Loaded = Awaited<ReturnType<typeof compute>>;
const CACHE = new Map<string, { at: number; val: Loaded }>();
const TTL = 60_000;
/** Drop a workspace's cached analytics, e.g. after ad spend or a goal changes. */
export const clearAnalyticsCache = (wsId: number) => { for (const k of CACHE.keys()) if (k.startsWith(`${wsId}|`)) CACHE.delete(k); };

/**
 * Everything the analytics and growth pages need. Cached per workspace and filter for a minute, so switching tabs is instant;
 * new webhooks show up within that minute.
 */
export async function loadAnalytics(ctx: WsCtx, sp: Record<string, string>) {
  const key = `${ctx.ws.id}|${ctx.ws.timezone}|${ctx.ws.goals ?? ""}|${["days", "from", "to", "course", "category"].map((k) => sp[k] ?? "").join("|")}`;
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.val;
  const val = await compute(ctx, sp);
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value!);
  CACHE.set(key, { at: Date.now(), val });
  return val;
}

async function compute(ctx: WsCtx, sp: Record<string, string>) {
  const wsId = ctx.ws.id, tz = ctx.ws.timezone;
  const range = appxRange(sp, tz);
  const span = +range.to - +range.from, prevFrom = new Date(+range.from - span);
  // Category per course: Appx sends it with "course published"; courses created from it keep it in the description.
  const categoryOf: Record<string, string> = {};
  for (const r of await q("SELECT name, description FROM courses WHERE workspace_id=?", [wsId])) {
    const m = String(r.description ?? "").match(/^Category:\s*(.+)$/m);
    if (m) categoryOf[String(r.name).toLowerCase()] = m[1].trim();
  }
  for (const r of await q("SELECT payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND event='course-published' ORDER BY id DESC LIMIT 2000", [wsId])) {
    const d = normalize(parseBody(r.payload || ""));
    if (d.course && d.category) categoryOf[d.course.toLowerCase()] ??= d.category;
  }
  const allCourses = (await q("SELECT name FROM courses WHERE workspace_id=?", [wsId])).map((r) => String(r.name));
  for (const c of allCourses) { const g = guessCategory(c); if (g) categoryOf[c.toLowerCase()] ??= g; }
  const opt = { course: sp.course || "", category: sp.category || "", tz, categoryOf, guess: guessCategory };
  // shortcut: aggregates in memory over at most 100k events (this range plus the previous one); move to SQL rollups if an institute outgrows that.
  const all = (await q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN ('processed','logged') AND created_at >= ? AND created_at < ? ORDER BY id LIMIT 100000", [wsId, prevFrom, range.to])) as EventRow[];
  const cur = all.filter((r) => new Date(r.created_at) >= range.from), prev = all.filter((r) => new Date(r.created_at) < range.from);
  const s = appxStats(cur, opt), p = appxStats(prev, opt);

  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const spend = await q("SELECT id, spent_on, channel, course, amount, leads, note FROM ad_spend WHERE workspace_id=? AND spent_on >= ? AND spent_on <= ? ORDER BY spent_on DESC, id DESC LIMIT 500", [wsId, day(range.from), day(new Date(+range.to - 1))]);
  const spendTotal = spend.reduce((a, r) => a + Number(r.amount), 0);
  const prevSpend = Number((await q("SELECT COALESCE(SUM(amount),0) t FROM ad_spend WHERE workspace_id=? AND spent_on >= ? AND spent_on < ?", [wsId, day(prevFrom), day(range.from)]))[0]?.t ?? 0);

  // This calendar month in the institute's zone, for the revenue goal.
  const now = new Date(), today = day(now), monthStart = `${today.slice(0, 7)}-01`;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate(), dayOfMonth = Number(today.slice(8, 10));
  const monthRows = (await q("SELECT event, created_at, payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND event IN ('purchase','refund') AND status IN ('processed','logged') AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 32 DAY) ORDER BY id", [wsId])) as EventRow[];
  const month = appxStats(monthRows, { tz, categoryOf, guess: guessCategory }).months.find((x) => x.label === today.slice(0, 7));
  const goals = pj<{ monthly?: number }>(ctx.ws.goals, {});
  const courses = (await q("SELECT name FROM courses WHERE workspace_id=? ORDER BY name", [wsId])).map((r) => r.name as string);
  const categories = [...new Set(Object.values(categoryOf))].sort();
  // Renewals due: the latest access expiry per student and course (a renewal replaces the older one), ending in the next 30 days.
  const latest = new Map<string, { email: string; name: string; phone: string; course: string; amount: number; expires: Date }>();
  for (const r of await q("SELECT payload FROM inbound_events WHERE workspace_id=? AND source='appx' AND event='purchase' AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 800 DAY) ORDER BY id LIMIT 60000", [wsId])) {
    const d = normalize(parseBody(r.payload || "")), exp = parseWhen(d.expiry);
    if (d.email && exp) latest.set(`${d.email}|${d.course}`, { email: d.email, name: d.name, phone: d.phone, course: d.course, amount: d.amount, expires: exp });
  }
  const soon = Date.now() + 30 * 864e5;
  const renewals = [...latest.values()].filter((x) => +x.expires > Date.now() && +x.expires <= soon).sort((a, b) => +a.expires - +b.expires);
  return { renewals, range, s, p, cur, opt, spend, spendTotal, prevSpend, goals, courses, categories, categoryOf, month: { net: month?.net ?? 0, start: monthStart, dayOfMonth, daysInMonth } };
}
