// Hot Leads reads: the hot students (lib/intent-db.ts topHot, one hot line), what each did, their top course, purchases and calls.
// Shared by the page and its CSV download so both show the same students.
import { q, type Row } from "@/lib/db";
import { HALF_LIVES_KEPT, SIGNAL_KINDS, roundScore, type SignalKind, type Weights } from "@/lib/intent";
import { topHot } from "@/lib/intent-db";
import { callLogsFor, forCourse, type CallRow } from "@/lib/calls-db";
import { callStatus } from "@/lib/calls";
import { topCourse, type HotRow } from "@/lib/hot-leads";

/** Students scoring at least this many (most 1000, hottest first). */
export const HOT_MAX = 1000;

export type HotLead = HotRow & { name: string; email: string; phone: string | null; status: string; counts: Partial<Record<SignalKind, number>>; calls: CallRow[]; callLabel: string };

/** `course`: the course in the filter; the call status is read for it (else for each student's top course), as in the detail panel. */
export async function loadHot(wsId: number, tz: string, w: Weights, now: Date, minScore: number, course: number | null = null): Promise<HotLead[]> {
  const hot = await topHot(wsId, HOT_MAX, { now, weights: w, minScore });
  if (!hot.length) return [];
  const ids = hot.map((h) => h.leadId), since = new Date(+now - HALF_LIVES_KEPT * w.halfLifeDays * 864e5);
  const [agg, paid, leads, calls] = await Promise.all([
    // Per student, course and kind: how many signals, the latest, and their decayed sum (the same formula as lib/intent-db.ts).
    q(`SELECT lead_id, course_id, kind, COUNT(*) n, MAX(created_at) last_at, SUM(weight * POW(0.5, GREATEST(0, TIMESTAMPDIFF(SECOND, created_at, ?)) / ?)) s
       FROM intent_signals WHERE workspace_id=? AND lead_id IN (?) AND created_at > ? GROUP BY lead_id, course_id, kind`, [now, w.halfLifeDays * 86400, wsId, ids, since]),
    q("SELECT DISTINCT lead_id, course_id FROM enrollments WHERE workspace_id=? AND status='active' AND lead_id IN (?)", [wsId, ids]),
    q("SELECT id, name, email, phone, status FROM leads WHERE workspace_id=? AND id IN (?)", [wsId, ids]),
    callLogsFor(wsId, ids),
  ]);
  const byLead = new Map<number, Row[]>();
  for (const r of agg) { const l = byLead.get(Number(r.lead_id)) ?? []; l.push(r); byLead.set(Number(r.lead_id), l); }
  const paidBy = new Map<number, number[]>();
  for (const r of paid) paidBy.set(Number(r.lead_id), [...(paidBy.get(Number(r.lead_id)) ?? []), Number(r.course_id)]);
  const leadBy = new Map(leads.map((l) => [Number(l.id), l]));
  const out: HotLead[] = [];
  for (const h of hot) {
    const lead = leadBy.get(h.leadId);
    if (!lead) continue; // removed meanwhile
    const rows = byLead.get(h.leadId) ?? [], paidIds = paidBy.get(h.leadId) ?? [];
    const courseScore = new Map<number | null, number>(), counts: Partial<Record<SignalKind, number>> = {};
    let lastAt: Date | null = null, activity = 0;
    for (const r of rows) {
      const k = String(r.kind) as SignalKind;
      if (SIGNAL_KINDS.includes(k)) counts[k] = (counts[k] ?? 0) + Number(r.n);
      activity += Number(r.n);
      const at = new Date(r.last_at);
      if (!lastAt || +at > +lastAt) lastAt = at;
      if (r.course_id != null) courseScore.set(Number(r.course_id), (courseScore.get(Number(r.course_id)) ?? 0) + Number(r.s));
    }
    const topCourseId = topCourse(courseScore, paidIds);
    const logs = calls.get(h.leadId) ?? [];
    const st = callStatus(forCourse(logs, course ?? topCourseId), now, tz);
    out.push({
      leadId: h.leadId, score: roundScore(h.score), topCourseId, courseIds: [...courseScore.keys()].filter((c): c is number => c != null), lastAt, activity, paidCourseIds: paidIds,
      call: st.key, calledToday: st.calledToday, callLabel: st.label,
      name: String(lead.name || ""), email: String(lead.email || ""), phone: lead.phone ?? null, status: String(lead.status), counts, calls: logs,
    });
  }
  return out;
}
