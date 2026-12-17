// Audience builder: "who did what on which course" as one SQL query. Pure: no database here, so node --test runs it directly.
// Every value from the person goes in `params`; the SQL text is made only of the fixed fragments below. Activity comes from
// intent_signals (demo, video, cancelled payment, test, website contact, each with its course) and enrollments (purchases that still stand:
// status 'active', the same rule as the paid flag, so a refunded purchase is not counted).

export type AudEvent = "demo" | "video" | "cancelled" | "test" | "contact" | "purchased";
export const AUD_EVENTS: { key: AudEvent; label: string; past: string }[] = [
  { key: "demo", label: "Watched a demo", past: "demo" },
  { key: "video", label: "Watched a video", past: "video" },
  { key: "cancelled", label: "Checkout cancelled", past: "checkout cancelled" },
  { key: "test", label: "Submitted a test", past: "test" },
  { key: "contact", label: "Website contact", past: "website contact" },
  { key: "purchased", label: "Purchased", past: "purchased" },
];
const KEYS = AUD_EVENTS.map((e) => e.key);
/** The intent_signals.kind behind each event (purchases are read from enrollments). */
const SIGNAL: Partial<Record<AudEvent, string>> = { demo: "demo", video: "video", cancelled: "cancelled", test: "test", contact: "contact" };

export const AUD_DAYS = [1, 3, 7, 14, 30, 90, 365];
export const AUD_DAY_LABELS: Record<number, string> = { 1: "Last 24 hours", 3: "Last 3 days", 7: "Last 7 days", 14: "Last 14 days", 30: "Last 30 days", 90: "Last 90 days", 365: "Last 12 months" };
export const AUD_MAX_TIMES = 10;

export type AudienceFilter = {
  courseId: number | null;
  did: AudEvent[]; // any of these (none = any activity)
  didNot: AudEvent[]; // none of these in the same dates
  days: number;
  paid: "all" | "paid" | "unpaid"; // paid = has bought something (any course)
  minTimes: number; // at least this many matching events
  signedUp: "any" | "in" | "before"; // joined inside the window, or before it
  owners: boolean; // with a course picked: keep students who already own it
};

const DEFAULT: AudienceFilter = { courseId: null, did: [], didNot: [], days: 7, paid: "all", minTimes: 1, signedUp: "any", owners: false };

const list = (v: unknown): AudEvent[] => {
  const raw = Array.isArray(v) ? v.flatMap((x) => String(x).split(",")) : typeof v === "string" ? v.split(",") : [];
  const set = new Set(raw.map((x) => x.trim()));
  return KEYS.filter((k) => set.has(k)); // whitelist, in a fixed order
};
const int = (v: unknown) => {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  return /^\d{1,9}$/.test(s) ? Number(s) : NaN;
};

/** A checked filter from URL search params, a form, or a saved segment (object or JSON text). Anything unknown falls back to the default. */
export function parseAudience(input: unknown): AudienceFilter {
  let o: unknown = input;
  if (typeof input === "string") { try { o = JSON.parse(input); } catch { o = null; } }
  const src = o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  const did = list(src.did);
  const didNot = list(src.didNot).filter((k) => !did.includes(k));
  const days = int(src.days), times = int(src.minTimes), course = int(src.courseId ?? src.course);
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const paid = one(src.paid), signed = one(src.signedUp), owners = one(src.owners);
  return {
    courseId: course > 0 ? course : null,
    did, didNot,
    days: AUD_DAYS.includes(days) ? days : DEFAULT.days,
    paid: paid === "paid" || paid === "unpaid" ? paid : "all",
    minTimes: Number.isFinite(times) ? Math.min(AUD_MAX_TIMES, Math.max(1, times)) : 1,
    signedUp: signed === "in" || signed === "before" ? signed : "any",
    owners: owners === true || owners === "1" || owners === "on" || owners === "true",
  };
}

/** The filter as a URL query (defaults left out), so links and the CSV export carry it. */
export function audienceQuery(f: AudienceFilter): string {
  const p = new URLSearchParams();
  if (f.courseId) p.set("course", String(f.courseId));
  if (f.did.length) p.set("did", f.did.join(","));
  if (f.didNot.length) p.set("didNot", f.didNot.join(","));
  if (f.days !== DEFAULT.days) p.set("days", String(f.days));
  if (f.paid !== "all") p.set("paid", f.paid);
  if (f.minTimes !== 1) p.set("minTimes", String(f.minTimes));
  if (f.signedUp !== "any") p.set("signedUp", f.signedUp);
  if (f.owners) p.set("owners", "1");
  return p.toString();
}

/** The dates the filter looks at: the last `days` days up to `now`. */
export const audienceWindow = (days: number, now: Date) => ({ from: new Date(+now - days * 864e5), to: now });

const marks = (n: number) => Array(n).fill("?").join(", ");

/**
 * One row per student who matches: lead_id, times (matching events), last_at, evs (comma list of AudEvent keys), course_id
 * (course of their latest matching event, 0 when unknown) and paid (1 when they have bought anything). Always limited to
 * workspace `wsId`. The input is checked again here, so an unchecked object cannot reach the SQL.
 */
export function audienceSql(wsId: number, input: AudienceFilter, now: Date): { sql: string; params: unknown[] } {
  const f = parseAudience(input);
  const { from, to } = audienceWindow(f.days, now);
  const course = f.courseId;
  const did = f.did.length ? f.did : KEYS;
  const kinds = did.map((k) => SIGNAL[k]).filter((k): k is string => !!k);
  const params: unknown[] = [];

  const parts: string[] = [];
  if (kinds.length) {
    parts.push(`SELECT s.lead_id, s.course_id, s.kind ev, s.created_at at FROM intent_signals s WHERE s.workspace_id = ? AND s.created_at >= ? AND s.created_at < ? AND s.kind IN (${marks(kinds.length)})${course ? " AND s.course_id = ?" : ""}`);
    params.push(wsId, from, to, ...kinds, ...(course ? [course] : []));
  }
  if (did.includes("purchased")) {
    parts.push(`SELECT e.lead_id, e.course_id, 'purchased' ev, e.created_at at FROM enrollments e WHERE e.workspace_id = ? AND e.status = 'active' AND e.created_at >= ? AND e.created_at < ?${course ? " AND e.course_id = ?" : ""}`);
    params.push(wsId, from, to, ...(course ? [course] : []));
  }

  const BOUGHT = "EXISTS (SELECT 1 FROM enrollments pe WHERE pe.workspace_id = l.workspace_id AND pe.lead_id = l.id AND pe.status = 'active')";
  const where = ["l.workspace_id = ?"];
  params.push(wsId);
  if (f.paid === "paid") where.push(BOUGHT);
  if (f.paid === "unpaid") where.push(`NOT ${BOUGHT}`);
  if (f.signedUp === "in") { where.push("l.created_at >= ? AND l.created_at < ?"); params.push(from, to); }
  if (f.signedUp === "before") { where.push("l.created_at < ?"); params.push(from); }
  const notKinds = f.didNot.map((k) => SIGNAL[k]).filter((k): k is string => !!k);
  if (notKinds.length) {
    where.push(`NOT EXISTS (SELECT 1 FROM intent_signals s2 WHERE s2.workspace_id = l.workspace_id AND s2.lead_id = l.id AND s2.kind IN (${marks(notKinds.length)}) AND s2.created_at >= ? AND s2.created_at < ?${course ? " AND s2.course_id = ?" : ""})`);
    params.push(...notKinds, from, to, ...(course ? [course] : []));
  }
  if (f.didNot.includes("purchased")) {
    where.push(`NOT EXISTS (SELECT 1 FROM enrollments e2 WHERE e2.workspace_id = l.workspace_id AND e2.lead_id = l.id AND e2.status = 'active' AND e2.created_at >= ? AND e2.created_at < ?${course ? " AND e2.course_id = ?" : ""})`);
    params.push(from, to, ...(course ? [course] : []));
  }
  // Students who already own the picked course are left out unless asked for (not when "Purchased" is ticked: that asks for owners).
  if (course && !f.owners && !f.did.includes("purchased")) {
    where.push("NOT EXISTS (SELECT 1 FROM enrollments oe WHERE oe.workspace_id = l.workspace_id AND oe.lead_id = l.id AND oe.status = 'active' AND oe.course_id = ?)");
    params.push(course);
  }
  params.push(f.minTimes);

  const sql = `SELECT a.lead_id, COUNT(*) times, MAX(a.at) last_at, GROUP_CONCAT(DISTINCT a.ev ORDER BY a.ev) evs,
    SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(a.course_id, 0) ORDER BY a.at DESC), ',', 1) + 0 course_id, ${BOUGHT} paid
  FROM (${parts.join(" UNION ALL ")}) a JOIN leads l ON l.id = a.lead_id
  WHERE ${where.join(" AND ")}
  GROUP BY l.id HAVING COUNT(*) >= ?`;
  return { sql, params };
}

/** Readable names for the events in a row's `evs` list. */
export const eventWords = (evs: string) => String(evs ?? "").split(",").map((k) => AUD_EVENTS.find((e) => e.key === k)?.past).filter(Boolean).join(", ");
