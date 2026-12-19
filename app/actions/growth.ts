"use server";
import { revalidatePath } from "next/cache";
import { run } from "@/lib/db";
import { act, n, wsAction, type Result } from "@/lib/auth";
import { clearAnalyticsCache } from "@/lib/analytics";

/** Analytics "Refresh data": drops the cached numbers so the page recounts every app event now instead of within the next minute. */
export const refreshAnalytics = act(async (slug: string) => {
  const ctx = await wsAction(slug, "reports.view", "analytics.refresh");
  clearAnalyticsCache(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Analytics recounted with the latest data." };
});

export const saveGoal = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "goal.save", { premium: true });
  const monthly = Math.max(0, Math.min(1e10, n(fd, "monthly") ?? 0));
  await run("UPDATE workspaces SET goals=? WHERE id=?", [JSON.stringify({ monthly: Math.round(monthly) }), ctx.ws.id]);
  revalidatePath(`/w/${slug}/appx-analytics`);
  revalidatePath(`/w/${slug}/growth`);
  return { ok: monthly ? "Monthly goal saved" : "Goal cleared" };
});
