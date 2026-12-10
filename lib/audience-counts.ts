import { one } from "./db";
import { memo } from "./memo";
import { leadWhere, MAILABLE, SMART_SEGMENTS } from "./domain";

/** Students in every audience that can be emailed. For display only: a send always reads its audience fresh. */
export const audienceCounts = (wsId: number) => Promise.all(Object.entries(SMART_SEGMENTS).filter(([, d]) => d.subject).map(async ([key, def]) => {
  const { where, params } = leadWhere(wsId, { smart: key });
  const r = await memo(`aud|${wsId}|${key}`, 300_000, () => one(`SELECT COUNT(*) total, SUM(${MAILABLE}) mailable, SUM(EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id=l.workspace_id AND m.lead_id=l.id AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 DAY))) recent FROM leads l WHERE ${where}`, params), 1_800_000)
    .catch((e) => { console.error(`[segment ${key}]`, e); return null; });
  return { key, def, total: Number(r?.total ?? 0), mailable: Number(r?.mailable ?? 0), recent: Number(r?.recent ?? 0) };
}));
