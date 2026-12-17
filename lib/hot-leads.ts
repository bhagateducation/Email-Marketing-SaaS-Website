// The Hot leads list: one filter for the page, its numbers and the CSV download.
import { JOINED_BASE, JOINED_SCORE } from "./domain";
import { CALL_DUE_SQL } from "./call-log";
import { activityOf } from "./scores";
import { courseKey, type Activity } from "./intent";
import { leadKindSql } from "./pure";
import { searchSql } from "./search";

export type HotFilter = { view?: string; min?: string; course?: string; paid?: string; active?: string; sort?: string; q?: string };
export const ACTIVE: [string, string][] = [["1", "Last 24 hours"], ["3", "Last 3 days"], ["7", "Last 7 days"], ["30", "Last 30 days"]];
const PAID = "EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')";
export const minScore = (f: HotFilter) => (f.min === "25" ? 25 : 50);

/** WHERE and ORDER BY for leads l LEFT JOIN lead_scores h. `today` is midnight in the business's time zone. */
export function hotWhere(wsId: number, f: HotFilter, kind: string, today: Date) {
  const min = minScore(f), w = ["l.workspace_id=?"], p: unknown[] = [wsId], find = searchSql((f.q ?? "").trim().slice(0, 100));
  // A student called today stays in "Called today" whatever the call did to the score.
  if (f.view === "called") { w.push("EXISTS (SELECT 1 FROM call_logs k WHERE k.workspace_id=l.workspace_id AND k.lead_id=l.id AND k.created_at >= ?)"); p.push(today); }
  else w.push(`${JOINED_BASE} >= ${min - 20.5} AND ${JOINED_SCORE} >= ${min}`); // emails add at most 20 points
  if (f.view !== "called" && f.view !== "all") w.push(CALL_DUE_SQL);
  if (f.course) { w.push("h.top_course=?"); p.push(f.course.slice(0, 160)); }
  if (f.paid === "no") w.push(`NOT ${PAID}`);
  if (f.paid === "yes") w.push(PAID);
  if (ACTIVE.some(([d]) => d === f.active)) w.push(`h.seen_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${Number(f.active)} DAY)`);
  if (kind) w.push(leadKindSql(kind as never));
  if (find) { w.push(find.sql); p.push(...find.params); }
  // Without any app points a student can score at most 30. For 50+ lists
  // the database can start with the (usually much smaller) set of scored students.
  const from = min === 50 && f.view !== "called" ? SCORED_FROM : HOT_FROM;
  return { from, where: w.join(" AND "), params: p, order: f.sort === "recent" ? "h.seen_at DESC, l.id DESC" : "score DESC, h.seen_at DESC, l.id DESC" };
}
export const HOT_FROM = "leads l LEFT JOIN lead_scores h ON h.workspace_id=l.workspace_id AND h.lead_id=l.id";
export const SCORED_FROM = "lead_scores h JOIN leads l ON h.workspace_id=l.workspace_id AND h.lead_id=l.id";

const WORDS: Record<string, string> = { demo: "Booked or took a demo", test: "Took a test", "test-high": "Scored 70% or more in a test", cancelled: "Left the payment unfinished", contact: "Filled the contact form", hot: "Marked hot by the app" };
export const actionText = (kind: string) => WORDS[kind] ?? kind;
/** "2 videos · 1 demo · payment cancelled": what a student did for the courses they do not have yet. */
export function didText(a: Activity) {
  const has = new Set(a.bought.map(courseKey)), n = (k: string[]) => a.signals.filter((s) => k.includes(s.kind) && !has.has(courseKey(s.course))).length;
  const v = a.videos.filter((x) => !has.has(courseKey(x.course))).length, d = n(["demo"]), t = n(["test", "test-high"]), c = n(["cancelled"]);
  return [c && (c > 1 ? `Payment cancelled ${c} times` : "Payment cancelled"), d && `${d} ${d > 1 ? "demos" : "demo"}`, v && `${v} ${v > 1 ? "videos" : "video"}`, t && `${t} ${t > 1 ? "tests" : "test"}`, n(["contact"]) > 0 && "Contact form"].filter(Boolean).join(" · ");
}
export { activityOf };
/** Number for a wa.me link; a bare 10-digit number is Indian. */
export const waNumber = (phone: string) => phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91");
