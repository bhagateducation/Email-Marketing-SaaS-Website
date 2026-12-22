import { one, q, pj, type Row } from "./db";
import { memo } from "./memo";
import { canSend } from "./mail";
import { fmtDate } from "./pure";
import { APPX_EVENTS, eventsOff, type AppxEvent } from "./appx-map";
import { deliveryCheck, type Delivery } from "./appx-health";

export type IntKey = "appx" | "webhooks" | "razorpay" | "email" | "agent" | "chat";
export type IntState = "connected" | "attention" | "off";
export type IntStatus = { key: IntKey; state: IntState; detail: string };

/** Connected / needs attention / not connected for every integration, with one line of detail. Read-only. */
export async function integrationStatus(ws: Row): Promise<IntStatus[]> {
  return (await integrationOverview(ws, false)).status;
}

/** Cache aggregate history in two ranges. The latest minute stays live.
 * Older events only contribute lifetime totals and last-seen timestamps. */
async function deliveryStats(id: number) {
  const split = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 60_000);
  const archiveEnd = new Date(Math.floor(+split / 864e5) * 864e5 - 8 * 864e5);
  const read = (range: string, dates: Date[]) => q(
    `SELECT source, event, status, COUNT(*) n, MAX(created_at) latest,
            SUM(created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY) today,
            SUM(created_at > UTC_TIMESTAMP() - INTERVAL 8 DAY AND created_at <= UTC_TIMESTAMP() - INTERVAL 1 DAY) prior_week
       FROM inbound_events
      WHERE workspace_id=? AND source IN ('appx','webhook','razorpay')
        AND status IN ('processed','logged','duplicate','rejected') AND ${range}
      GROUP BY source, event, status`, [id, ...dates]);
  const [archive, history, live] = await Promise.all([
    memo(`integration-archive|${id}|${+archiveEnd}`, 3_600_000, () => read("created_at < ?", [archiveEnd])),
    memo(`integration-events|${id}|${+split}`, 60_000, () => read("created_at >= ? AND created_at < ?", [archiveEnd, split])),
    read("created_at >= ?", [split]),
  ]);
  const totals = new Map<string, {
    source: string; event: string; ok: number; rejected: number; received: number; prior_week: number;
    last: Date | null; last_bad: Date | null;
  }>();
  for (const r of [...archive, ...history, ...live]) {
    const key = r.source + "|" + r.event;
    const total = totals.get(key) ?? {
      source: r.source, event: r.event, ok: 0, rejected: 0, received: 0, prior_week: 0, last: null, last_bad: null,
    };
    if (r.status === "rejected") {
      total.rejected += Number(r.today);
      if (!total.last_bad || r.latest > total.last_bad) total.last_bad = r.latest;
    } else {
      total.ok += Number(r.n);
      if (!total.last || r.latest > total.last) total.last = r.latest;
      if (r.status !== "duplicate") {
        total.received += Number(r.today);
        total.prior_week += Number(r.prior_week);
      }
    }
    totals.set(key, total);
  }
  return [...totals.values()];
}

/** Populate the event aggregates without loading workspace settings. */
export const warmIntegrationEvents = (id: number) => deliveryStats(id);

/** Share a single event summary between Setup, Health and the integration tabs. */
export async function integrationOverview(ws: Row, byEvent = true) {
  const tz = String(ws.timezone ?? "Asia/Kolkata"), off = eventsOff(ws.integration);
  const [ev, video, videos] = await Promise.all([
    deliveryStats(ws.id),
    one("SELECT last_at FROM video_views WHERE workspace_id=? ORDER BY last_at DESC LIMIT 1", [ws.id]),
    byEvent ? one(`SELECT COUNT(*) n, SUM(demo) demo, COUNT(DISTINCT lead_id) students,
      (SELECT COUNT(*) FROM video_views WHERE workspace_id=? AND last_at > UTC_TIMESTAMP() - INTERVAL 8 DAY AND last_at <= UTC_TIMESTAMP() - INTERVAL 1 DAY) prior_week
      FROM video_views WHERE workspace_id=? AND last_at > UTC_TIMESTAMP() - INTERVAL 1 DAY`, [ws.id, ws.id]) : null,
  ]);
  const hook = (src: string, noun: string): { state: IntState; detail: string } => {
    // Videos are counted apart so high traffic cannot hide a refused signup.
    const rows = ev.filter((x) => x.source === src && x.event !== "video-watched" && !(src === "appx" && off.has(x.event as AppxEvent)));
    const ok = rows.reduce((s, x) => s + Number(x.ok), 0), rej = rows.reduce((s, x) => s + Number(x.rejected), 0);
    const last = Math.max(0, ...rows.map((x) => Number(x.last))), bad = Math.max(0, ...rows.map((x) => Number(x.last_bad)));
    // Broken = the newest event was refused. Refusals followed by a good event mean it was fixed: still connected, with a note.
    const brokenNow = rej > 0 && bad > last;
    const refused = `${rej.toLocaleString("en-IN")} ${rej === 1 ? noun.replace(/s$/, "") : noun} rejected in the last 24 hours`;
    if (brokenNow) return { state: "attention", detail: `${refused}. The latest one was refused: open it to see why.` };
    if (ok > 0) return { state: "connected", detail: `Last event ${fmtDate(new Date(last), tz, true)} · ${ok.toLocaleString("en-IN")} received${rej ? ` · ${refused}` : ""}` };
    return { state: "off", detail: "No event received yet. Add the webhook link in the sending tool." };
  };
  const appx = hook("appx", "events");
  if (appx.state === "off" && video) Object.assign(appx, { state: "connected", detail: `Last video watched ${fmtDate(video.last_at as Date, tz, true)}` });
  const rz = pj<{ razorpay?: { token?: string } }>(ws.integration, {}).razorpay;
  const razorpay = rz?.token ? hook("razorpay", "payments") : { state: "off" as IntState, detail: "Not connected. Payments made through Razorpay are not recorded." };
  if (rz?.token && razorpay.state === "off") razorpay.detail = "Webhook created. Waiting for the first payment event from Razorpay.";
  const sender = pj<Row>(ws.sender, {});
  const own = !!(sender.smtp_host && sender.smtp_user && sender.smtp_pass);
  const email: { state: IntState; detail: string } = own ? { state: "connected", detail: `Your mailbox ${sender.smtp_user}` } : canSend(ws as never) ? { state: "connected", detail: "Sending through the platform mailbox" } : { state: "off", detail: "No mailbox connected, so emails cannot be sent." };
  const ai = pj<{ agent?: { drafts?: boolean } }>(ws.integration, {}).agent;
  const agent: { state: IntState; detail: string } = ai ? { state: "connected", detail: ai.drafts ? "Link is on. It can read numbers and prepare drafts." : "Link is on. It can only read numbers." } : { state: "off", detail: "No link yet. Nothing outside the panel can read your numbers." };
  const lc = pj<{ chat?: { token?: string } }>(ws.integration, {}).chat;
  const chat: { state: IntState; detail: string } = lc?.token ? { state: "connected", detail: "Link is on. Your chat panel can look up a student's courses and payments." } : { state: "off", detail: "No link yet. Your chat panel cannot see course or payment details." };
  const status: IntStatus[] = [{ key: "appx", ...appx }, { key: "webhooks", ...hook("webhook", "events") }, { key: "razorpay", ...razorpay }, { key: "email", ...email }, { key: "agent", ...agent }, { key: "chat", ...chat }];
  // Switched-off events are left out of every list and count; `off` says which, so the setup page can offer to switch them on again.
  const events = (byEvent ? (Object.keys(APPX_EVENTS) as AppxEvent[]).filter((e) => !off.has(e)) : []).map((event) => {
    const r = ev.find((x) => x.source === "appx" && x.event === event), views = event === "video-watched";
    const delivery: Delivery = {
      last: (views ? video?.last_at : r?.last) ?? null, lastBad: r?.last_bad ?? null,
      received: Number((views ? videos?.n : r?.received) ?? 0), rejected: Number(r?.rejected ?? 0),
      priorWeek: Number((views ? videos?.prior_week : r?.prior_week) ?? 0),
    };
    return { event, ...delivery, ...deliveryCheck(event, delivery) };
  });
  return { status, events, videos, off: [...off] };
}
