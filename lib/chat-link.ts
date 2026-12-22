import { one, pj, q, type Row } from "./db";
import { randomToken, safeEqual } from "./pure";
import { openSecret, sealSecret } from "./secret-box";
import { APP_URL } from "./billing";

/**
 * "Live chat" link: lets the institute's own chat panel (the WordPress Live Chat Management plugin) ask this panel what a student
 * bought, paid, cancelled and got refunded. The chat panel sends the student's mobile and/or email; we answer with that student's
 * own history only. One URL token plus a secret header, both private to one business. Read-only: nothing here changes data.
 */
export type ChatLink = { token: string; secret: string };
export const chatOf = (ws: Row): ChatLink | null => {
  const c = pj<{ chat?: { token?: string; secret?: string } }>(ws.integration, {}).chat;
  return c?.token ? { token: c.token, secret: openSecret(c.secret) } : null;
};
export const chatUrl = (l: ChatLink) => `${APP_URL()}/api/integrations/chat/${l.token}`;
export const newChatLink = () => ({ token: randomToken(24), secret: sealSecret(randomToken(24)) });

/** The business a link belongs to. The exact compare matters: the database's own one ignores capital letters. */
export async function chatWs(token: string): Promise<{ ws: Row; link: ChatLink } | null> {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  const ws = await one("SELECT * FROM workspaces WHERE JSON_VALUE(integration, '$.chat.token') = ? AND status <> 'suspended' LIMIT 1", [token]), link = ws && chatOf(ws);
  return ws && link && safeEqual(link.token, token) ? { ws, link } : null;
}

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? new Date(String(d).replace(" ", "T") + "Z").toISOString() : null);
const amountOf = (detail: string) => Number(/₹\s*([\d,.]+)/.exec(detail)?.[1]?.replace(/,/g, "") ?? 0) || null;
const txnOf = (detail: string) => detail.split(" · ").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_-]{8,}$/.test(x) && /\d/.test(x)).pop() ?? null;

/** Students whose email or mobile (last 10 digits) equals what the chat panel knows. At most 5 profiles; each says which one matched. */
export async function studentHistory(wsId: number, mobile: string, email: string) {
  const digits = mobile.replace(/\D/g, "").slice(-10), mail = email.trim().toLowerCase();
  const useMobile = digits.length === 10, useEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail);
  if (!useMobile && !useEmail) return { matched: false, profiles: [] as unknown[] };
  const leads = await q(
    `SELECT id, email, name, phone, phone_key, status, source, created_at, unsubscribed_at FROM leads WHERE workspace_id=? AND (${[useEmail && "email=?", useMobile && "phone_key=?"].filter(Boolean).join(" OR ")}) ORDER BY id LIMIT 5`,
    [wsId, ...(useEmail ? [mail] : []), ...(useMobile ? [digits] : [])]);
  if (!leads.length) return { matched: false, profiles: [] };
  const ids = leads.map((l) => l.id);
  const [enr, act] = await Promise.all([
    q(`SELECT e.lead_id, e.amount, e.payment_ref, e.created_at, e.status, e.refunded_at, e.source, c.name course, b.name batch
         FROM enrollments e JOIN courses c ON c.id=e.course_id LEFT JOIN batches b ON b.id=e.batch_id
        WHERE e.workspace_id=? AND e.lead_id IN (?) ORDER BY e.created_at DESC LIMIT 200`, [wsId, ids]),
    q(`SELECT lead_id, type, detail, created_at FROM lead_activities WHERE workspace_id=? AND lead_id IN (?) AND type IN ('appx.signup','appx.purchase','appx.payment_cancelled','appx.refund','lead.created') ORDER BY id DESC LIMIT 400`, [wsId, ids]),
  ]);
  const profiles = leads.map((l) => {
    const by = [useEmail && String(l.email).toLowerCase() === mail && "email", useMobile && l.phone_key === digits && "mobile"].filter(Boolean) as string[];
    const mine = enr.filter((e) => e.lead_id === l.id), acts = act.filter((a) => a.lead_id === l.id);
    const failed = acts.filter((a) => a.type === "appx.payment_cancelled").map((a) => {
      const d = String(a.detail ?? "");
      return { at: iso(a.created_at), course: d.split(" · ")[0] || "", kind: /status\s+(fail|error|declin)/i.test(d) || /fail/i.test(d) ? "failed" : "cancelled", amount: amountOf(d), txn: txnOf(d) };
    });
    const refundsLog = acts.filter((a) => a.type === "appx.refund").map((a) => { const d = String(a.detail ?? ""); return { at: iso(a.created_at), course: d.split(" · ")[0] || "", amount: amountOf(d), txn: txnOf(d) }; });
    const signup = acts.filter((a) => a.type === "appx.signup" || a.type === "lead.created").map((a) => iso(a.created_at)).pop() ?? iso(l.created_at);
    const purchases = mine.map((e) => ({ course: e.course, batch: e.batch ?? null, amount: Number(e.amount) || 0, payment_id: e.payment_ref ?? null, at: iso(e.created_at), status: e.status, refunded_at: iso(e.refunded_at), source: e.source }));
    const refunds = [...mine.filter((e) => e.status === "refunded" || e.refunded_at).map((e) => ({ at: iso(e.refunded_at), course: e.course, amount: Number(e.amount) || null, txn: e.payment_ref ?? null })),
      ...refundsLog.filter((r) => !mine.some((e) => e.payment_ref && e.payment_ref === r.txn))];
    return {
      matched_by: by, name: l.name || "", email: l.email, mobile: l.phone || "", signup_at: signup, lead_status: l.status,
      purchases, failed_payments: failed.filter((f) => f.kind === "failed"), cancelled_payments: failed.filter((f) => f.kind === "cancelled"), refunds,
      totals: { batches: purchases.filter((p) => p.status === "active").length, paid: purchases.filter((p) => p.status === "active").reduce((s, p) => s + p.amount, 0), failed: failed.filter((f) => f.kind === "failed").length, cancelled: failed.filter((f) => f.kind === "cancelled").length, refunds: refunds.length },
    };
  });
  return { matched: true, profiles };
}
