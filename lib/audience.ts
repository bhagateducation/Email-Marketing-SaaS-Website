import { z } from "zod";
import { kindSql, zonedToUtc } from "./pure.ts";
import { searchSql } from "./search.ts";

export const ACTIONS = {
  demo: "Demo request", video: "Watched a video", cancelled: "Cancelled checkout", test: "Took a test",
  contact: "Website contact", purchase: "Purchased", signup: "Signed up",
};
const choices = z.enum(["", "demo", "video", "cancelled", "test", "contact", "purchase", "signup"]);
const either = z.enum(["", "yes", "no"]);
const filters = z.strictObject({
  did: choices, without: choices, course: z.string().regex(/^(?:[1-9]\d{0,14})?$/), q: z.string().max(120),
  min: z.string().regex(/^(?:[1-9]|10)$/), range: z.enum(["today", "3", "7", "14", "30", "90", "custom"]),
  from: z.string(), to: z.string(), claim: either, joined: either, answered: either, owners: z.enum(["", "1"]),
});
const schema = z.strictObject({
  version: z.literal(1), filters, scope: z.enum(["", "course", "test", "digital", "other"]),
  tz: z.string().min(1).max(60).refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }),
}).refine(({ filters: f }) => {
  if (f.range !== "custom") return !f.from && !f.to;
  const valid = (s: string) => /^[1-9]\d{3}-\d\d-\d\d$/.test(s) && s < "9999-12-31" && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  return valid(f.from) && valid(f.to) && f.from <= f.to;
});
export type AudienceRule = z.infer<typeof schema>;

export function audienceRule(sp: Record<string, string | undefined>, scope: string, tz: string) {
  const f = Object.fromEntries(Object.keys(filters.shape).map((k) => [k, sp[k] ?? ""]));
  f.range ||= "7";
  f.min ||= "1";
  if (f.range !== "custom") f.from = f.to = "";
  return schema.safeParse({ version: 1, filters: f, scope, tz }).data;
}

export function readAudience(json: string) {
  try { return schema.safeParse(JSON.parse(json)).data; } catch { return undefined; }
}

/** Compatibility for the segment action: retain the canonical rule in JSON while exposing its selected course ID. */
export function parseAudience(input: unknown): AudienceRule & { readonly courseId: number | null } {
  let rule: AudienceRule | undefined;
  try { rule = schema.safeParse(typeof input === "string" ? JSON.parse(input) : input).data; } catch { /* use a safe default */ }
  rule ??= audienceRule({}, "", "UTC")!;
  Object.defineProperty(rule, "courseId", { value: rule.filters.course ? Number(rule.filters.course) : null, enumerable: false });
  return rule as AudienceRule & { readonly courseId: number | null };
}

export function activityWindow(rule: AudienceRule, now: Date) {
  const { filters: f, tz } = rule;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const midnight = (d: string) => zonedToUtc(`${d}T00:00`, tz)!;
  const start = f.range === "custom" ? f.from : shift(day, 1 - (f.range === "today" ? 1 : Number(f.range)));
  // Convert the next calendar midnight separately to also cover 23/25 hour days.
  return { from: midnight(start), to: f.range === "custom" ? midnight(shift(f.to, 1)) : now };
}

/**
 * One row per student. Restrict each index scan to the workspace and time window,
 * then aggregate before joining contacts, claims or calls so none multiply the count.
 * AppX intent counts one signal per course, kind and UTC day. Videos count distinct
 * lessons by last view, never a lifetime view count attributed to the selected week.
 */
export function audienceQuery(wsId: number, rule: AudienceRule, now = new Date(), pageIds?: number[]) {
  const f = rule.filters, { from, to } = activityWindow(rule, now);
  const events: string[] = [], compact: string[] = [], params: unknown[] = [];
  const wanted = (k: string) => !f.did || f.did === k || f.without === k;
  // Ranking and totals need no labels. Keep course strings out of the UNION's
  // temporary table unless there is a course filter. For the detail pass, push
  // the 50 ids into every branch before GROUP_CONCAT sorts a student's history.
  const add = (alias: string, at: string, action: string, courses: string, source: string, extra: unknown[] = [], compactSource = source) => {
    const only = pageIds ? pageIds.length ? ` AND ${alias}.lead_id IN (?)` : " AND FALSE" : "";
    const names = `, ${courses}, ${action} action_key`;
    const select = (columns: string, table: string) => `SELECT ${alias}.lead_id${columns}, ${at} happened FROM ${table}${only}`;
    events.push(select(names, source));
    compact.push(f.course || rule.scope ? select(names, source) : select(f.without ? `, ${action} action_key` : "", compactSource));
    params.push(wsId, from, to, ...extra);
    if (pageIds?.length) params.push(pageIds);
  };
  const kinds = ["test", "cancelled", "demo", "contact"].filter(wanted);
  if (kinds.length) {
    if (kinds.includes("test")) kinds.push("test-high");
    add("s", "s.at", "IF(s.kind='test-high','test',s.kind)", "NULL course_id, s.course",
      "intent_signals s WHERE s.workspace_id=? AND s.at>=? AND s.at<? AND s.kind IN (?)", [kinds]);
  }
  if (wanted("video")) {
    const condition = "WHERE v.workspace_id=? AND v.last_at>=? AND v.last_at<?";
    add("v", "v.last_at", "'video'", "v.course_id, COALESCE(c.name,v.course) course",
      `video_views v LEFT JOIN courses c ON c.workspace_id=v.workspace_id AND c.id=v.course_id ${condition}`, [], `video_views v ${condition}`);
  }
  if (wanted("purchase")) add("e", "e.created_at", "'purchase'", "e.course_id, c.name course",
    `enrollments e JOIN courses c ON c.workspace_id=e.workspace_id AND c.id=e.course_id
    WHERE e.workspace_id=? AND e.created_at>=? AND e.created_at<? AND e.status='active'`);
  if (wanted("signup")) {
    const condition = "WHERE i.workspace_id=? AND i.created_at>=? AND i.created_at<? AND i.source='appx' AND i.event='signup' AND i.status IN ('processed','logged')";
    add("i", "i.created_at", "'signup'", "a.course_id, COALESCE(c.name,'') course",
      `inbound_events i JOIN leads a ON a.workspace_id=i.workspace_id AND a.id=i.lead_id
       LEFT JOIN courses c ON c.id=a.course_id AND c.workspace_id=i.workspace_id ${condition}`, [], `inbound_events i ${condition}`);
  }

  let course = "";
  if (f.course || rule.scope) {
    // Signals may have only a name. Prefer IDs whenever present so two products with the same name stay distinct.
    const match = `FROM courses pc WHERE pc.workspace_id=?${f.course ? " AND pc.id=?" : ""}${rule.scope ? ` AND ${kindSql("pc")}=?` : ""}`;
    course = `WHERE (ev.course_id IN (SELECT pc.id ${match}) OR (ev.course_id IS NULL AND ev.course IN (SELECT pc.name ${match})))`;
    const values = [wsId, ...(f.course ? [Number(f.course)] : []), ...(rule.scope ? [rule.scope] : [])];
    params.push(...values, ...values);
  }
  // With an exclusion, matching groups contain zero excluded actions. The union only
  // reads the two requested kinds, so every surviving row is a positive match.
  // Summary and campaign queries don't need the ordered course or action labels.
  const details = `, MAX(ev.happened) last_seen, COUNT(*) hits,
    GROUP_CONCAT(DISTINCT ev.action_key ORDER BY ev.action_key) actions,
    SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(ev.course,'') ORDER BY ev.happened DESC,ev.course SEPARATOR '\\n'),'\\n',1) course`;
  const activity = (columns: string) => `SELECT ev.lead_id${columns}
    FROM (${(columns === details ? events : compact).join(" UNION ALL ")}) ev ${course} GROUP BY ev.lead_id
    HAVING COUNT(*)>=?${f.without ? " AND SUM(ev.action_key=?)=0" : ""}`;
  params.push(Number(f.min));
  if (f.without) params.push(f.without);

  const where = ["l.workspace_id=?"], joins: string[] = [];
  joins.push(`LEFT JOIN (SELECT DISTINCT oc.lead_id FROM offer_claims oc JOIN offers o ON o.id=oc.offer_id AND o.workspace_id=oc.workspace_id
    WHERE oc.workspace_id=?${f.course ? " AND (o.course_id=? OR o.course_id IS NULL)" : ""}) claims ON claims.lead_id=l.id`);
  params.push(wsId);
  if (f.course) params.push(Number(f.course));
  joins.push(`LEFT JOIN (SELECT DISTINCT k.lead_id FROM call_logs k WHERE k.workspace_id=? AND k.created_at>=? AND k.created_at<? AND k.outcome IN ('interested','not_interested','bought')) calls ON calls.lead_id=l.id`);
  params.push(wsId, from, to, wsId);
  if (f.claim) where.push(`claims.lead_id IS ${f.claim === "yes" ? "NOT " : ""}NULL`);
  if (f.answered) where.push(`calls.lead_id IS ${f.answered === "yes" ? "NOT " : ""}NULL`);
  if (f.joined) { where.push(`${f.joined === "no" ? "NOT " : ""}(l.created_at>=? AND l.created_at<?)`); params.push(from, to); }
  if (f.course && !f.owners && f.did !== "purchase") {
    where.push("NOT EXISTS (SELECT 1 FROM enrollments own WHERE own.workspace_id=l.workspace_id AND own.lead_id=l.id AND own.course_id=? AND own.status='active')");
    params.push(Number(f.course));
  }
  const search = searchSql(f.q);
  if (search) { where.push(search.sql); params.push(...search.params); }
  const source = (columns = "") => `FROM (${activity(columns)}) a JOIN leads l ON l.id=a.lead_id ${joins.join(" ")} WHERE ${where.join(" AND ")}`;
  const paid = "EXISTS (SELECT 1 FROM enrollments p WHERE p.workspace_id=l.workspace_id AND p.lead_id=l.id AND p.status='active' AND p.amount>0)";
  return {
    params, ids: `SELECT l.id ${source()}`,
    page: `SELECT l.id, COUNT(*) OVER() total, SUM(${paid}) OVER() paid, SUM(claims.lead_id IS NULL) OVER() unclaimed
      ${source(", MAX(ev.happened) last_seen")} ORDER BY a.last_seen DESC,l.id DESC`,
    list: `SELECT l.id,l.name,l.phone,l.email,a.actions,a.course,a.hits,a.last_seen,claims.lead_id IS NOT NULL claimed,calls.lead_id IS NOT NULL answered,${paid} paid ${source(details)} ORDER BY a.last_seen DESC,l.id DESC`,
    stats: `SELECT COUNT(*) total,SUM(${paid}) paid,SUM(claims.lead_id IS NULL) unclaimed ${source()}`,
  };
}
export function actionNames(value: string) {
  return value.split(",").map((key) => ACTIONS[key as keyof typeof ACTIONS] ?? key).join(", ");
}
