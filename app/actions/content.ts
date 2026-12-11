"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { one, run, isDup } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { withLimit } from "@/lib/billing";
import { activity, claimOffer, defaultPage, PAGE_TYPES, type PageContent } from "@/lib/domain";
import { cleanHtml } from "@/lib/mail";
import { randomToken, slugify, zonedToUtc } from "@/lib/pure";

const owned = async (table: "courses" | "batches" | "offers", id: number | null, wsId: number) =>
  id ? !!(await one(`SELECT id FROM ${table} WHERE id=? AND workspace_id=?`, [id, wsId])) : true;

// ---------------------------------------------------------------- courses & batches
/** Courses page "Refresh from app": newest purchase links and prices from the webhook events already received. */
export const refreshCourses = act(async (slug: string) => {
  const ctx = await wsAction(slug, "courses.manage", "course.refresh");
  const r = await (await import("@/lib/appx")).refreshCourseLinks(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  if (!r.checked) return { ok: "No app or webhook events received yet. Links update by themselves as soon as events arrive." };
  return { ok: r.links || r.prices ? `Updated ${r.links} purchase links and ${r.prices} prices from the latest app data.` : "Every course already has the latest link and price." };
});
export const saveCourse = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "courses.manage", "course.save");
  const id = n(fd, "id"), name = s(fd, "name").slice(0, 160), fee = Math.max(0, n(fd, "fee") ?? 0), link = s(fd, "purchase_url");
  if (!name) throw new Fail("Enter a course name.");
  if (link && !/^https:\/\/\S+$/.test(link)) throw new Fail("The purchase link must start with https://");
  const category = s(fd, "category").slice(0, 80), kind = ["course", "test", "digital", "other"].includes(s(fd, "kind")) ? s(fd, "kind") : null;
  fd.set("description", [category ? `Category: ${category}` : "", s(fd, "description").replace(/^Category:.*$/m, "").trim()].filter(Boolean).join("\n"));
  if (id) await run("UPDATE courses SET name=?, description=?, fee=?, purchase_url=?, kind=?, active=? WHERE id=? AND workspace_id=?", [name, s(fd, "description").slice(0, 2000), fee, link.slice(0, 500) || null, kind, fd.get("active") === "on" ? 1 : 0, id, ctx.ws.id]);
  else await run("INSERT INTO courses (workspace_id, name, description, fee, purchase_url, kind) VALUES (?,?,?,?,?,?)", [ctx.ws.id, name, s(fd, "description").slice(0, 2000), fee, link.slice(0, 500) || null, kind]);
  revalidatePath(`/w/${slug}/courses`);
});
/** The switch in the Courses list: on = active, off = inactive (no automatic emails for it, its queued ones are dropped). */
export const setCourseActive = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "courses.manage", "course.save");
  const id = n(fd, "id"), on = fd.get("on") === "1";
  if (!id || !(await owned("courses", id, ctx.ws.id))) throw new Fail("Course not found.");
  await run("UPDATE courses SET active=? WHERE id=? AND workspace_id=?", [on ? 1 : 0, id, ctx.ws.id]);
  revalidatePath(`/w/${slug}/courses`);
  return { ok: on ? "Course is active again. New emails for it will go." : "Course switched off. No more emails go for it." };
});
/** Bulk switch for the courses ticked in the list: same rules as the single switch. */
export const bulkCourses = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "courses.manage", "course.save");
  const op = s(fd, "op"), ids = fd.getAll("ids").map(Number).filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, 2000);
  if (!ids.length) throw new Fail("Tick at least one course.");
  if (op !== "on" && op !== "off") throw new Fail("Choose an action.");
  const r = await run("UPDATE courses SET active=? WHERE workspace_id=? AND id IN (?)", [op === "on" ? 1 : 0, ctx.ws.id, ids]);
  revalidatePath(`/w/${slug}/courses`);
  return { ok: `${r.affectedRows} course${r.affectedRows === 1 ? "" : "s"} ${op === "on" ? "switched on: new emails for them will go" : "switched off: no more emails go for them"}.` };
});
export const saveBatch = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "courses.manage", "batch.save");
  const id = n(fd, "id"), courseId = n(fd, "course_id"), name = s(fd, "name").slice(0, 160);
  if (!name || !courseId) throw new Fail("Enter a batch name and choose a course.");
  if (!(await owned("courses", courseId, ctx.ws.id))) throw new Fail("Course not found.");
  const start = zonedToUtc(s(fd, "start_date"), ctx.ws.timezone);
  const vals = [courseId, name, start, n(fd, "seats"), n(fd, "fee"), s(fd, "mode") === "offline" ? "offline" : s(fd, "mode") === "hybrid" ? "hybrid" : "online"];
  if (id) await run("UPDATE batches SET course_id=?, name=?, start_date=?, seats=?, fee=?, mode=?, launch_notified=IF(start_date <=> ?, launch_notified, 0) WHERE id=? AND workspace_id=?", [...vals, start, id, ctx.ws.id]);
  else await run("INSERT INTO batches (course_id, name, start_date, seats, fee, mode, workspace_id) VALUES (?,?,?,?,?,?,?)", [...vals, ctx.ws.id]);
  revalidatePath(`/w/${slug}/courses`);
});

// ---------------------------------------------------------------- landing pages
export const createPage = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "pages.manage", "page.create");
  const type = s(fd, "type"), title = s(fd, "title").slice(0, 180);
  if (!PAGE_TYPES[type] || !title) throw new Fail("Choose a page type and enter a title.");
  const [courseId, batchId, offerId] = [n(fd, "course_id"), n(fd, "batch_id"), n(fd, "offer_id")];
  if (!(await owned("courses", courseId, ctx.ws.id)) || !(await owned("batches", batchId, ctx.ws.id)) || !(await owned("offers", offerId, ctx.ws.id))) throw new Fail("Linked record not found.");
  if (["scholarship", "offer"].includes(type) && !offerId) throw new Fail("Offer and scholarship pages need a linked offer. Create the offer first.");
  const batch = batchId ? await one("SELECT start_date FROM batches WHERE id=? AND workspace_id=?", [batchId, ctx.ws.id]) : null;
  const content = { ...defaultPage(type, title), eventAt: batch?.start_date ? new Date(batch.start_date).toISOString() : null };
  let pageSlug = slugify(title) || "page";
  for (let i = 0; ; i++) {
    try {
      const r = await run("INSERT INTO pages (workspace_id, slug, type, title, draft, course_id, batch_id, offer_id, preview_token) VALUES (?,?,?,?,?,?,?,?,?)", [ctx.ws.id, pageSlug, type, title, JSON.stringify(content), courseId, batchId, offerId, randomToken(16)]);
      redirect(`/${slug}/pages/${r.insertId}`);
    } catch (e) {
      if (!isDup(e) || i > 3) throw e;
      pageSlug = `${pageSlug.slice(0, 50)}-${randomToken(2)}`;
    }
  }
});

function readContent(fd: FormData, tz: string): PageContent {
  const headline = s(fd, "headline").slice(0, 160);
  if (!headline) throw new Fail("The page needs a headline.");
  const at = zonedToUtc(s(fd, "eventAt"), tz);
  return {
    headline, subheadline: s(fd, "subheadline").slice(0, 300), body: cleanHtml(s(fd, "body")).slice(0, 20000),
    highlights: s(fd, "highlights").split("\n").map((x) => x.trim().slice(0, 140)).filter(Boolean).slice(0, 8),
    cta: s(fd, "cta").slice(0, 40) || "Submit", consent: s(fd, "consent").slice(0, 250), eventAt: at ? at.toISOString() : null,
    checkout: fd.get("checkout") === "on", askPhone: fd.get("askPhone") === "on", seoTitle: s(fd, "seoTitle").slice(0, 70), seoDescription: s(fd, "seoDescription").slice(0, 160),
  };
}
export const savePage = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "pages.manage", "page.save");
  const id = n(fd, "id");
  const page = await one("SELECT id, status FROM pages WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!page) throw new Fail("Page not found.");
  const content = readContent(fd, ctx.ws.timezone);
  if (content.checkout && !(await one("SELECT c.id FROM pages p JOIN courses c ON c.id=p.course_id AND c.workspace_id=p.workspace_id WHERE p.id=? AND p.workspace_id=? AND c.purchase_url IS NOT NULL AND c.purchase_url <> ''", [id, ctx.ws.id]))) throw new Fail("Add the course purchase link (Courses & batches) before sending students to it.");
  const intent = s(fd, "intent");
  if (intent === "publish") {
    const publish = (c?: import("mysql2/promise").PoolConnection) => run("UPDATE pages SET title=?, draft=?, published=?, status='published', published_at=UTC_TIMESTAMP() WHERE id=? AND workspace_id=?", [s(fd, "title").slice(0, 180) || content.headline, JSON.stringify(content), JSON.stringify(content), id, ctx.ws.id], c);
    // Re-publishing an already live page does not use another slot.
    if (page.status === "published") await publish();
    else await withLimit(ctx.ws.id, "pages", 1, (c) => publish(c));
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "page.published", target: `page:${id}` });
  } else {
    await run("UPDATE pages SET title=?, draft=? WHERE id=? AND workspace_id=?", [s(fd, "title").slice(0, 180) || content.headline, JSON.stringify(content), id, ctx.ws.id]);
  }
  revalidatePath(`/w/${slug}/pages`, "layout");
  return { ok: intent === "publish" ? "Published. The live page now shows this version." : "Draft saved. The live page is unchanged until you publish." };
});
export const setPageStatus = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "pages.manage", "page.status");
  const id = n(fd, "id");
  if (s(fd, "to") === "delete") await run("DELETE FROM pages WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  else await run("UPDATE pages SET status='draft' WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  revalidatePath(`/w/${slug}/pages`, "layout");
  if (s(fd, "to") === "delete") redirect(`/${slug}/pages`);
  return { ok: "Page unpublished" };
});

// ---------------------------------------------------------------- offers
export const saveOffer = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "offers.manage", "offer.save");
  const id = n(fd, "id"), name = s(fd, "name").slice(0, 160), type = s(fd, "type"), value = n(fd, "value") ?? 0;
  if (!name) throw new Fail("Name the offer.");
  if (!["percent", "fixed", "early_bird", "scholarship"].includes(type)) throw new Fail("Choose an offer type.");
  if (value <= 0 || (type !== "fixed" && value > 100)) throw new Fail(type === "fixed" ? "Enter a discount amount above zero." : "Enter a percentage between 1 and 100.");
  const courseId = n(fd, "course_id");
  if (!(await owned("courses", courseId, ctx.ws.id))) throw new Fail("Course not found.");
  const [starts, ends] = [zonedToUtc(s(fd, "starts_at"), ctx.ws.timezone), zonedToUtc(s(fd, "ends_at"), ctx.ws.timezone)];
  if (starts && ends && ends <= starts) throw new Fail("The end date must be after the start date.");
  if (type === "early_bird" && !ends) throw new Fail("Early-bird pricing needs an end date.");
  const max = n(fd, "max_redemptions");
  if (max !== null && max < 1) throw new Fail("Redemption limit must be at least 1, or leave it empty for no limit.");
  const code = s(fd, "code").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40) || null;
  const vals = [name, type, value, code, courseId, starts, ends, max, s(fd, "eligibility").slice(0, 250)];
  try {
    if (id) {
      // Changing the end date re-arms the expiry reminder; a new end date in the future reopens an expired offer.
      await run("UPDATE offers SET name=?, type=?, value=?, code=?, course_id=?, starts_at=?, ends_at=?, max_redemptions=?, eligibility=?, expiry_notified=IF(ends_at <=> ?, expiry_notified, 0), status=IF(status='expired' AND (? IS NULL OR ? > UTC_TIMESTAMP()), 'active', status) WHERE id=? AND workspace_id=?", [...vals, ends, ends, ends, id, ctx.ws.id]);
    } else await run("INSERT INTO offers (name, type, value, code, course_id, starts_at, ends_at, max_redemptions, eligibility, workspace_id) VALUES (?,?,?,?,?,?,?,?,?,?)", [...vals, ctx.ws.id]);
  } catch (e) {
    if (isDup(e)) throw new Fail("Another offer already uses that coupon code.");
    throw e;
  }
  revalidatePath(`/w/${slug}/offers`);
});
export const toggleOffer = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "offers.manage", "offer.toggle");
  await run("UPDATE offers SET status = IF(status='active', 'paused', 'active') WHERE id=? AND workspace_id=? AND status IN ('active','paused')", [n(fd, "id"), ctx.ws.id]);
  revalidatePath(`/w/${slug}/offers`);
});
export const reviewScholarship = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "scholarships.review", "scholarship.review");
  const id = n(fd, "id"), decision = s(fd, "decision") === "approve" ? "approved" : "rejected";
  const app = await one("SELECT * FROM scholarship_applications WHERE id=? AND workspace_id=? AND status='pending'", [id, ctx.ws.id]);
  if (!app) throw new Fail("This application was already reviewed.");
  if (decision === "approved") {
    const res = await claimOffer(ctx.ws.id, app.offer_id, app.lead_id);
    if (res === "unavailable") throw new Fail("This scholarship has no places left or is no longer active.");
  }
  await run("UPDATE scholarship_applications SET status=?, reviewer_id=?, reviewed_at=UTC_TIMESTAMP(), note=? WHERE id=? AND workspace_id=? AND status='pending'", [decision, ctx.user.id, s(fd, "note").slice(0, 480), id, ctx.ws.id]);
  await activity(ctx.ws.id, app.lead_id, `scholarship.${decision}`, `Reviewed by ${ctx.user.name}`);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `scholarship.${decision}`, target: `application:${id}` });
  revalidatePath(`/w/${slug}/offers`);
  return { ok: `Application ${decision}` };
});
