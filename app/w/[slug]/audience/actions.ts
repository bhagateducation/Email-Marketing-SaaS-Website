"use server";
import { revalidatePath } from "next/cache";
import { act, Fail, s, wsAction, type Result } from "@/lib/auth";
import { readAudience } from "@/lib/audience";
import { one, run } from "@/lib/db";
import { readScope } from "@/lib/scope";

export const saveAudience = act(async (slug: string, _prev: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "segment.save");
  if (!ctx.can("leads.view")) throw new Fail("You do not have permission to view this list.");
  const name = s(fd, "name").slice(0, 120), rule = readAudience(s(fd, "rule"));
  if (!name) throw new Fail("Name this segment.");
  if (!rule || rule.scope !== await readScope() || rule.tz !== ctx.ws.timezone) throw new Fail("Run the filters again before saving.");
  if (rule.filters.course && !await one("SELECT id FROM courses WHERE workspace_id=? AND id=?", [ctx.ws.id, Number(rule.filters.course)])) throw new Fail("Course not found.");
  await run("INSERT INTO segments (workspace_id, name, filter) VALUES (?,?,?)", [ctx.ws.id, name, JSON.stringify({ audience: JSON.stringify(rule) })]);
  revalidatePath(`/w/${slug}/leads`);
  revalidatePath(`/w/${slug}/campaigns`);
  return { ok: "Segment saved. Choose it in Leads or Campaigns." };
});
