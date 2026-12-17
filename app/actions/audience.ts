"use server";
import { revalidatePath } from "next/cache";
import { one, run } from "@/lib/db";
import { act, Fail, s, wsAction, type Result } from "@/lib/auth";
import { parseAudience } from "@/lib/audience";

/** Saves the Audience page's filter as a segment, so the Leads list, exports and campaigns can use it. Its dates count back from the day it is used. */
export const saveAudienceSegment = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "segment.save");
  const name = s(fd, "name").slice(0, 120);
  if (!name) throw new Fail("Name the segment.");
  const audience = parseAudience(s(fd, "filter"));
  if (audience.courseId && !(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [audience.courseId, ctx.ws.id]))) throw new Fail("Course not found.");
  const filter = JSON.stringify({ kind: "audience", audience });
  const found = await one("SELECT id, name FROM segments WHERE workspace_id=? AND filter=?", [ctx.ws.id, filter]);
  if (found) return { ok: `This list is already saved as “${found.name}”` };
  await run("INSERT INTO segments (workspace_id, name, filter) VALUES (?,?,?)", [ctx.ws.id, name, filter]);
  revalidatePath(`/w/${slug}/leads`);
  return { ok: "Saved as a segment. Find it under Leads and in campaign audiences." };
});
