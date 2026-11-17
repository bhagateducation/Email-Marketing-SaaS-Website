import { one, run, pj, isDup, type Row } from "./db";
import { Fail } from "./auth";
import { activity, enroll, trigger, upsertLead } from "./domain";
import { APPX_EVENTS, normalize, parseBody, type AppxEvent } from "./appx-map";
import { isEmail, randomToken, sha256 } from "./pure";

export type Integration = { token: string; secret: string; consent: boolean };
export async function integrationFor(ws: Row): Promise<Integration> {
  const cur = pj<Partial<Integration>>(ws.integration, {});
  if (cur.token) return { token: cur.token, secret: cur.secret ?? "", consent: cur.consent ?? true };
  const next = { token: randomToken(16), secret: randomToken(16), consent: true };
  await run("UPDATE workspaces SET integration=? WHERE id=? AND integration IS NULL", [JSON.stringify(next), ws.id]);
  return pj<Integration>((await one("SELECT integration FROM workspaces WHERE id=?", [ws.id]))?.integration, next);
}

type Out = { code: number; status: "processed" | "duplicate" | "rejected" | "logged" | "ignored"; note: string; leadId?: number | null };

/** Receives one Appx webhook. The URL token identifies the workspace; the optional header secret proves it is Appx. */
export async function handleAppx(token: string, event: string, raw: string, contentType: string, secretHeader: string | null): Promise<Out> {
  if (!(event in APPX_EVENTS)) return { code: 404, status: "rejected", note: "unknown event" };
  if (!/^[a-f0-9]{32}$/.test(token)) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const ws = await one("SELECT * FROM workspaces WHERE JSON_VALUE(integration, '$.token')=?", [token]);
  if (!ws) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const integ = pj<Integration>(ws.integration, { token, secret: "", consent: true });
  const log = async (o: Out, payload = raw) => {
    await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, lead_id, body_hash, payload) VALUES (?, 'appx', ?,?,?,?,?,?)", [ws.id, event, o.status, o.note.slice(0, 480), o.leadId ?? null, sha256(event + raw), payload.slice(0, 20000)]);
    return o;
  };
  if (integ.secret && secretHeader !== integ.secret) return log({ code: 401, status: "rejected", note: "missing or wrong X-Webhook-Secret header" }, "");
  if (ws.status === "suspended") return log({ code: 403, status: "rejected", note: "workspace suspended" });
  if (raw.length > 64000) return log({ code: 413, status: "rejected", note: "payload too large" }, "");
  // Appx resends the same body on retry: treat an identical body within 24 hours as already handled.
  if (await one("SELECT id FROM inbound_events WHERE workspace_id=? AND body_hash=? AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [ws.id, sha256(event + raw)])) {
    return { code: 200, status: "duplicate", note: "already processed" };
  }
  try {
    return await log(await apply(ws, integ, event as AppxEvent, normalize(parseBody(raw, contentType))));
  } catch (e) {
    // Expected refusals (plan limit, bad email) are answered 200 so Appx does not retry forever; they show in the log.
    if (e instanceof Fail) return log({ code: 200, status: "rejected", note: e.message });
    throw e;
  }
}

async function courseFor(wsId: number, d: ReturnType<typeof normalize>, create: boolean) {
  if (!d.courseId && !d.course) return null;
  const found = d.courseId ? await one("SELECT * FROM courses WHERE workspace_id=? AND appx_course_id=?", [wsId, d.courseId]) : null;
  const byName = found ?? (d.course ? await one("SELECT * FROM courses WHERE workspace_id=? AND name=? ORDER BY id LIMIT 1", [wsId, d.course]) : null);
  if (byName) {
    // Fill in what Appx knows and we do not, without overwriting edits made in the dashboard.
    await run("UPDATE courses SET appx_course_id=COALESCE(appx_course_id, ?), purchase_url=COALESCE(purchase_url, ?) WHERE id=?", [d.courseId || null, d.link || null, byName.id]);
    return byName;
  }
  if (!create || !d.course) return null;
  const r = await run("INSERT INTO courses (workspace_id, name, fee, purchase_url, appx_course_id, description) VALUES (?,?,?,?,?,?)", [wsId, d.course.slice(0, 160), d.price || d.amount || 0, d.link || null, d.courseId || null, d.category ? `Category: ${d.category}` : null]);
  return { id: r.insertId, name: d.course };
}

async function apply(ws: Row, integ: Integration, event: AppxEvent, d: ReturnType<typeof normalize>): Promise<Out> {
  const wsId = ws.id as number;
  const ok = (note: string, leadId?: number | null): Out => ({ code: 200, status: "processed", note, leadId });

  if (event === "course-published") {
    if (!d.course) throw new Fail("No course title in payload (map {{title}} or {{courseName}}).");
    const existing = await courseFor(wsId, d, false);
    if (existing) {
      await run("UPDATE courses SET name=?, fee=IF(?>0, ?, fee), purchase_url=COALESCE(?, purchase_url), active=1 WHERE id=?", [d.course.slice(0, 160), d.price, d.price, d.link || null, existing.id]);
      return ok(`Course updated: ${d.course}`);
    }
    await courseFor(wsId, d, true);
    return ok(`Course added: ${d.course}`);
  }
  if (event === "test-uploaded") return { code: 200, status: "logged", note: `Test uploaded: ${d.test || "untitled"}` };

  if (!isEmail(d.email)) throw new Fail("No valid email in payload (map {{email}} or {{userEmail}}).");
  const course = await courseFor(wsId, d, event === "purchase" || event === "refund");
  const source = { signup: "appx_signup", "demo-lead": "appx_demo", contact: "website_contact" }[event as string] ?? "appx";
  const lead = await upsertLead(wsId, {
    email: d.email, name: d.name, phone: d.phone, source, courseId: course?.id ?? null, tags: d.district ? `district:${d.district.toLowerCase()}` : "",
    consent: integ.consent, consentText: "Collected in the institute's Appx app (institute confirms students agreed to email)",
  });
  const L = lead.id;
  const extra = { test_title: d.test, marks: d.marks, total_marks: d.total, amount: d.amount ? String(d.amount) : "", purchase_link: d.link };
  const key = d.txn || d.when || "";

  switch (event) {
    case "signup":
    case "contact":
      if (d.note) await activity(wsId, L, `appx.${event}`, d.note);
      if (lead.created) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      return ok(lead.created ? "New lead created" : "Existing lead updated", L);
    case "demo-lead": {
      await run("UPDATE leads SET status='demo' WHERE id=? AND status IN ('new','contacted','qualified')", [L]);
      await activity(wsId, L, "appx.demo", [d.course, d.note].filter(Boolean).join(" · "));
      const at = d.when ? new Date(d.when) : null;
      if (lead.created) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      await trigger(wsId, "demo.booked", L, { courseId: course?.id, eventAt: at && !isNaN(+at) ? at : null, key: `appx-demo-${key || Date.now()}` });
      return ok("Demo lead recorded", L);
    }
    case "purchase": {
      if (!course) throw new Fail("No course in payload (map {{itemName}} or {{courseId}}).");
      if (d.txn && (await one("SELECT id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [wsId, d.txn]))) return { code: 200, status: "duplicate", note: `Transaction ${d.txn} already recorded`, leadId: L };
      try {
        await enroll(wsId, { leadId: L, courseId: course.id, amount: d.amount, source: "appx", paymentRef: d.txn || null });
      } catch (e) {
        if (e instanceof Fail) return ok("Already enrolled in this course; purchase logged", L); // renewal or second purchase
        if (isDup(e)) return { code: 200, status: "duplicate", note: `Transaction ${d.txn} already recorded`, leadId: L };
        throw e;
      }
      return ok(`Enrolled in ${course.name}${d.amount ? ` · ₹${d.amount}` : ""}`, L);
    }
    case "payment-cancelled":
      await activity(wsId, L, "appx.payment_cancelled", [d.course, d.amount ? `₹${d.amount}` : "", d.txn].filter(Boolean).join(" · "));
      // Do not chase someone who has since bought this course.
      if (course && (await one("SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='active'", [wsId, L, course.id]))) return ok("Cancelled payment logged; lead already enrolled", L);
      await trigger(wsId, "payment.cancelled", L, { courseId: course?.id, key: `appx-cancel-${key || Date.now()}`, extra });
      return ok("Cancelled payment logged", L);
    case "test-submitted":
      await activity(wsId, L, "appx.test_submitted", `${d.test || "Test"}${d.marks ? `: ${d.marks}${d.total ? `/${d.total}` : ""}` : ""}`);
      await trigger(wsId, "test.submitted", L, { courseId: course?.id, key: `appx-test-${sha256(d.test + key).slice(0, 16)}`, extra });
      return ok("Test result logged", L);
    case "refund": {
      const enr = d.txn ? await one("SELECT id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [wsId, d.txn])
        : course ? await one("SELECT id FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='active' ORDER BY id DESC LIMIT 1", [wsId, L, course.id]) : null;
      if (!enr) return { code: 200, status: "logged", note: "Refund logged; no matching enrollment found", leadId: L };
      await run("UPDATE enrollments SET status='refunded', refunded_at=UTC_TIMESTAMP() WHERE id=?", [enr.id]);
      await activity(wsId, L, "appx.refund", [d.course, d.amount ? `₹${d.amount}` : "", d.txn].filter(Boolean).join(" · "));
      return ok("Enrollment marked as refunded", L);
    }
  }
  return { code: 200, status: "ignored", note: "nothing to do" };
}
