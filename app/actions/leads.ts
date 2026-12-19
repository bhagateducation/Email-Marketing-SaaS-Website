"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { one, q, run, pj } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { forgetStudents } from "@/lib/memo";
import { withLimit } from "@/lib/billing";
import { activity, deleteLeads, enroll, LEAD_STATUSES, trigger, upsertLead, validateManualEnrollment, type LeadFilter } from "@/lib/domain";
import { isEmail } from "@/lib/pure";
import { parseCsv } from "@/lib/csv";

const cleanTags = (t: string) => [...new Set(t.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))].join(",").slice(0, 490);

export const saveLead = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.save");
  const id = n(fd, "id"), status = s(fd, "status") || "new";
  if (!LEAD_STATUSES.includes(status)) throw new Fail("Pick a valid status.");
  const courseId = n(fd, "course_id");
  if (courseId && !(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [courseId, ctx.ws.id]))) throw new Fail("Course not found.");
  if (id) {
    const r = await run("UPDATE leads SET name=?, phone=?, status=?, course_id=?, tags=? WHERE id=? AND workspace_id=?", [s(fd, "name").slice(0, 120), s(fd, "phone").slice(0, 30) || null, status, courseId, cleanTags(s(fd, "tags")), id, ctx.ws.id]);
    if (!r.affectedRows) throw new Fail("Lead not found.");
    await activity(ctx.ws.id, id, "lead.updated", `Updated by ${ctx.user.name}`);
  } else {
    const consent = fd.get("consent") === "on";
    const lead = await upsertLead(ctx.ws.id, { email: s(fd, "email"), name: s(fd, "name").slice(0, 120), phone: s(fd, "phone").slice(0, 30), source: "manual", status, courseId, tags: s(fd, "tags"), consent, consentText: `Recorded by ${ctx.user.email}` });
    if (!lead.created) {
      forgetStudents(ctx.ws.id);
      revalidatePath(`/w/${slug}/leads`);
      revalidatePath(`/w/${slug}/leads/${lead.id}`);
      throw new Fail("A lead with this email already exists. It has been updated with the details you entered.");
    }
    await trigger(ctx.ws.id, "lead.created", lead.id, { courseId });
  }
  forgetStudents(ctx.ws.id);
  revalidatePath(`/w/${slug}/leads`);
  if (id) revalidatePath(`/w/${slug}/leads/${id}`);
  revalidatePath(`/w/${slug}/customers`);
  return { ok: id ? "Lead updated" : "Lead added" };
});

export const addNote = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.note");
  const id = n(fd, "id"), note = s(fd, "note");
  if (!note) throw new Fail("Write a note first.");
  if (!id || !(await one("SELECT id FROM leads WHERE id=? AND workspace_id=?", [id, ctx.ws.id]))) throw new Fail("Lead not found.");
  await activity(ctx.ws.id, id, "note", `${ctx.user.name}: ${note}`);
  revalidatePath(`/w/${slug}/leads/${id}`);
  return { ok: "Note added" };
});

/** How a sales call went (Hot leads page). */
export const saveCall = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.call");
  const fresh = await (await import("@/lib/call-log")).logCall(ctx.ws.id, { leadId: n(fd, "id") ?? 0, outcome: s(fd, "outcome"), course: s(fd, "course"), note: s(fd, "note"), userId: ctx.user.id, userName: ctx.user.name, idem: s(fd, "idem") });
  forgetStudents(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: fresh ? "Call saved" : "This call was already saved" };
});
export const removeCall = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.call");
  await (await import("@/lib/call-log")).undoCall(ctx.ws.id, n(fd, "call") ?? 0);
  forgetStudents(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Call removed" };
});

/** Follow-up call on a cancelled payment: tag call:done or call:later on the lead (or clear it), logged on the student's history. */
export const setCallStatus = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.call");
  const id = n(fd, "id"), v = s(fd, "v");
  if (!["done", "later", ""].includes(v)) throw new Fail("Pick a call status.");
  const r = await run("UPDATE leads SET tags = TRIM(BOTH ',' FROM CONCAT_WS(',', NULLIF(TRIM(BOTH ',' FROM REPLACE(REPLACE(CONCAT(',', COALESCE(tags,''), ','), ',call:done,', ','), ',call:later,', ',')), ''), ?)) WHERE id=? AND workspace_id=?", [v ? `call:${v}` : null, id, ctx.ws.id]);
  if (!r.affectedRows) throw new Fail("Student not found.");
  await activity(ctx.ws.id, id!, "lead.updated", `${ctx.user.name}: call ${v === "done" ? "done" : v === "later" ? "to try later" : "status cleared"}`);
  forgetStudents(ctx.ws.id);
  revalidatePath(`/w/${slug}/appx-analytics`);
  return { ok: v === "done" ? "Marked as called" : v === "later" ? "Marked to call later" : "Call status cleared" };
});

export const deleteLead = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.delete");
  const id = n(fd, "id");
  const lead = await one("SELECT email FROM leads WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!lead) throw new Fail("Lead not found.");
  await deleteLeads(ctx.ws.id, [id!]); // with enrollments, emails and history; opt-outs stay in suppressions
  forgetStudents(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "lead.deleted", target: `lead:${id}` });
  redirect(`/${slug}/leads`);
});

export const saveSegment = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "segment.save");
  const name = s(fd, "name");
  if (!name) throw new Fail("Name the segment.");
  const f = pj<LeadFilter>(s(fd, "filter"), {});
  const filter: LeadFilter = { q: f.q, status: f.status, source: f.source, course_id: f.course_id, tag: f.tag, consent: f.consent, smart: f.smart, bought: f.bought, bought_course: f.bought_course, not_course: f.not_course };
  await run("INSERT INTO segments (workspace_id, name, filter) VALUES (?,?,?)", [ctx.ws.id, name.slice(0, 120), JSON.stringify(filter)]);
  revalidatePath(`/w/${slug}/leads`);
  return { ok: "Segment saved" };
});
export const deleteSegment = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "segment.delete");
  const id = n(fd, "id");
  if (await one("SELECT id FROM campaigns WHERE workspace_id=? AND segment_id=? AND status IN ('draft','scheduled','sending') LIMIT 1", [ctx.ws.id, id])) {
    throw new Fail("This segment is used by an active campaign. Change or remove the campaign audience first.");
  }
  await run("DELETE FROM segments WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  revalidatePath(`/w/${slug}/leads`);
});

const FIELDS = ["email", "name", "phone", "source", "tags", "status"] as const;
export const importLeads = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "leads.edit", "lead.import");
  const rows = parseCsv(s(fd, "csv"));
  const map = pj<Record<string, number>>(s(fd, "mapping"), {});
  if (rows.length < 2) throw new Fail("The file has no data rows.");
  if (rows.length > 5001) throw new Fail("Import up to 5,000 rows at a time.");
  if (!(map.email >= 0)) throw new Fail("Choose which column holds the email address.");
  const consent = fd.get("consent") === "on";
  const courseId = n(fd, "course_id");
  if (courseId && !(await one("SELECT id FROM courses WHERE id=? AND workspace_id=?", [courseId, ctx.ws.id]))) throw new Fail("Course not found.");

  const seen = new Map<string, string[]>(), invalid: string[][] = [];
  rows.slice(1).forEach((r, i) => {
    const get = (f: (typeof FIELDS)[number]) => (map[f] >= 0 ? (r[map[f]] ?? "").trim() : "");
    const email = get("email").toLowerCase(), line = String(i + 2);
    if (!isEmail(email)) return invalid.push([line, email, "Invalid or missing email"]);
    if (seen.has(email)) return invalid.push([line, email, "Duplicate of an earlier row in this file"]);
    const status = get("status").toLowerCase();
    seen.set(email, [email, get("name").slice(0, 120), get("phone").slice(0, 30), LEAD_STATUSES.includes(status) ? status : "new", (get("source") || "import").slice(0, 60), cleanTags(get("tags"))]);
  });
  const emails = [...seen.keys()];
  if (!emails.length) throw new Fail("No valid rows found. Check the email column.");
  const existing = new Set((await q("SELECT email FROM leads WHERE workspace_id=? AND email IN (?)", [ctx.ws.id, emails])).map((r) => r.email));
  const created = emails.filter((e) => !existing.has(e)).length;
  // One locked check for the whole file, then a single bulk upsert.
  await withLimit(ctx.ws.id, "contacts", created, async (c) => {
    const saved = new Map((await q("SELECT email, tags FROM leads WHERE workspace_id=? AND email IN (?) FOR UPDATE", [ctx.ws.id, emails], c)).map((row) => [String(row.email).toLowerCase(), String(row.tags)]));
    const values = emails.map((e) => { const [email, name, phone, status, source, tags] = seen.get(e)!; return [ctx.ws.id, email, name, phone || null, status, source, cleanTags([saved.get(e) ?? "", tags].join(",")), consent ? 1 : 0, consent ? new Date() : null, consent ? `Import by ${ctx.user.email}` : null, courseId]; });
    for (let i = 0; i < values.length; i += 500) {
      await c.query(
        `INSERT INTO leads (workspace_id, email, name, phone, status, source, tags, consent, consent_at, consent_text, course_id) VALUES ?
         ON DUPLICATE KEY UPDATE name = IF(VALUES(name)='', name, VALUES(name)), phone = COALESCE(VALUES(phone), phone),
           tags = VALUES(tags), course_id = COALESCE(VALUES(course_id), course_id),
           consent_at = IF(VALUES(consent)=1 AND consent=0, VALUES(consent_at), consent_at), consent_text = IF(VALUES(consent)=1 AND consent=0, VALUES(consent_text), consent_text),
           consent = GREATEST(consent, VALUES(consent))`,
        [values.slice(i, i + 500)],
      );
    }
  });
  // Anyone who opted out or bounced before stays opted out, whatever the file says.
  await run("UPDATE leads l JOIN suppressions sp ON sp.workspace_id=l.workspace_id AND sp.email=l.email SET l.unsubscribed_at = COALESCE(l.unsubscribed_at, sp.created_at) WHERE l.workspace_id=? AND sp.reason='unsubscribe'", [ctx.ws.id]);
  const r = await run("INSERT INTO imports (workspace_id, user_id, filename, total, created_n, updated_n, invalid_n, invalid_rows) VALUES (?,?,?,?,?,?,?,?)", [
    ctx.ws.id, ctx.user.id, s(fd, "filename").slice(0, 180), rows.length - 1, created, emails.length - created, invalid.length, JSON.stringify(invalid.slice(0, 5000)),
  ]);
  forgetStudents(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "lead.imported", target: `import:${r.insertId}`, meta: { created, updated: emails.length - created, invalid: invalid.length } });
  redirect(`/${slug}/leads/import?done=${r.insertId}`);
});

export const recordEnrollment = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "enrollments.manage", "enrollment.record");
  const email = s(fd, "email").toLowerCase();
  // Validate every referenced option before creating a student.
  const { courseId, offerId, batchId, amount } = await validateManualEnrollment(ctx.ws.id, {
    courseId: n(fd, "course_id"), offerId: n(fd, "offer_id"), batchId: n(fd, "batch_id"), amount: n(fd, "amount"),
  });
  let lead = n(fd, "lead_id") ? await one("SELECT id FROM leads WHERE id=? AND workspace_id=?", [n(fd, "lead_id"), ctx.ws.id]) : await one("SELECT id FROM leads WHERE email=? AND workspace_id=?", [email, ctx.ws.id]);
  if (!lead) {
    if (!isEmail(email)) throw new Fail("Enter the student's email address.");
    lead = await upsertLead(ctx.ws.id, { email, name: s(fd, "name"), source: "manual", courseId });
  }
  await enroll(ctx.ws.id, { leadId: lead.id, courseId, batchId, offerId, amount, source: "manual" });
  forgetStudents(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "enrollment.recorded", target: `lead:${lead.id}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Enrollment recorded. Pending admission reminders for this course were stopped." };
});

/** Bulk action on selected students: change status, add or remove a tag, or delete. Ids are always re-checked against the workspace. */
export const bulkLeads = act(async (slug: string, _p: Result, fd: FormData) => {
  const op = s(fd, "op"), text = cleanTags(s(fd, "text")).split(",")[0] ?? "";
  const ctx = await wsAction(slug, "leads.edit", `lead.bulk_${op.split(":")[0]}`);
  const ids = [...new Set(fd.getAll("ids").map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 1000);
  if (!ids.length) throw new Fail("Select at least one student.");
  const mine = (await q("SELECT id FROM leads WHERE workspace_id=? AND id IN (?)", [ctx.ws.id, ids])).map((r) => r.id as number);
  if (!mine.length) throw new Fail("Those students were not found.");
  let msg: string;
  if (op.startsWith("status:") && LEAD_STATUSES.includes(op.slice(7))) {
    await run("UPDATE leads SET status=? WHERE workspace_id=? AND id IN (?)", [op.slice(7), ctx.ws.id, mine]);
    msg = `Status set to “${op.slice(7)}” for ${mine.length}`;
  } else if (op === "tag" || op === "untag") {
    if (!text) throw new Fail("Type the tag.");
    if (op === "tag") await run("UPDATE leads SET tags = TRIM(BOTH ',' FROM CONCAT_WS(',', NULLIF(tags,''), ?)) WHERE workspace_id=? AND id IN (?) AND NOT FIND_IN_SET(?, tags)", [text, ctx.ws.id, mine, text]);
    else await run("UPDATE leads SET tags = TRIM(BOTH ',' FROM REPLACE(CONCAT(',', tags, ','), CONCAT(',', ?, ','), ',')) WHERE workspace_id=? AND id IN (?)", [text, ctx.ws.id, mine]);
    msg = `${op === "tag" ? "Tagged" : "Removed tag from"} ${mine.length}`;
  } else if (op === "delete") {
    await deleteLeads(ctx.ws.id, mine.map(Number)); // with enrollments, emails and history; opt-outs stay in suppressions
    msg = `Deleted ${mine.length}`;
  } else throw new Fail("Choose an action.");
  forgetStudents(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `lead.bulk_${op.split(":")[0]}`, target: `${mine.length} leads` });
  revalidatePath(`/w/${slug}/leads`); revalidatePath(`/w/${slug}/customers`);
  return { ok: `${msg} student${mine.length === 1 ? "" : "s"}.` };
});
