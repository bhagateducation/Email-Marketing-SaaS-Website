"use server";
import { revalidatePath } from "next/cache";
import { one } from "@/lib/db";
import { act, Fail, wsAction, type Result } from "@/lib/auth";
import { OUTCOME_LABEL, parseCall } from "@/lib/calls";
import { recordCall } from "@/lib/calls-db";

/**
 * Saves the result of a call (Hot Leads detail panel or the student's profile). The form carries a random idem key made when the
 * page was drawn: pressing twice, or a resent form, stores one call only (call_logs UNIQUE (workspace_id, idem)).
 */
export const saveCall = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.call");
  const c = parseCall(Object.fromEntries(fd));
  if ("error" in c) throw new Fail(c.error);
  if (!(await one("SELECT id FROM leads WHERE id=? AND workspace_id=?", [c.leadId, ctx.ws.id]))) throw new Fail("Student not found.");
  if (c.courseId && !(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [c.courseId, ctx.ws.id]))) throw new Fail("Course not found.");
  const saved = await recordCall(ctx.ws.id, ctx.user.id, c);
  revalidatePath(`/w/${slug}/hot-leads`);
  revalidatePath(`/w/${slug}/leads/${c.leadId}`);
  return { ok: saved ? `Call saved: ${OUTCOME_LABEL[c.outcome]}` : "This call was already saved" };
});
