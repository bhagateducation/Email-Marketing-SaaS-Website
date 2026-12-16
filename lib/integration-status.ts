import { one, q, pj, type Row } from "./db";
import { readAds } from "./ads";
import { canSend } from "./mail";
import { fmtDate } from "./pure";

export type IntKey = "appx" | "webhooks" | "razorpay" | "email" | "meta" | "google" | "agent";
export type IntState = "connected" | "attention" | "off";
export type IntStatus = { key: IntKey; state: IntState; detail: string };

/** Connected / needs attention / not connected for every integration, with one line of detail. Read-only. */
export async function integrationStatus(ws: Row): Promise<IntStatus[]> {
  const tz = String(ws.timezone ?? "Asia/Kolkata");
  const ev = await q(
    `SELECT source, SUM(status IN ('processed','logged','duplicate')) ok, SUM(status='rejected' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) rejected,
            MAX(CASE WHEN status IN ('processed','logged','duplicate') THEN created_at END) last,
            MAX(CASE WHEN status='rejected' THEN created_at END) last_bad FROM inbound_events WHERE workspace_id=? AND event<>'video-watched' GROUP BY source`, [ws.id]);
  // Videos are counted apart: one arrives every few seconds, which would hide that purchases or signups are being refused.
  const video = await one("SELECT last_at FROM video_views WHERE workspace_id=? ORDER BY last_at DESC LIMIT 1", [ws.id]);
  const hook = (src: string, noun: string): { state: IntState; detail: string } => {
    const r = ev.find((x) => x.source === src), ok = Number(r?.ok ?? 0), rej = Number(r?.rejected ?? 0);
    // Broken = the newest event was refused. Refusals followed by a good event mean it was fixed: still connected, with a note.
    const brokenNow = rej > 0 && (!r?.last || +new Date(r.last_bad as Date) > +new Date(r.last as Date));
    const refused = `${rej.toLocaleString("en-IN")} ${rej === 1 ? noun.replace(/s$/, "") : noun} rejected in the last 24 hours`;
    if (brokenNow) return { state: "attention", detail: `${refused}. The latest one was refused: open it to see why.` };
    if (ok > 0) return { state: "connected", detail: `Last event ${fmtDate(r!.last as Date, tz, true)} · ${ok.toLocaleString("en-IN")} received${rej ? ` · ${refused}` : ""}` };
    return { state: "off", detail: "No event received yet. Add the webhook link in the sending tool." };
  };
  const appx = hook("appx", "events");
  if (appx.state === "off" && video) Object.assign(appx, { state: "connected", detail: `Last video watched ${fmtDate(video.last_at as Date, tz, true)}` });
  const rz = pj<{ razorpay?: { token?: string } }>(ws.integration, {}).razorpay;
  const razorpay = rz?.token ? hook("razorpay", "payments") : { state: "off" as IntState, detail: "Not connected. Payments made through Razorpay are not recorded." };
  if (rz?.token && razorpay.state === "off") razorpay.detail = "Webhook created. Waiting for the first payment event from Razorpay.";
  const sender = pj<Row>(ws.sender, {}), ads = readAds(ws.ads);
  const own = !!(sender.smtp_host && sender.smtp_user && sender.smtp_pass);
  const email: { state: IntState; detail: string } = own ? { state: "connected", detail: `Your mailbox ${sender.smtp_user}` } : canSend(ws as never) ? { state: "connected", detail: "Sending through the platform mailbox" } : { state: "off", detail: "No mailbox connected, so emails cannot be sent." };
  const meta: { state: IntState; detail: string } = ads.meta ? (ads.meta.lastError ? { state: "attention", detail: ads.meta.lastError.slice(0, 120) } : { state: "connected", detail: `${ads.meta.name ?? ads.meta.account}${ads.meta.lastSync ? ` · synced ${fmtDate(ads.meta.lastSync, tz, true)}` : ""}` }) : { state: "off", detail: ads.metaPending ? "Facebook login done. Choose your ad account to finish." : "Not connected. Spend and sales are not synced." };
  const g = ads.google;
  const google: { state: IntState; detail: string } = g?.lastError ? { state: "attention", detail: g.lastError.slice(0, 120) } : g?.lastSync ? { state: "connected", detail: `${g.via === "api" ? `${g.name ?? g.customer} · synced` : "Script, last received"} ${fmtDate(g.lastSync, tz, true)}` } : { state: "off", detail: g ? (g.via === "api" ? "Connected. Waiting for the first sync." : "Script created. Waiting for its first run in Google Ads.") : ads.googlePending ? "Google login done. Choose your ad account to finish." : "Not connected. Cost is not synced." };
  const ai = pj<{ agent?: { drafts?: boolean } }>(ws.integration, {}).agent;
  const agent: { state: IntState; detail: string } = ai ? { state: "connected", detail: ai.drafts ? "Link is on. It can read numbers and prepare drafts." : "Link is on. It can only read numbers." } : { state: "off", detail: "No link yet. Nothing outside the panel can read your numbers." };
  return [{ key: "appx", ...appx }, { key: "webhooks", ...hook("webhook", "events") }, { key: "razorpay", ...razorpay }, { key: "email", ...email }, { key: "meta", ...meta }, { key: "google", ...google }, { key: "agent", ...agent }];
}
