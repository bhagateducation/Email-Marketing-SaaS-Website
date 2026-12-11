"use server";
import { revalidatePath } from "next/cache";
import { bump } from "@/lib/live";
import { run, q, one } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { batchFilter, requeue, STUCK, BATCH_WINDOW } from "@/lib/batch";
import { enqueue } from "@/lib/jobs";
import { forget } from "@/lib/memo";
import { correctRecipient, fileFailures, RECENT_FAILURE, RETRYABLE, RECIPIENT_READY, UNKNOWN_OUTCOME } from "@/lib/delivery-recovery";
import { SendingDeferred } from "@/lib/sending-engine";

/**
 * Manage a sending batch: pause, resume, stop, start again, resend failed (one email or all). Emails already sent are never touched.
 * A campaign that is still being queued in chunks is paused and stopped as well, so it does not keep adding recipients.
 */
export const sendControl = act(async (slug: string, p: Result, fd: FormData) => {
  try { return await control(slug, p, fd); } finally { forget("live"); } // the Live dashboard shows the change at once
});

const idList = (fd: FormData) => s(fd, "ids").split(",").map(Number).filter((x) => x > 0).slice(0, 5000);

async function control(slug: string, _p: Result, fd: FormData): Promise<Result> {
  const ctx = await wsAction(slug, "campaigns.manage", "send.control");
  const op = s(fd, "op"), f = batchFilter(s(fd, "key"));
  if (op === "resend_uncertain") {
    if (!ctx.can("campaigns.send")) throw new Fail("Email sending permission is required.");
    if (s(fd, "delivery_checked") !== "on") throw new Fail("Check the Sent mailbox and confirm this email was not received before resending.");
    const id = n(fd, "id");
    if (!id || !(await requeue(`m.workspace_id=? AND m.id=? AND m.status='failed' AND ${UNKNOWN_OUTCOME} AND ${RECIPIENT_READY}`, [ctx.ws.id,id]))) throw new Fail("This email is no longer eligible for a confirmed retry.");
    return { ok: "One confirmed retry queued. This email uses another send from your allowance." };
  }
  if (op === "correct_recipient") {
    if (!ctx.can("leads.edit") || !ctx.can("campaigns.send")) throw new Fail("Contact editing and email sending permissions are required.");
    if (s(fd, "verified") !== "on") throw new Fail("Confirm the corrected address with the contact first.");
    const id = n(fd, "id");
    if (!id) throw new Fail("Choose the email to correct.");
    await correctRecipient(ctx.ws.id, id, s(fd, "email"), ctx.user.id);
    return { ok: "Address updated and one email queued. Previous failures remain in the Email log." };
  }
  // Failed emails: put aside in the Archive, brought back, or deleted for good. `ids` = the chosen ones; all=1 archives the whole Not delivered list.
  if (op === "archive" || op === "restore" || op === "delete") {
    const all = op === "archive" && s(fd, "all") === "1", ids = idList(fd);
    if (!all && !ids.length) throw new Fail("Choose at least one email.");
    const c = await fileFailures(ctx.ws.id, op, all ? "recent" : ids);
    if (!c) throw new Fail("These emails have already changed. Refresh the list.");
    revalidatePath(`/w/${slug}/emails`); // the Email logs list, its counts and the buttons' ids
    const what = `${c.toLocaleString("en-IN")} email${c === 1 ? "" : "s"}`;
    if (op === "delete") await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "email.failed_deleted", meta: { count: c, ids: ids.slice(0, 200) } });
    return { ok: op === "archive" ? `${what} moved to the Archive.` : op === "restore" ? `${what} moved back to Not delivered.` : `${what} deleted.` };
  }
  const W = `m.workspace_id=?${f.sql}`, P = [ctx.ws.id, ...f.params];
  // Campaign status only changes for a campaign batch (or "all"): a single-email or automatic batch must not pause campaigns.
  const camp = (from: string, to: string, extra = "") => (f.cid || s(fd, "key") === "all" ? run(`UPDATE campaigns SET status=?${extra} WHERE workspace_id=? AND status=?${f.cid ? " AND id=?" : ""}`, [to, ctx.ws.id, from, ...(f.cid ? [f.cid] : [])]) : null);
  const resume = async () => { // chunked campaigns carry on adding recipients where they stopped
    const list = await q(`SELECT id,schedule_version FROM campaigns WHERE workspace_id=? AND status='sending'${f.cid ? " AND id=?" : ""}`, [ctx.ws.id, ...(f.cid ? [f.cid] : [])]);
    for (const c of list) await enqueue("campaign.send", { id: c.id, version: c.schedule_version }, { wsId: ctx.ws.id, dedupe: `camp:${c.id}:v${c.schedule_version}:r${Date.now()}` });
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
    if (!ctx.can("campaigns.send")) throw new Fail("Email sending permission is required.");
    const c = await requeue(`${W} AND ${RETRYABLE} AND ${s(fd, "key") === "all" ? RECENT_FAILURE : `${BATCH_WINDOW} AND m.reviewed_at IS NULL`}`, P, true);
    if (!c) return { ok: "No retryable emails remain. Refresh the list, correct a bounced address, or archive it." };
    return { ok: `${c} failed emails queued to send again.` };
  }
  // Emails left "sending" by a crashed worker, and queued ones that lost their send job: back in the queue with a fresh job.
  if (op === "unstick") {
    const held = await run(`UPDATE messages m SET m.status='failed',m.error='Delivery outcome unknown. Worker stopped during sending; check the Sent mailbox.' WHERE ${W} AND (${STUCK})`, P);
    const c = await requeue(`${W} AND m.status='queued' AND m.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)`, P);
    return { ok: `${c} queued emails recovered. ${held.affectedRows} interrupted sends need Check delivery before a retry.` };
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
    if (!ctx.can("campaigns.send")) throw new Fail("Email sending permission is required.");
    const id = n(fd, "id");
    if (!id || !(await requeue(`m.workspace_id=? AND m.id=? AND ${RETRYABLE}`, [ctx.ws.id, id], true))) throw new Fail("This address needs correction or consent before it can be emailed. Review the contact first.");
    return { ok: "Queued to send again." };
  }
  // "Send now" on one waiting or on-hold email: it goes at once instead of waiting its turn. Consent, unsubscribes and the mailbox check still apply.
  if (op === "send_now") {
    if (!ctx.can("campaigns.send")) throw new Fail("Email sending permission is required.");
    const id = n(fd, "id");
    const r = id ? await run("UPDATE messages SET status='queued', error=NULL WHERE id=? AND workspace_id=? AND status IN ('queued','paused')", [id, ctx.ws.id]) : null;
    if (!r?.affectedRows) throw new Fail("Only a waiting or on-hold email can be sent now.");
    const { deliver } = await import("@/lib/mail");
    try { await deliver(id!, true); } catch (e) {
      if (!(e instanceof SendingDeferred)) throw e;
      await enqueue("message.send", { id }, { wsId: ctx.ws.id, dedupe: `msg:${id}:policy:${+e.decision.resumeAt!}` });
      return { ok: "Queued. Daily quota and sending hours apply to Send now too; it will resume automatically." };
    }
    const m = await one("SELECT status, error FROM messages WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
    if (m?.status === "sent") return { ok: "Sent." };
    throw new Fail(`Not sent: ${m?.error || "it is back in the queue"}.`);
  }
  // A chosen set of failed emails (the Email logs list, a campaign page): rebuilt with today's data and sent again.
  if (op === "resend_ids") {
    if (!ctx.can("campaigns.send")) throw new Fail("Email sending permission is required.");
    const ids = idList(fd);
    const c = ids.length ? await requeue(`m.workspace_id=? AND m.id IN (?) AND ${RETRYABLE}`, [ctx.ws.id, ids], true) : 0;
    if (!c) return { ok: "No retryable emails remain. Correct an address, or archive the handled ones." };
    return { ok: `${c} failed emails queued to send again with the latest course links.` };
  }
  throw new Fail("Unknown action.");
}

/**
 * Bulk actions for the rows ticked in the Email log. Each op only touches emails in the state it applies to
 * (failed ones for archive/restore/delete, waiting ones for pause/resume/cancel); sent emails are never changed.
 */
export const bulkEmails = act(async (slug: string, _p: Result, fd: FormData) => {
  try {
    const ctx = await wsAction(slug, "campaigns.manage", "send.bulk");
    const op = s(fd, "op"), ids = fd.getAll("ids").map(Number).filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, 5000);
    if (!ids.length) throw new Fail("Tick at least one email.");
    let c = 0;
    if (op === "archive" || op === "restore" || op === "delete") c = await fileFailures(ctx.ws.id, op, ids);
    else if (op === "pause") c = (await run("UPDATE messages SET status='paused', error=NULL WHERE workspace_id=? AND id IN (?) AND status='queued'", [ctx.ws.id, ids])).affectedRows;
    else if (op === "resume") c = await requeue("m.workspace_id=? AND m.id IN (?) AND m.status='paused'", [ctx.ws.id, ids]);
    else if (op === "cancel") c = (await run("UPDATE messages SET status='skipped', error='Cancelled by you' WHERE workspace_id=? AND id IN (?) AND status IN ('queued','paused')", [ctx.ws.id, ids])).affectedRows;
    else throw new Fail("Choose an action.");
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `email.bulk_${op}`, meta: { asked: ids.length, changed: c } });
    if (c) bump(ctx.ws.id); // teammates looking at the same lists see it too
    revalidatePath(`/w/${slug}/emails`);
    const skipped = ids.length - c;
    return { ok: `${c.toLocaleString("en-IN")} email${c === 1 ? "" : "s"} updated.${skipped ? ` ${skipped.toLocaleString("en-IN")} were not in a state this applies to and were left as they are.` : ""}` };
  } finally { forget("live"); }
});
