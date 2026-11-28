"use server";
import { run, q, one } from "@/lib/db";
import { act, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { batchFilter, requeue, STUCK } from "@/lib/batch";
import { enqueue } from "@/lib/jobs";

/**
 * Manage a sending batch: pause, resume, stop, start again, resend failed (one email or all). Emails already sent are never touched.
 * A campaign that is still being queued in chunks is paused and stopped as well, so it does not keep adding recipients.
 */
export const sendControl = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "send.control");
  const op = s(fd, "op"), f = batchFilter(s(fd, "key"));
  const W = `m.workspace_id=?${f.sql}`, P = [ctx.ws.id, ...f.params];
  // Campaign status only changes for a campaign batch (or "all"): a single-email or automatic batch must not pause campaigns.
  const camp = (from: string, to: string, extra = "") => (f.cid || s(fd, "key") === "all" ? run(`UPDATE campaigns SET status=?${extra} WHERE workspace_id=? AND status=?${f.cid ? " AND id=?" : ""}`, [to, ctx.ws.id, from, ...(f.cid ? [f.cid] : [])]) : null);
  const resume = async () => { // chunked campaigns carry on adding recipients where they stopped
    const list = await q(`SELECT id FROM campaigns WHERE workspace_id=? AND status='sending'${f.cid ? " AND id=?" : ""}`, [ctx.ws.id, ...(f.cid ? [f.cid] : [])]);
    for (const c of list) await enqueue("campaign.send", { id: c.id }, { wsId: ctx.ws.id, dedupe: `camp:${c.id}:r${Date.now()}` });
  };
  // The account-wide switch: everything off in one click (for a set time or until switched on), and on again.
  if (op === "halt_pause" || op === "halt_stop") {
    const mins = n(fd, "minutes"), minutes = mins && mins > 0 ? Math.min(mins, 7 * 1440) : null;
    const h = await import("@/lib/halt"), c = await h.haltSending(ctx.ws.id, op === "halt_pause" ? "pause" : "stop", minutes);
    const until = minutes ? ` It switches back on by itself in ${minutes < 60 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`}.` : " It stays off until you switch it on.";
    return { ok: op === "halt_pause" ? `All sending paused: ${c} emails on hold.${until}` : `All sending stopped: ${c} waiting emails cancelled.${until}` };
  }
  if (op === "halt_resume") {
    const c = await (await import("@/lib/halt")).resumeSending(ctx.ws.id);
    return { ok: c ? `Sending is on again: ${c} emails are going out.` : "Sending is on again." };
  }
  if (op === "pause") {
    const r = await run(`UPDATE messages m SET m.status='paused', m.error=NULL WHERE ${W} AND m.status='queued'`, P);
    await camp("sending", "paused");
    return { ok: `Paused. ${r.affectedRows} emails are on hold; nothing more goes out until you resume.` };
  }
  if (op === "resume") {
    const c = await requeue(`${W} AND m.status='paused'`, P);
    await camp("paused", "sending"); await resume();
    return { ok: c ? `Resumed: ${c} emails are back in the queue.` : "Resumed." };
  }
  if (op === "stop") {
    const r = await run(`UPDATE messages m SET m.status='skipped', m.error='Stopped by you' WHERE ${W} AND (m.status IN ('queued','paused') OR (${STUCK}))`, P);
    await camp("sending", "sent", ", sent_at=UTC_TIMESTAMP()"); await camp("paused", "sent", ", sent_at=UTC_TIMESTAMP()");
    return { ok: `Stopped. ${r.affectedRows} waiting emails will not be sent. Press Start again to send them.` };
  }
  if (op === "start") {
    const c = await requeue(`${W} AND m.status='skipped' AND m.error='Stopped by you'`, P);
    if (f.cid) { await camp("sent", "sending"); await resume(); }
    return { ok: `Started: ${c} emails are back in the queue.` };
  }
  if (op === "resend") {
    const c = await requeue(`${W} AND m.status='failed'${s(fd, "key") === "all" ? " AND m.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)" : ""}`, P, true);
    if (!c) throw new Fail("No failed emails to resend. Bounced addresses are not retried because they do not exist.");
    return { ok: `${c} failed emails queued to send again with the latest course links.` };
  }
  // Emails left "sending" by a crashed worker, and queued ones that lost their send job: back in the queue with a fresh job.
  if (op === "unstick") {
    const c = await requeue(`${W} AND ((${STUCK}) OR (m.status='queued' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)))`, P);
    return { ok: c ? `${c} stuck emails are back in the queue.` : "Nothing is stuck." };
  }
  // One student's email: hold it, let it go out now, cancel it, or bring a cancelled one back.
  if (op === "restore_one") {
    if (!(await requeue("m.workspace_id=? AND m.id=? AND m.status='skipped' AND m.error='Stopped by you'", [ctx.ws.id, n(fd, "id")]))) throw new Fail("Only emails you stopped can be brought back.");
    return { ok: "Back in the queue." };
  }
  if (op === "hold_one" || op === "release_one" || op === "cancel_one") {
    const id = n(fd, "id"), one = "m.workspace_id=? AND m.id=?";
    if (op === "release_one") {
      if (!(await requeue(`${one} AND m.status='paused'`, [ctx.ws.id, id]))) throw new Fail("This email is no longer on hold.");
      return { ok: "Released: it goes out next." };
    }
    const to = op === "hold_one" ? "paused" : "skipped", err = op === "hold_one" ? "NULL" : "'Stopped by you'";
    const r = await run(`UPDATE messages m SET m.status=?, m.error=${err} WHERE ${one} AND (m.status IN ('queued','paused')${op === "cancel_one" ? ` OR (${STUCK})` : ""})`, [to, ctx.ws.id, id]);
    if (!r.affectedRows) throw new Fail("This email is already sending or sent.");
    return { ok: op === "hold_one" ? "On hold until you release it." : "Cancelled: this email will not be sent." };
  }
  if (op === "resend_one") {
    const id = n(fd, "id");
    if (!id || !(await requeue("m.workspace_id=? AND m.id=? AND m.status='failed'", [ctx.ws.id, id], true))) throw new Fail("This email cannot be resent. Bounced addresses are not retried.");
    return { ok: "Queued to send again." };
  }
  // "Send now" on one waiting or on-hold email: it goes at once instead of waiting its turn. Consent, unsubscribes and the mailbox check still apply.
  if (op === "send_now") {
    const id = n(fd, "id");
    const r = id ? await run("UPDATE messages SET status='queued', error=NULL WHERE id=? AND workspace_id=? AND status IN ('queued','paused')", [id, ctx.ws.id]) : null;
    if (!r?.affectedRows) throw new Fail("Only a waiting or on-hold email can be sent now.");
    const { deliver } = await import("@/lib/mail");
    await deliver(id!, true);
    const m = await one("SELECT status, error FROM messages WHERE id=?", [id]);
    if (m?.status === "sent") return { ok: "Sent." };
    throw new Fail(`Not sent: ${m?.error || "it is back in the queue"}.`);
  }
  // A chosen set of failed emails (the Email logs list, a campaign page): rebuilt with today's data and sent again.
  if (op === "resend_ids") {
    const ids = s(fd, "ids").split(",").map(Number).filter((x) => x > 0).slice(0, 5000);
    const c = ids.length ? await requeue("m.workspace_id=? AND m.id IN (?) AND m.status='failed'", [ctx.ws.id, ids], true) : 0;
    if (!c) throw new Fail("No failed emails to resend. Bounced addresses are not retried because they do not exist.");
    return { ok: `${c} failed emails queued to send again with the latest course links.` };
  }
  throw new Fail("Unknown action.");
});
