import { one, q, run, tx, pj, isDup, updateWsJson, type Row } from "./db";
import { bump } from "./live";
import { Fail } from "./auth";
import { activity, enroll, smartSegmentId, trigger, upsertLead } from "./domain";
import { APPX_EVENTS, applyMap, isDemoVideo, normalize, parseBody, phoneKey, razorpayEvent, parseWhen, resolveStudent, scoreBand, type AppxEvent } from "./appx-map";
import { escapeHtml, hmac, isEmail, randomToken, safeEqual, sha256 } from "./pure";
import { cleanHtml } from "./mail";
import { addSignal } from "./intent-db";
import { openSecret, sealSecret } from "./secret-box";
export { openSecret, sealSecret };

export type Integration = { token: string; secret: string; consent: boolean };
/** Sets (or, with undefined, removes) one key of the workspace's integration settings; keys saved at the same moment by another request are kept. */
export async function setIntegrationKey(wsId: number, key: string, value: unknown) {
  const stored = value && typeof value === "object" && "secret" in value ? { ...(value as Record<string, unknown>), secret: sealSecret(String((value as { secret?: unknown }).secret ?? "")) } : value;
  await updateWsJson(wsId, "integration", (cur) => { if (stored === undefined) delete cur[key]; else cur[key] = stored; });
}
/** A second receiver for any other tool (forms, payment gateways, CRMs...): its own URL and secret, plus a map from that tool's keys to ours. */
export type Hook = Integration & { map: Record<string, string> };
export async function hookFor(ws: Row): Promise<Hook> {
  const cur = pj<{ hook?: Partial<Hook> }>(ws.integration, {}).hook;
  if (cur?.token) return { token: cur.token, secret: openSecret(cur.secret), consent: cur.consent ?? true, map: cur.map ?? {} };
  const hook = { token: randomToken(16), secret: randomToken(16), consent: true, map: {} };
  const fresh = pj<{ hook?: Hook }>((await one("SELECT integration FROM workspaces WHERE id=?", [ws.id]))?.integration, {}).hook; // another request may have just made it
  if (fresh?.token) return { ...fresh, secret: openSecret(fresh.secret), map: fresh.map ?? {} };
  await setIntegrationKey(ws.id, "hook", hook);
  return hook;
}
export async function integrationFor(ws: Row): Promise<Integration> {
  const cur = pj<Partial<Integration>>(ws.integration, {});
  if (cur.token) return { token: cur.token, secret: openSecret(cur.secret), consent: cur.consent ?? true };
  const next = { token: randomToken(16), secret: randomToken(16), consent: true };
  await run("UPDATE workspaces SET integration=? WHERE id=? AND integration IS NULL", [JSON.stringify({ ...next, secret: sealSecret(next.secret) }), ws.id]);
  const saved = pj<Integration>((await one("SELECT integration FROM workspaces WHERE id=?", [ws.id]))?.integration, next);
  return { ...saved, secret: openSecret(saved.secret) };
}

type Out = { code: number; status: "processed" | "duplicate" | "rejected" | "logged" | "ignored"; note: string; leadId?: number | null };

/** Receives one Appx webhook. The URL token identifies the workspace; the optional header secret proves it is Appx. */
export async function handleAppx(token: string, event: string, raw: string, contentType: string, secretHeader: string | null, source: "appx" | "webhook" = "appx"): Promise<Out> {
  try {
    return await tx(() => processAppx(token, event, raw, contentType, secretHeader, source));
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    const ws = await one(`SELECT id FROM workspaces WHERE ${source === "webhook" ? "hook_token" : "appx_token"}=?`, [token]);
    if (ws) bump(ws.id);
    if (ws) await run("INSERT INTO inbound_events (workspace_id,source,event,status,note,body_hash,payload) VALUES (?,?,?,'rejected',?,?,?)", [ws.id,source,event,e.message.slice(0,480),sha256(event+raw),raw]);
    return { code: 200, status: "rejected", note: e.message };
  }
}

async function processAppx(token: string, event: string, raw: string, contentType: string, secretHeader: string | null, source: "appx" | "webhook"): Promise<Out> {
  if (!(event in APPX_EVENTS)) return { code: 404, status: "rejected", note: "unknown event" };
  if (!/^[a-f0-9]{32}$/.test(token)) return { code: 404, status: "rejected", note: "unknown endpoint" };
  // Indexed, exact lookup: only this business's row is read and locked.
  const ws = await one(`SELECT * FROM workspaces WHERE ${source === "webhook" ? "hook_token" : "appx_token"}=? FOR UPDATE`, [token]);
  if (!ws) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const stored = pj<Partial<Integration>>(ws.integration, {});
  const integ = source === "webhook" ? await hookFor(ws) : { token, secret: openSecret(stored.secret), consent: stored.consent ?? true };
  // A secret that was set but can no longer be opened (app key changed without APP_SECRET_OLD) must not turn into "no secret".
  const sealedButUnreadable = (v: unknown) => typeof v === "string" && v.startsWith("v2.") && !openSecret(v);
  const unreadable = sealedButUnreadable(source === "webhook" ? pj<{ hook?: { secret?: string } }>(ws.integration, {}).hook?.secret : stored.secret);
  const log = async (o: Out, payload = raw) => {
    bump(ws.id); // after the transaction commits, open pages of this business refresh
    await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, lead_id, body_hash, payload) VALUES (?,?,?,?,?,?,?,?)", [ws.id, source, event, o.status, o.note.slice(0, 480), o.leadId ?? null, sha256(event + raw), payload]);
    return o;
  };
  if (unreadable) return log({ code: 401, status: "rejected", note: "the webhook secret cannot be read with the current app key: create a new secret" }, "");
  if (integ.secret && !safeEqual(integ.secret, secretHeader)) return log({ code: 401, status: "rejected", note: "missing or wrong X-Webhook-Secret header" }, "");
  if (ws.status === "suspended") return log({ code: 403, status: "rejected", note: "workspace suspended" });
  if (raw.length > 64000) return log({ code: 413, status: "rejected", note: "payload too large" }, "");
  // Appx resends the same body on retry: treat an identical body within 24 hours as already handled.
  if (await one("SELECT id FROM inbound_events WHERE workspace_id=? AND body_hash=? AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [ws.id, sha256(event + raw)])) {
    return { code: 200, status: "duplicate", note: "already processed" };
  }
    const body = source === "webhook" ? applyMap(parseBody(raw, contentType), (integ as Hook).map) : parseBody(raw, contentType);
    // Analytics reads the stored payload, so a webhook's payload is kept under the panel's own field names.
    return await log(await apply(ws, integ, event as AppxEvent, normalize(body, event)), source === "webhook" ? JSON.stringify(body) : raw);
}

async function courseFor(wsId: number, d: ReturnType<typeof normalize>, create: boolean) {
  if (!d.courseId && !d.course) return null;
  const found = d.courseId ? await one("SELECT * FROM courses WHERE workspace_id=? AND appx_course_id=?", [wsId, d.courseId]) : null;
  const byName = found ?? (d.course ? await one("SELECT * FROM courses WHERE workspace_id=? AND name=? ORDER BY id LIMIT 1", [wsId, d.course]) : null);
  if (byName) {
    // Fill in what Appx knows. A purchase link that arrives is the latest one, so it replaces the stored link (a course's link can change in the app).
    await run("UPDATE courses SET appx_course_id=COALESCE(appx_course_id, ?), purchase_url=COALESCE(?, purchase_url), fee=IF(fee=0, ?, fee) WHERE id=?", [d.courseId || null, d.link || null, d.price || d.amount || 0, byName.id]);
    return byName;
  }
  if (!create || !d.course) return null;
  const r = await run("INSERT INTO courses (workspace_id, name, fee, purchase_url, appx_course_id, description) VALUES (?,?,?,?,?,?)", [wsId, d.course.slice(0, 160), d.price || d.amount || 0, d.link || null, d.courseId || null, d.category ? `Category: ${d.category}` : null]);
  return { id: r.insertId, name: d.course };
}

/**
 * Re-reads the webhook events already received (newest first, last 180 days) and gives every course the newest purchase link and,
 * from "course published" events, the newest price. For when a link changed in the app after the panel stored the old one.
 */
export async function refreshCourseLinks(wsId: number) {
  const courses = await q("SELECT id, name, appx_course_id, purchase_url, fee FROM courses WHERE workspace_id=?", [wsId]);
  const byId = new Map(courses.filter((c) => c.appx_course_id).map((c) => [String(c.appx_course_id), c])), byName = new Map(courses.map((c) => [String(c.name).toLowerCase(), c]));
  const seen = new Set<number>(), priced = new Set<number>();
  let links = 0, prices = 0;
  const events = await q("SELECT event, payload FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook') AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 180 DAY) ORDER BY id DESC LIMIT 5000", [wsId]);
  for (const e of events) {
    const d = normalize(parseBody(String(e.payload ?? "")), e.event);
    const c = (d.courseId && byId.get(String(d.courseId))) || (d.course && byName.get(d.course.toLowerCase()));
    if (!c) continue;
    if (d.link && !seen.has(c.id)) {
      seen.add(c.id);
      if (d.link !== c.purchase_url) { await run("UPDATE courses SET purchase_url=? WHERE id=?", [d.link.slice(0, 500), c.id]); links++; }
    }
    if (e.event === "course-published" && d.price > 0 && !priced.has(c.id)) {
      priced.add(c.id);
      if (d.price !== Number(c.fee)) { await run("UPDATE courses SET fee=? WHERE id=?", [d.price, c.id]); prices++; }
    }
  }
  return { links, prices, checked: events.length };
}

const slugTag = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const fmtDay = (d: Date, tz: string) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium" }).format(d);

/** A ready-to-review draft campaign, created once per course or test, so new content can be announced in one click. */
async function draftAnnouncement(wsId: number, name: string, subject: string, html: string, segmentId: number | null) {
  if (await one("SELECT id FROM campaigns WHERE workspace_id=? AND name=?", [wsId, name])) return false;
  await run("INSERT INTO campaigns (workspace_id, name, subject, html, segment_id) VALUES (?,?,?,?,?)", [wsId, name.slice(0, 160), subject.slice(0, 190), cleanHtml(html), segmentId]);
  return true;
}

async function apply(ws: Row, integ: Integration, event: AppxEvent, d: ReturnType<typeof normalize>): Promise<Out> {
  const wsId = ws.id as number;
  const ok = (note: string, leadId?: number | null): Out => ({ code: 200, status: "processed", note, leadId });

  if (event === "course-published") {
    if (!d.course) throw new Fail("No course title in payload (map title).");
    const existing = await courseFor(wsId, d, false);
    if (existing) await run("UPDATE courses SET name=?, fee=IF(?>0, ?, fee), purchase_url=COALESCE(?, purchase_url), active=1 WHERE id=?", [d.course.slice(0, 160), d.price, d.price, d.link || null, existing.id]);
    const course = existing ?? (await courseFor(wsId, d, true))!;
    const link = d.link || (await one("SELECT purchase_url FROM courses WHERE id=?", [course.id]))?.purchase_url || "";
    const price = d.price ? `<p><b>Fee: ₹${d.price.toLocaleString("en-IN")}</b>${d.mrp > d.price ? ` <s>₹${d.mrp.toLocaleString("en-IN")}</s> (${Math.round((1 - d.price / d.mrp) * 100)}% off)` : ""}</p>` : "";
    const drafted = await draftAnnouncement(wsId, `New course: ${d.course}`, `New on {{institute}}: ${d.course}`,
      `<p>Hi {{first_name|there}},</p><p>We have just launched <b>${escapeHtml(d.course)}</b>${d.validity ? ` with ${escapeHtml(d.validity)} access` : ""}.</p>${price}` +
      (link ? `<p><a href="${escapeHtml(link)}">See the course and enroll in the app</a></p>` : "<p>[Add the course link from your app here before sending]</p>") + "<p>Team {{institute}}</p>",
      await smartSegmentId(wsId, "never_bought"));
    return ok(`Course ${existing ? "updated" : "added"}: ${d.course}${drafted ? " · announcement draft created in Campaigns" : ""}`);
  }
  if (event === "test-uploaded") {
    const drafted = d.test ? await draftAnnouncement(wsId, `New test: ${d.test}`, `New test live: ${d.test}`,
      `<p>Hi {{first_name|there}},</p><p>A new test, <b>${escapeHtml(d.test)}</b>, is now live in the app. Attempt it this week and compare your score with other aspirants.</p><p>Team {{institute}}</p>`,
      await smartSegmentId(wsId, "test_takers")) : false;
    return { code: 200, status: "logged", note: `Test uploaded: ${d.test || "untitled"}${drafted ? " · announcement draft created in Campaigns" : ""}` };
  }

  // A student may arrive with only a phone number (Appx often sends no email, above all on video events). resolveStudent (lib/appx-map.ts)
  // picks the lead: by phone (leads.phone_key) when the name fits, else a placeholder address that is never emailed (lib/mail.ts, MAILABLE).
  const pk = phoneKey(d.phone);
  const samePhone = pk ? await q<{ id: number; email: string; name: string }>("SELECT id, email, name FROM leads WHERE workspace_id=? AND phone_key=? ORDER BY id DESC LIMIT 20", [wsId, pk]) : [];
  const emailTaken = isEmail(d.email) && !!(await one("SELECT id FROM leads WHERE workspace_id=? AND email=?", [wsId, d.email]));
  const who = resolveStudent(d, samePhone, emailTaken);
  if (!who) throw new Fail("No valid email or phone in payload (map email or phone).");
  if (who.upgradeFrom) {
    // First seen with only a phone, now with a real email: the same student keeps their history under the real address.
    try { await run("UPDATE leads SET email=? WHERE id=? AND workspace_id=?", [who.email, who.upgradeFrom, wsId]); }
    catch (e) { if (!isDup(e)) throw e; } // the address was taken meanwhile: the event goes to that lead
  }
  const email = who.email;
  // Every event that names a course adds it to the catalogue, with the app's purchase link when Appx sends one.
  const course = await courseFor(wsId, d, ["purchase", "refund", "payment-cancelled", "demo-lead"].includes(event));
  const source = { signup: "appx_signup", "demo-lead": "appx_demo", contact: "website_contact", "video-watched": "appx_video" }[event as string] ?? "appx";
  const eventTag: Record<string, string> = { signup: "app-user", "demo-lead": "demo", "payment-cancelled": "cancelled-payment", purchase: "buyer", "test-submitted": "test-taker", refund: "refunded", contact: "website-contact", "video-watched": "video-watcher" };
  const tags = [eventTag[event], d.district && `district:${slugTag(d.district)}`, d.state && `state:${slugTag(d.state)}`, d.status && `appx:${slugTag(d.status)}`].filter(Boolean).join(",");
  const lead = await upsertLead(wsId, {
    email, name: d.name, phone: d.phone, source, courseId: course?.id ?? null, tags, fillOnly: who.fillOnly,
    // Consent only for an address the payload itself carried, never for one found by phone.
    consent: who.consent && integ.consent, consentText: "Collected in your business's Appx app (institute confirms students agreed to email)",
  });
  const L = lead.id;
  // Buying intent (lib/intent.ts): video, demo-lead, test-submitted, payment-cancelled and contact each add one weighted signal.
  // apply() only runs for a new event (an identical body within 24 hours is answered "duplicate" before this), so Appx retries add none.
  // addSignal never throws. A signal is dated when the event happened (its own time, such as "16 Dec 2026, 10:11 PM" IST, R4); a missing,
  // unreadable or future time (a demo booked for later) counts from now.
  // A failed payment is often reported twice (Appx's cancelled payment and Razorpay's payment.failed, with different bodies and Appx sends no
  // payment id), so it counts once per course per hour. Other events count once per transaction id when they carry one.
  const signal = (kind: string = event, ref?: string | null) => addSignal(ws, kind, L, course?.id ?? null, parseWhen(d.when),
    ref !== undefined ? ref : event === "payment-cancelled" ? `${course?.id ?? ""}-${new Date().toISOString().slice(0, 13)}` : d.txn ? `${course?.id ?? ""}-${d.txn}` : null);
  const extra: Record<string, string> = { test_title: d.test, marks: d.marks, total_marks: d.total, amount: d.amount ? String(d.amount) : "", purchase_link: d.link };
  const key = d.txn || d.when || "";
  // Tell Meta about real purchases and leads (Conversions API), when switched on. Never fails the webhook.
  try { await (await import("./ads")).queueMetaEvent(ws, event, d, JSON.stringify(d)); } catch { /* ads are optional */ }

  switch (event) {
    case "signup": {
      if (d.note) await activity(wsId, L, "appx.signup", d.note);
      await trigger(wsId, "app.signup", L, { courseId: course?.id, extra });
      // Institutes that only run the general enquiry flow still greet new app users.
      if (lead.created && !(await one("SELECT 1 FROM workflows WHERE workspace_id=? AND trigger_type='app.signup' AND status='active'", [wsId]))) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      return ok(lead.created ? "New lead created" : "Existing lead updated", L);
    }
    case "video-watched": {
      // A demo or free video is a demo signal, any other video a video signal. The same video at the same time counts once.
      const demo = isDemoVideo(d.video, ["demo", "free"], d.isDemo);
      await signal(demo ? "demo-lead" : "video", d.when ? `v-${course?.id ?? ""}-${sha256(`${d.course}|${d.video}|${d.when}`).slice(0, 24)}` : null);
      await activity(wsId, L, "appx.video", [d.video || "Video", course?.name ?? d.course, demo && "demo video"].filter(Boolean).join(" · "));
      return ok(`Video watched${d.video ? `: ${d.video}` : ""}${demo ? " (demo)" : ""}${lead.created ? " · new lead" : ""}`, L);
    }
    case "contact":
      await signal();
      if (d.note) await activity(wsId, L, "appx.contact", d.note);
      if (lead.created) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      return ok(lead.created ? "New lead created" : "Existing lead updated", L);
    case "demo-lead": {
      await signal();
      await run("UPDATE leads SET status='demo' WHERE id=? AND status IN ('new','contacted','qualified')", [L]);
      await activity(wsId, L, "appx.demo", [d.course, d.note].filter(Boolean).join(" · "));
      const at = parseWhen(d.when);
      await trigger(wsId, "demo.booked", L, { courseId: course?.id, eventAt: at && at > new Date() ? at : null, key: `appx-demo-${course?.id ?? ""}-${key || Date.now()}`, extra });
      return ok(`Demo lead recorded${course ? `: ${course.name}` : ""}`, L);
    }
    case "purchase": {
      if (!course) throw new Fail("No course in payload (map ItemName).");
      let note = `Enrolled in ${course.name}${d.amount ? ` · ₹${d.amount}` : ""}`;
      if (d.txn && (await one("SELECT id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [wsId, d.txn]))) return { code: 200, status: "duplicate", note: `Transaction ${d.txn} already recorded`, leadId: L };
      await activity(wsId, L, "appx.purchase", [course.name, d.amount ? `₹${d.amount}` : "", d.mode, d.coupon && `coupon ${d.coupon}`, d.txn].filter(Boolean).join(" · "));
      try {
        await enroll(wsId, { leadId: L, courseId: course.id, amount: d.amount, source: "appx", paymentRef: d.txn || null });
      } catch (e) {
        if (isDup(e)) return { code: 200, status: "duplicate", note: `Transaction ${d.txn} already recorded`, leadId: L };
        if (!(e instanceof Fail)) throw e;
        note = `Renewal or repeat purchase of ${course.name}${d.amount ? ` · ₹${d.amount}` : ""}`; // already enrolled
      }
      const exp = parseWhen(d.expiry);
      if (exp && exp > new Date()) {
        // A renewal replaces the reminder for the old expiry date.
        await run(`UPDATE workflow_runs r JOIN workflows w ON w.id=r.workflow_id SET r.status='cancelled', r.note='Course renewed', r.finished_at=UTC_TIMESTAMP()
          WHERE r.workspace_id=? AND r.lead_id=? AND r.course_id=? AND r.status='running' AND w.trigger_type='course.expiring'`, [wsId, L, course.id]);
        await trigger(wsId, "course.expiring", L, { courseId: course.id, eventAt: exp, key: `exp-${course.id}-${+exp}`, extra: { ...extra, expiry_date: fmtDay(exp, ws.timezone) } });
        note += ` · access until ${fmtDay(exp, ws.timezone)}`;
      }
      return ok(note, L);
    }
    case "payment-cancelled":
      await activity(wsId, L, "appx.payment_cancelled", [d.course, d.status && `status ${d.status}`, d.amount ? `₹${d.amount}` : "", d.txn].filter(Boolean).join(" · "));
      // Do not chase someone who has since bought this course.
      if (course && (await one("SELECT 1 FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='active'", [wsId, L, course.id]))) return ok("Cancelled payment logged; lead already enrolled", L);
      await signal(); // not for a course they already own: that is no sign they are about to buy
      await trigger(wsId, "payment.cancelled", L, { courseId: course?.id, key: `appx-cancel-${course?.id ?? ""}-${key || new Date().toISOString().slice(0, 13)}`, extra });
      return ok(`Cancelled payment logged${course ? `: ${course.name}` : ""}`, L);
    case "test-submitted": {
      const sb = scoreBand(d.marks, d.total);
      if (sb) {
        // Keep only the latest score band so segments reflect current performance.
        const cur = String((await one("SELECT tags FROM leads WHERE id=?", [L]))?.tags ?? "").split(",").filter((t) => t && !t.startsWith("score:"));
        await run("UPDATE leads SET tags=? WHERE id=?", [[...cur, `score:${sb.band}`].join(",").slice(0, 490), L]);
        extra.score_percent = String(sb.pct);
      }
      await signal();
      await activity(wsId, L, "appx.test_submitted", `${d.test || "Test"}${d.marks ? `: ${d.marks}${d.total ? `/${d.total}` : ""}` : ""}${sb ? ` (${sb.pct}%)` : ""}`);
      await trigger(wsId, "test.submitted", L, { courseId: course?.id, key: `appx-test-${sha256(d.test + key).slice(0, 16)}`, extra });
      return ok(`Test result logged${sb ? `: ${sb.pct}%` : ""}`, L);
    }
    case "refund": {
      const enr = d.txn ? await one("SELECT id, course_id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [wsId, d.txn])
        : course ? await one("SELECT id, course_id FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='active' ORDER BY id DESC LIMIT 1", [wsId, L, course.id]) : null;
      await activity(wsId, L, "appx.refund", [d.course, d.amount ? `₹${d.amount}` : "", d.txn].filter(Boolean).join(" · "));
      await trigger(wsId, "payment.refunded", L, { courseId: enr?.course_id ?? course?.id, key: `refund-${d.txn || key || Date.now()}`, extra });
      if (!enr) return { code: 200, status: "logged", note: "Refund logged; no matching enrollment found", leadId: L };
      await run("UPDATE enrollments SET status='refunded', refunded_at=UTC_TIMESTAMP() WHERE id=?", [enr.id]);
      // With nothing bought any more, the pipeline label goes back from "enrolled" (a label changed by hand stays as it is).
      await run("UPDATE leads l SET l.status='qualified' WHERE l.id=? AND l.status='enrolled' AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')", [L]);
      // Their renewal reminders no longer apply.
      await run(`UPDATE workflow_runs r JOIN workflows w ON w.id=r.workflow_id SET r.status='cancelled', r.note='Refunded', r.finished_at=UTC_TIMESTAMP()
        WHERE r.workspace_id=? AND r.lead_id=? AND r.course_id=? AND r.status='running' AND w.trigger_type='course.expiring'`, [wsId, L, enr.course_id]);
      return ok("Enrollment marked as refunded", L);
    }
  }
  return { code: 200, status: "ignored", note: "nothing to do" };
}


export type Razorpay = { token: string; secret: string; consent: boolean };
/** This business's Razorpay receiver: its own URL, and the webhook secret to type into Razorpay. Created on first use. */
export async function razorpayFor(ws: Row): Promise<Razorpay> {
  const cur = pj<{ razorpay?: Partial<Razorpay> }>(ws.integration, {}).razorpay;
  if (cur?.token) return { token: cur.token, secret: openSecret(cur.secret), consent: cur.consent ?? true };
  const rz = { token: randomToken(16), secret: randomToken(16), consent: true };
  const fresh = pj<{ razorpay?: Razorpay }>((await one("SELECT integration FROM workspaces WHERE id=?", [ws.id]))?.integration, {}).razorpay;
  if (fresh?.token) return { ...fresh, secret: openSecret(fresh.secret) };
  await setIntegrationKey(ws.id, "razorpay", rz);
  return rz;
}

/** Receives one Razorpay webhook. The URL token finds the business; the X-Razorpay-Signature header (HMAC of the body with the webhook secret) proves it is Razorpay. */
export async function handleRazorpay(token: string, raw: string, signature: string | null): Promise<Out> {
  try { return await tx(() => processRazorpay(token, raw, signature)); }
  catch (e) {
    if (!(e instanceof Fail)) throw e;
    const ws = await one("SELECT id FROM workspaces WHERE rzp_token=?", [token]);
    let event = "razorpay";
    try { event = razorpayEvent(JSON.parse(raw))?.event ?? event; } catch { /* not JSON: logged as rejected below */ }
    if (ws) bump(ws.id);
    if (ws) await run("INSERT INTO inbound_events (workspace_id,source,event,status,note,body_hash,payload) VALUES (?,'razorpay',?,'rejected',?,?,?)", [ws.id,event,e.message.slice(0,480),sha256(event+raw),raw]);
    return { code: 200,status: "rejected",note: e.message };
  }
}

async function processRazorpay(token: string, raw: string, signature: string | null): Promise<Out> {
  if (!/^[a-f0-9]{32}$/.test(token)) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const ws = await one("SELECT * FROM workspaces WHERE rzp_token=? FOR UPDATE", [token]);
  if (!ws) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const rz = await razorpayFor(ws), integ: Integration = rz;
  let event = "razorpay";
  const log = async (o: Out, payload = raw) => {
    bump(ws.id); // after the transaction commits, open pages of this business refresh
    await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, lead_id, body_hash, payload) VALUES (?,?,?,?,?,?,?,?)", [ws.id, "razorpay", event, o.status, o.note.slice(0, 480), o.leadId ?? null, sha256(event + raw), payload]);
    return o;
  };
  if (!rz.secret || !signature || !safeEqual(hmac(rz.secret, raw), signature.trim())) return log({ code: 401, status: "rejected", note: "wrong or missing X-Razorpay-Signature: check the webhook secret" }, "");
  if (ws.status === "suspended") return log({ code: 403, status: "rejected", note: "workspace suspended" });
  if (raw.length > 64000) return log({ code: 413, status: "rejected", note: "payload too large" }, "");
  let m: ReturnType<typeof razorpayEvent> = null;
  try { m = razorpayEvent(JSON.parse(raw)); } catch { return log({ code: 400, status: "rejected", note: "not JSON" }, ""); }
  if (!m) return { code: 200, status: "ignored", note: "event not used" }; // other Razorpay events are acknowledged and left alone
  event = m.event;
  if (await one("SELECT id FROM inbound_events WHERE workspace_id=? AND body_hash=? AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [ws.id, sha256(event + raw)])) return { code: 200, status: "duplicate", note: "already processed" };
  return log(await apply(ws, integ, m.event, normalize(m.body, m.event)), JSON.stringify(m.body));
}
