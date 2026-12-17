import { one, q } from "./db";
import { amountOf, pick, parseBody } from "./appx-map";
import { canSend } from "./mail";
import { readSendingPolicy } from "./sending-policy";
import { hotCount } from "./intent-db";
import { todayStart } from "./monitor-db";
import { healthStatus, localHour, localMinute, rateStatus, workerStatus, type Health } from "./health";

export type HealthLine = { label: string; sub: string; value: string; status: Health };
export type HealthCard = { key: string; title: string; lines: HealthLine[]; note?: string };

/** The Appx events the Health page watches, in the reference panel's order. */
export const WATCHED: [string, string][] = [
  ["signup", "Signups"], ["purchase", "Purchases"], ["video-watched", "Video Watches"], ["demo-lead", "Demo Leads"],
  ["test-submitted", "Test Submitted"], ["payment-cancelled", "Cancelled Payment"], ["contact", "Website Contact"],
];

const H = 3600e3;
// Accepted calls: data that arrived. 'rejected' and 'duplicate' are left out of arrivals and volumes.
const OK_SQL = "'processed','logged','ignored'";
const n = (v: number) => v.toLocaleString("en-IN");
export function ago(at: Date | null, now: Date) {
  if (!at) return "never";
  const m = Math.floor((+now - +at) / 60e3);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

/** Everything the Health page shows for one workspace. Every query is scoped to it except the shared worker heartbeat and DB ping. */
export async function loadHealth(ws: { id: number; slug: string; timezone: string; sender?: unknown; mailprefs?: unknown; scoring?: unknown }, now = new Date()): Promise<HealthCard[]> {
  const tz = ws.timezone || "Asia/Kolkata", hour = localHour(now, tz), minute = localMinute(now, tz);
  const d1 = new Date(+now - 24 * H), d8 = new Date(+now - 8 * 24 * H), d31 = new Date(+now - 31 * 24 * H), dayStart = todayStart(tz, now);

  // Appx webhooks (source 'appx' only, ruling 5): last accepted arrival per event (all time) and the
  // accepted volume of the last 31 days (24 h, 7-day and 30-day daily averages). Rejected and duplicate calls are not data arriving; they are counted on their own line.
  const t0 = Date.now();
  // One newest-first read per event on ws_src_event_at, stopping at the first accepted call: cheap however old the history is.
  const lastRows = await q(WATCHED.map(() => `(SELECT event, created_at last FROM inbound_events FORCE INDEX (ws_src_event_at) WHERE workspace_id=? AND source='appx' AND event=? AND status IN (${OK_SQL}) ORDER BY created_at DESC LIMIT 1)`).join(" UNION ALL "),
    WATCHED.flatMap(([e]) => [ws.id, e]));
  const dbMs = Date.now() - t0;
  const last = new Map<string, Date>(lastRows.map((r) => [String(r.event), new Date(r.last)]));
  const vol = await q(`SELECT event, SUM(created_at >= ?) c24, SUM(created_at < ? AND created_at >= ?) c7, SUM(created_at < ?) c30 FROM inbound_events WHERE workspace_id=? AND source='appx' AND status IN (${OK_SQL}) AND created_at >= ? GROUP BY event`, [d1, d1, d8, d1, ws.id, d31]);
  const v = new Map(vol.map((r) => [String(r.event), { c24: Number(r.c24) || 0, avg: (Number(r.c7) || 0) / 7, avg30: (Number(r.c30) || 0) / 30 }]));
  const appx: HealthLine[] = WATCHED.map(([event, label]) => {
    const x = v.get(event) ?? { c24: 0, avg: 0, avg30: 0 }, lastAt = last.get(event) ?? null;
    const status = healthStatus({ event, lastAt, count24h: x.c24, avg7d: x.avg, avg30d: x.avg30, now, tzHour: hour, tzMinute: minute, everReceived: !!lastAt });
    return { label, sub: lastAt ? `last ${ago(lastAt, now)} · 7d avg ${n(Math.round(x.avg))}/day` : "nothing received yet", value: `${n(x.c24)} / 24h`, status };
  });
  const rj = await one("SELECT SUM(status='rejected') rej, COUNT(*) total FROM inbound_events WHERE workspace_id=? AND source='appx' AND created_at >= ?", [ws.id, d1]);
  const rej24 = Number(rj?.rej) || 0, all24 = Number(rj?.total) || 0;
  appx.push({ label: "Rejected webhooks", sub: !last.size && !all24 ? "nothing received yet" : rej24 ? "missing keys or a wrong secret: see Integrations › Appx" : "every webhook of the last 24h was accepted", value: `${n(rej24)} / 24h`, status: last.size || all24 ? rateStatus(rej24, all24) : "waiting" });

  // Purchases from Appx, by webhook received time (accepted only), and Razorpay payments on their own line.
  const buys = await q(`SELECT payload, created_at FROM inbound_events WHERE workspace_id=? AND source='appx' AND event='purchase' AND status IN (${OK_SQL}) AND created_at >= ? ORDER BY created_at DESC LIMIT 5000`, [ws.id, d1 < dayStart ? d1 : dayStart]);
  let today = 0, todayRs = 0, day = 0;
  for (const b of buys) {
    const at = new Date(b.created_at);
    if (+at >= +d1) day++;
    if (+at >= +dayStart) { today++; todayRs += amountOf(pick(parseBody(String(b.payload ?? "")), "paymentAmount", "amount", "price")); }
  }
  const pv = v.get("purchase") ?? { c24: 0, avg: 0 };
  const rz = await one(`SELECT MAX(created_at) last, SUM(created_at >= ?) c24 FROM inbound_events WHERE workspace_id=? AND source='razorpay' AND event='purchase' AND status IN (${OK_SQL})`, [d1, ws.id]);
  const rzLast = rz?.last ? new Date(rz.last) : null;
  const purchases: HealthLine[] = [
    { label: "Today", sub: "Appx, by webhook received time", value: `${n(today)} ${today === 1 ? "sale" : "sales"} · ₹${n(todayRs)}`, status: last.has("purchase") ? "ok" : "waiting" },
    { label: "Purchases (24h)", sub: `last ${ago(last.get("purchase") ?? null, now)} · 7d avg ${n(Math.round(pv.avg))}/day`, value: n(day), status: appx[1].status },
    { label: "Razorpay payments (24h)", sub: rzLast ? `last ${ago(rzLast, now)}` : "Razorpay not connected or no payment yet", value: n(Number(rz?.c24) || 0), status: rzLast ? "ok" : "waiting" },
  ];

  // Email sending: failed and bounced against everything that went out in the last 24 hours.
  const m = await one("SELECT SUM(status='sent') sent, SUM(status IN ('failed','bounced')) bad, SUM(status='queued') queued FROM messages WHERE workspace_id=? AND created_at >= ?", [ws.id, d1]);
  const sent = Number(m?.sent) || 0, bad = Number(m?.bad) || 0, queued = Number(m?.queued) || 0;
  const policy = readSendingPolicy(ws.mailprefs);
  const used = Number((await one("SELECT used FROM email_send_days WHERE workspace_id=? AND day=?", [ws.id, new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now)]))?.used) || 0;
  const mailbox = canSend(ws);
  const email: HealthLine[] = [
    { label: "Email account", sub: mailbox ? "connected: emails can go out" : "no email account connected: emails are off", value: mailbox ? "Connected" : "Off", status: mailbox ? "ok" : "warn" },
    { label: "Sent / Failed (24h)", sub: `fail rate ${sent + bad ? Math.round((bad / (sent + bad)) * 1000) / 10 : 0}% · bounces count as failed`, value: `${n(sent)} sent · ${n(bad)} failed`, status: rateStatus(bad, sent + bad) },
    { label: "Send queue", sub: "emails waiting for their time", value: `${n(queued)} waiting`, status: "ok" },
    { label: "Daily email cap", sub: policy.dailyLimit ? "set on Settings › Sending" : "no daily cap set", value: policy.dailyLimit ? `${n(used)} / ${n(policy.dailyLimit)}` : `${n(used)} today`, status: policy.dailyLimit && used >= policy.dailyLimit ? "warn" : "ok" },
  ];

  // Worker: the background loop marks every minute it runs (rate_limits 'periodic', next run allowed 55 s later).
  const beat = await one("SELECT reset_at FROM rate_limits WHERE k='periodic'");
  const lastRun = beat ? new Date(+new Date(beat.reset_at) - 55e3) : null;
  const jobs = await one("SELECT SUM(status='pending' AND run_at < ?) late, SUM(status='failed' AND run_at >= ?) failed FROM jobs WHERE workspace_id=?", [new Date(+now - 10 * 60e3), d1, ws.id]);
  const late = Number(jobs?.late) || 0, failedJobs = Number(jobs?.failed) || 0;
  const rules = Number((await one("SELECT COUNT(*) c FROM workflows WHERE workspace_id=? AND status='active'", [ws.id]))?.c) || 0;
  const hot = await hotCount(ws.id).catch(() => null);
  const worker: HealthLine[] = [
    { label: "Heartbeat", sub: "background jobs run every minute", value: lastRun ? ago(lastRun, now) : "never", status: workerStatus(lastRun, now) },
    { label: "Jobs running late", sub: "due more than 10 minutes ago", value: n(late), status: late ? "warn" : "ok" },
    { label: "Failed jobs (24h)", sub: "gave up after every retry", value: n(failedJobs), status: failedJobs ? "warn" : "ok" },
    { label: "Active automations", sub: "email workflows switched on", value: n(rules), status: "ok" },
    { label: "Intent scoring", sub: ws.scoring ? "custom weights" : "default weights", value: hot == null ? "—" : `${n(hot)} hot leads`, status: "ok" },
  ];

  const students = Number((await one("SELECT COUNT(*) c FROM leads WHERE workspace_id=?", [ws.id]))?.c) || 0;
  const anyRow = await one("SELECT MAX(created_at) last FROM inbound_events WHERE workspace_id=?", [ws.id]);
  const lastAny = anyRow?.last ? new Date(anyRow.last) : null;
  const system: HealthLine[] = [
    { label: "Database", sub: "time to read this page's webhook summary", value: `${dbMs} ms`, status: dbMs > 2000 ? "warn" : "ok" },
    { label: "Students", sub: "in this workspace", value: n(students), status: "ok" },
    { label: "Last webhook", sub: "any event from Appx, Razorpay or other tools", value: ago(lastAny, now), status: lastAny ? "ok" : "waiting" },
  ];

  const soon: HealthLine[] = [{ label: "Not set up yet", sub: "comes with the WhatsApp channel", value: "—", status: "waiting" }];
  return [
    { key: "appx", title: "Appx webhooks (incoming data)", lines: appx },
    { key: "email", title: "Email sending", lines: email },
    { key: "wa-out", title: "WhatsApp outgoing", lines: soon, note: "Test mode, sent and failed messages, delivery and read receipts, spend and the send queue appear here once WhatsApp is connected." },
    { key: "wa-in", title: "WhatsApp incoming", lines: soon, note: "Replies, delivery events, failed deliveries and opt-outs appear here once WhatsApp is connected." },
    { key: "purchases", title: "Purchases", lines: purchases },
    { key: "worker", title: "Worker, rules & limits", lines: worker },
    { key: "system", title: "System", lines: system },
  ];
}
