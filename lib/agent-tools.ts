import { one, pj, q, run, type Row } from "./db";
import { audit, rateLimit } from "./auth";
import { appActivity } from "./app-activity";
import { audienceCounts } from "./audience-counts";
import { APP_URL } from "./billing";
import { RECENT_FAILURE, RETRYABLE } from "./delivery-recovery";
import { smartSegmentId, SMART_SEGMENTS } from "./domain";
import { bestAudience, emailAdvice } from "./email-advice";
import { clickSales } from "./email-sales";
import { draftHtml, hideEmails, ToolError, type Tool } from "./mcp";
import { memo } from "./memo";
import { activeHalt, readMailPrefs, safeEqual } from "./pure";
import { spanOf } from "./range";
import { mailNumbers } from "./reports";
import { sendingStatus } from "./sending-engine";

/** The AI agent link of one business. `drafts` = the agent may prepare campaign drafts. No tool sends email or returns a student's name, email or phone. */
export type Agent = { token: string; drafts: boolean };
export const agentOf = (ws: Row) => pj<{ agent?: Agent }>(ws.integration, {}).agent ?? null;
export const agentUrl = (a: Agent) => `${APP_URL()}/api/mcp/${a.token}`;

/** The business a link belongs to, or null. The exact compare matters: the database's own one ignores capital letters. */
export async function agentWs(token: string): Promise<{ ws: Row; agent: Agent } | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const ws = await one("SELECT * FROM workspaces WHERE JSON_VALUE(integration, '$.agent.token')=? AND status <> 'suspended'", [token]), agent = ws && agentOf(ws);
  return ws && agent && safeEqual(agent.token, token) ? { ws, agent } : null;
}

const PERIOD = { type: "object", properties: { period: { type: "string", enum: ["today", "yesterday", "7", "30"], description: "today, yesterday, or the last 7 or 30 days. Default 7." } }, additionalProperties: false };
const NONE = { type: "object", properties: {}, additionalProperties: false };
const READ = { readOnlyHint: true, openWorldHint: false };
const TOOLS: Tool[] = [
  { name: "get_business_summary", description: "Sales, orders, signups and cancelled payments from the connected app, and new leads of this business, in total and per day. Amounts are in INR.", inputSchema: PERIOD, annotations: READ },
  { name: "get_email_performance", description: "Emails delivered, opened, clicked and failed, with rates, and the sales that followed a click within 7 days.", inputSchema: PERIOD, annotations: READ },
  { name: "get_recommendations", description: "What this business should do next for email, most urgent first.", inputSchema: NONE, annotations: READ },
  { name: "list_audiences", description: "Groups of students that can be emailed, with how many can get email and how many got one in the last 3 days. Use a key from here in create_campaign_draft.", inputSchema: NONE, annotations: READ },
  { name: "list_campaigns", description: "The latest 20 campaigns with their status and results.", inputSchema: NONE, annotations: READ },
  { name: "get_delivery_problems", description: "Why emails failed in the last 7 days: each reason with its count.", inputSchema: NONE, annotations: READ },
];
const DRAFT: Tool = { name: "create_campaign_draft", description: "Saves an email campaign as a draft for a person to check and send in the panel. It never sends email.", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  inputSchema: { type: "object", required: ["audience", "subject", "message"], additionalProperties: false, properties: {
    audience: { type: "string", description: "Audience key from list_audiences" }, name: { type: "string", maxLength: 120, description: "Name shown in the panel" }, subject: { type: "string", maxLength: 190 },
    message: { type: "string", maxLength: 5000, description: "Plain text. An empty line starts a new paragraph. {{first_name|there}} becomes the student's first name. Greeting and signature are added when missing." } } } };
export const agentTools = (a: Agent) => (a.drafts ? [...TOOLS, DRAFT] : TOOLS);

const rate = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "0%");

export async function callAgentTool(ws: Row, agent: Agent, name: string, args: Record<string, unknown>): Promise<string> {
  const id = Number(ws.id), tz = String(ws.timezone);
  const text = (k: string, max: number) => (typeof args[k] === "string" ? (args[k] as string).trim().slice(0, max) : "");
  const period = args.period === undefined ? "7" : String(args.period);
  if (!["today", "yesterday", "7", "30"].includes(period)) throw new ToolError("period must be today, yesterday, 7 or 30.");
  const span = spanOf({ range: period }, tz)!;
  const mail = () => memo(`agm|${id}|${period}`, 60_000, () => mailNumbers(id, span));
  const work = async (): Promise<unknown> => {
    if (name === "get_business_summary") return memo(`ags|${id}|${period}`, 60_000, async () => {
      const [days, leads] = await Promise.all([appActivity(id, tz, span.from, span.to), one("SELECT COUNT(*) n FROM leads WHERE workspace_id=? AND created_at >= ? AND created_at < ?", [id, span.from, span.to])]);
      const perDay = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => ({ day, sales: d.revenue, orders: d.purchases, signups: d.signups, cancelled_payments: d.cancelled }));
      const total = (k: "sales" | "orders" | "signups" | "cancelled_payments") => perDay.reduce((a, d) => a + d[k], 0);
      return { business: ws.name, period: span.label, currency: "INR", sales: total("sales"), orders: total("orders"), signups: total("signups"), cancelled_payments: total("cancelled_payments"), new_leads: Number(leads?.n ?? 0), per_day: perDay };
    });
    if (name === "get_email_performance") {
      const [m, s] = await Promise.all([mail(), clickSales(id, { from: span.from, to: span.to })]);
      return { period: span.label, delivered: m.sent, opened: m.opened, open_rate: rate(m.opened, m.sent), clicked: m.clicked, click_rate: rate(m.clicked, m.sent), failed: m.failed, failure_rate: rate(m.failed, m.sent + m.failed), waiting: m.waiting,
        sales_after_click: { purchases: s.purchases, students: s.people, revenue_inr: s.revenue, by_email_number: s.steps } };
    }
    if (name === "get_recommendations") {
      const [m, u, st, aud] = await Promise.all([mailNumbers(id, spanOf({ range: "7" }, tz)), one(`SELECT SUM(${RETRYABLE}) retry FROM messages m WHERE m.workspace_id=? AND ${RECENT_FAILURE}`, [id]), sendingStatus(id), audienceCounts(id)]);
      return emailAdvice({ ...m, retry: Number(u?.retry ?? 0), used: st.used, limit: st.policy.dailyLimit, halted: !!activeHalt(readMailPrefs(ws.mailprefs).halt), audience: bestAudience(aud) })
        .map((a) => ({ what: a.title, why: a.detail, ...(a.act === "draft" ? { audience: bestAudience(aud)?.key } : {}) }));
    }
    if (name === "list_audiences") return (await audienceCounts(id)).map((a) => ({ key: a.key, name: a.def.label, who: a.def.desc, students: a.total, can_email: a.mailable, emailed_in_last_3_days: a.recent, can_email_and_not_emailed_in_last_3_days: a.rested }));
    if (name === "list_campaigns") return (await q(
      `SELECT c.id, c.name, c.subject, c.status, c.sent_at, SUM(m.status='sent') delivered, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked, SUM(m.status IN ('failed','bounced')) failed
       FROM (SELECT * FROM campaigns WHERE workspace_id=? ORDER BY id DESC LIMIT 20) c LEFT JOIN messages m ON m.campaign_id=c.id AND m.workspace_id=c.workspace_id GROUP BY c.id, c.name, c.subject, c.status, c.sent_at ORDER BY c.id DESC`, [id]))
      .map((c) => ({ name: c.name, subject: c.subject, status: c.status, sent_at: c.sent_at, delivered: Number(c.delivered ?? 0), opened: Number(c.opened ?? 0), clicked: Number(c.clicked ?? 0), failed: Number(c.failed ?? 0), link: `${APP_URL()}/${ws.slug}/campaigns/${c.id}` }));
    if (name === "get_delivery_problems") {
      const by = new Map<string, number>(); // the same refusal for two students is one reason once the address is hidden
      for (const r of await q(`SELECT COALESCE(m.error, 'Address refused') error, COUNT(*) n FROM messages m WHERE m.workspace_id=? AND ${RECENT_FAILURE} GROUP BY m.error ORDER BY n DESC LIMIT 500`, [id])) { const k = hideEmails(String(r.error)).slice(0, 200); by.set(k, (by.get(k) ?? 0) + Number(r.n)); }
      return { period: "Last 7 days", reasons: [...by].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([reason, emails]) => ({ reason, emails })), fix_at: `${APP_URL()}/${ws.slug}/emails#not-delivered` };
    }
    if (name === "create_campaign_draft" && agent.drafts) {
      const key = text("audience", 60), subject = text("subject", 190), message = text("message", 5000), def = Object.hasOwn(SMART_SEGMENTS, key) ? SMART_SEGMENTS[key] : null;
      if (!def) throw new ToolError("Unknown audience. Use a key from list_audiences.");
      if (!subject || !message) throw new ToolError("subject and message are both needed.");
      try { await rateLimit(`agentdraft:${id}`, 30, 86400); } catch { throw new ToolError("30 drafts were made in the last 24 hours. Try again tomorrow."); }
      const r = await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id, created_by) VALUES (?,?,?,?,?,NULL)", [id, `AI: ${text("name", 120) || def.label}`, subject, draftHtml(message), await smartSegmentId(id, key)]);
      return { saved: "Draft only. Nothing was sent. A person must open it, check it and press Send.", open: `${APP_URL()}/${ws.slug}/campaigns/${r.insertId}` };
    }
    throw new ToolError("This tool is switched off in the panel.");
  };
  const out = await work();
  await audit({ type: "system", ws: id, action: `agent.${name}` });
  return JSON.stringify(out);
}
