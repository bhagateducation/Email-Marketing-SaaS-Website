"use server";
import { revalidatePath } from "next/cache";
import { run } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { AD_CHANNELS } from "@/lib/insights";
import { clearAnalyticsCache } from "@/lib/analytics";

/** One ad-spend entry, used for ROAS, cost per lead and cost per buyer in analytics. */
export const saveAdSpend = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "ads.save");
  const intent = s(fd, "intent");
  if (intent === "delete") {
    await run("DELETE FROM ad_spend WHERE id=? AND workspace_id=?", [n(fd, "id"), ctx.ws.id]);
    clearAnalyticsCache(ctx.ws.id);
    revalidatePath(`/w/${slug}/appx-analytics`);
    return { ok: "Entry deleted" };
  }
  const day = s(fd, "spent_on"), channel = s(fd, "channel"), amount = n(fd, "amount") ?? 0, leads = n(fd, "leads");
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Fail("Choose the date of the spend.");
  if (!AD_CHANNELS.includes(channel)) throw new Fail("Choose a channel.");
  if (!(amount > 0) || amount > 1e9) throw new Fail("Enter the amount spent in rupees.");
  if (leads != null && (leads < 0 || leads > 1e7)) throw new Fail("Leads must be a positive number.");
  await run("INSERT INTO ad_spend (workspace_id, spent_on, channel, course, amount, leads, note, created_by) VALUES (?,?,?,?,?,?,?,?)",
    [ctx.ws.id, day, channel, s(fd, "course").slice(0, 160), Math.round(amount), leads, s(fd, "note").slice(0, 255) || null, ctx.user.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.spend_added", target: channel });
  clearAnalyticsCache(ctx.ws.id);
  revalidatePath(`/w/${slug}/appx-analytics`);
  return { ok: "Spend added" };
});

export const saveGoal = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "goal.save");
  const monthly = Math.max(0, Math.min(1e10, n(fd, "monthly") ?? 0));
  await run("UPDATE workspaces SET goals=? WHERE id=?", [JSON.stringify({ monthly: Math.round(monthly) }), ctx.ws.id]);
  revalidatePath(`/w/${slug}/appx-analytics`);
  revalidatePath(`/w/${slug}/growth`);
  return { ok: monthly ? "Monthly goal saved" : "Goal cleared" };
});
