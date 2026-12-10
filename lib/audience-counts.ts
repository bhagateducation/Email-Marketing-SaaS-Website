import { q } from "./db";
import { memo } from "./memo";
import { leadWhere, MAILABLE, SMART_SEGMENTS } from "./domain";

/** Students in every audience that can be emailed. `recent` = got an email in the last 3 days, `rested` = can be emailed and did not. For display only: a send always reads its audience fresh. */
export const audienceCounts = (wsId: number) => Promise.all(Object.entries(SMART_SEGMENTS).filter(([, d]) => d.subject).map(async ([key, def]) => {
  const { where, params } = leadWhere(wsId, { smart: key });
  const rows = await memo(`aud|${wsId}|${key}`, 300_000, () => q(`SELECT COALESCE(${MAILABLE}, 0) ok, EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 DAY)) rec, COUNT(*) n FROM leads l WHERE ${where} GROUP BY ok, rec`, params), 1_800_000)
    .catch((e) => { console.error(`[segment ${key}]`, e); return []; });
  const count = (f: (ok: boolean, rec: boolean) => boolean) => rows.reduce((a, r) => a + (f(!!Number(r.ok), !!Number(r.rec)) ? Number(r.n) : 0), 0);
  return { key, def, total: count(() => true), mailable: count((ok) => ok), recent: count((_, rec) => rec), rested: count((ok, rec) => ok && !rec) };
}));
