import { one, q, run, tx, pj, isDup, updateWsJson, type Row } from "./db";
import { bump } from "./live";
import { Fail } from "./auth";
import { activity, enroll, smartSegmentId, trigger, upsertLead } from "./domain";
import { applyMap, CLASS_EVENTS, courseOfVideo, isAppxEvent, isDemoVideo, normalize, parseBody, pick, razorpayEvent, parseWhen, scoreBand, SLIM_EVENTS, slimBody, eventsOff, type AppxEvent } from "./appx-map";
import { addSignals, rescore } from "./scores";
import { escapeHtml, hmac, isEmail, randomToken, safeEqual, sha256 } from "./pure";
import { cleanHtml } from "./mail";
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
  // Other providers may already occupy this JSON column. Merge only missing fields,
  // and keep the first token even when several admins open setup at the same time.
  const saved = await updateWsJson<Integration>(ws.id, "integration", (settings) => {
    if (settings.token) return;
    settings.token = randomToken(16);
    settings.secret ??= sealSecret(randomToken(16));
    settings.consent ??= false;
  });
  return { token: saved.token, secret: openSecret(saved.secret), consent: saved.consent ?? true };
}

type Out = { code: number; status: "processed" | "duplicate" | "rejected" | "logged" | "ignored"; note: string; leadId?: number | null };

/** Exercise the actual receiver without retaining sample data, announcements, or queued sends.
 * handleAppx uses the ambient transaction. A savepoint also works inside an existing transaction. */
export async function previewWebhook(integ: Integration, event: AppxEvent, sample: Record<string, string>, source: "appx" | "webhook") {
  return tx(async (c) => {
    await c.query("SAVEPOINT sample_webhook");
    try {
      const { status, note } = await handleAppx(integ.token, event, JSON.stringify(sample), "application/json", integ.secret || null, source);
      return { status, note };
    } finally {
      await c.query("ROLLBACK TO SAVEPOINT sample_webhook");
      await c.query("RELEASE SAVEPOINT sample_webhook");
    }
  });
}

/** Receives one Appx webhook. The URL token identifies the workspace; the optional header secret proves it is Appx. */
export async function handleAppx(token: string, event: string, raw: string, contentType: string, secretHeader: string | null, source: "appx" | "webhook" = "appx"): Promise<Out> {
  if (event === "video-watched") return handleVideo(token, raw, contentType, secretHeader, source);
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

/** The endpoint's settings, and why this call must be refused (wrong secret, suspended business), if it must. */
async function checkSender(ws: Row, secretHeader: string | null, source: "appx" | "webhook"): Promise<{ integ: Integration | Hook; deny: Out | null }> {
  const stored = pj<Partial<Integration> & { hook?: { secret?: string } }>(ws.integration, {});
  const integ = source === "webhook" ? await hookFor(ws) : { token: stored.token ?? "", secret: openSecret(stored.secret), consent: stored.consent ?? true };
  // A secret that was set but can no longer be opened (app key changed without APP_SECRET_OLD) must not turn into "no secret".
  const sealed: unknown = source === "webhook" ? stored.hook?.secret : stored.secret;
  const no = (code: number, note: string) => ({ integ, deny: { code, status: "rejected", note } as Out });
  if (typeof sealed === "string" && sealed.startsWith("v2.") && !openSecret(sealed)) return no(401, "the webhook secret cannot be read with the current app key: create a new secret");
  if (integ.secret && !safeEqual(integ.secret, secretHeader)) return no(401, "missing or wrong X-Webhook-Secret header");
  if (ws.status === "suspended") return no(403, "workspace suspended");
  return { integ, deny: null };
}

/**
 * "Video watched" arrives far more often than every other event together (thousands an hour in the evening), so it has its own light path:
 * the business's row is not locked, so sales and signups never wait behind videos, and a view updates one row in video_views instead of
 * adding a row to the event log that analytics reads. Refusals are logged, the same reason at most once in 10 minutes.
 */
async function handleVideo(token: string, raw: string, contentType: string, secretHeader: string | null, source: "appx" | "webhook"): Promise<Out> {
  if (!/^[a-f0-9]{32}$/.test(token)) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const ws = await one(`SELECT id, status, integration FROM workspaces WHERE ${source === "webhook" ? "hook_token" : "appx_token"}=?`, [token]);
  if (!ws) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const { integ, deny } = await checkSender(ws, secretHeader, source);
  let out: Out;
  if (deny) out = deny;
  // A switched-off event is acknowledged (so the app does not retry) and dropped: nothing is stored or counted.
  else if (eventsOff(ws.integration).has("video-watched")) return { code: 200, status: "ignored", note: "this event is switched off" };
  else if (raw.length > 64000) out = { code: 413, status: "rejected", note: "payload too large" };
  else try {
    const body = parseBody(raw, contentType);
    return await recordVideo(ws, integ, normalize(source === "webhook" ? applyMap(body, (integ as Hook).map) : body, "video-watched"));
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    out = { code: 200, status: "rejected", note: e.message };
  }
  const note = out.note.slice(0, 480);
  if (!(await one("SELECT id FROM inbound_events WHERE workspace_id=? AND source=? AND status='rejected' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) AND event='video-watched' AND note=? LIMIT 1", [ws.id, source, note]))) {
    await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, body_hash, payload) VALUES (?,?,'video-watched','rejected',?,?,?)", [ws.id, source, note, sha256("video-watched" + raw), out.code === 200 ? raw : ""]);
    bump(ws.id);
  }
  return out;
}

async function recordVideo(ws: Row, integ: Integration, d: ReturnType<typeof normalize>): Promise<Out> {
  const wsId = ws.id as number, title = d.video.slice(0, 190), digits = d.phone.replace(/\D/g, "").slice(-10);
  if (!title) throw new Fail("No video title in payload (map videoTitle).");
  let lead: Row | null = null;
  if (isEmail(d.email)) lead = await one("SELECT id, phone FROM leads WHERE workspace_id=? AND email=?", [wsId, d.email]);
  else if (digits.length === 10) {
    // No email: the phone finds the student, but only when it belongs to exactly one (brothers and sisters share numbers).
    const same = await q("SELECT id, phone FROM leads WHERE workspace_id=? AND phone_key=? LIMIT 2", [wsId, digits]);
    if (same.length === 1) lead = same[0];
  }
  if (!lead) {
    if (!isEmail(d.email)) throw new Fail("No valid email in payload (map email or userEmail).");
    // Not tagged "app-user": someone who bought long ago would then count as "signed up, not bought" and get sales emails.
    lead = await upsertLead(wsId, { email: d.email, name: d.name, phone: d.phone, source: "appx", tags: "video-watcher", consent: integ.consent,
      consentText: "Collected in your business's Appx app (institute confirms students agreed to email)" });
  } else if (!lead.phone && d.phone) await run("UPDATE leads SET phone=? WHERE id=? AND (phone IS NULL OR phone='')", [d.phone, lead.id]);
  const name = courseOfVideo(d.course).slice(0, 160);
  const course = name ? await one("SELECT id FROM courses WHERE workspace_id=? AND name=? ORDER BY id LIMIT 1", [wsId, name]) : null;
  const sent = parseWhen(d.when), now = new Date(), at = sent && sent < now ? sent : now;
  at.setMilliseconds(0); // DATETIME keeps whole seconds; a resend must compare as equal, not later
  // Appx resends the same view on retry: only a later time counts as watching again. "views" comes first because MariaDB assigns left to right.
  await run(`INSERT INTO video_views (workspace_id, lead_id, video_key, course_id, course, title, demo, first_at, last_at) VALUES (?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE views = views + IF(VALUES(last_at) > last_at, 1, 0), course_id = COALESCE(VALUES(course_id), course_id), first_at = LEAST(first_at, VALUES(first_at)), last_at = GREATEST(last_at, VALUES(last_at))`,
    [wsId, lead.id, sha256(`${name}\n${title}`.toLowerCase()), course?.id ?? null, name, title, isDemoVideo(title) ? 1 : 0, at, at]);
  await rescore(wsId, [lead.id]);
  return { code: 200, status: "processed", note: `Video watched: ${title}`, leadId: lead.id };
}

async function processAppx(token: string, event: string, raw: string, contentType: string, secretHeader: string | null, source: "appx" | "webhook"): Promise<Out> {
  if (!isAppxEvent(event)) return { code: 404, status: "rejected", note: "unknown event" };
  if (!/^[a-f0-9]{32}$/.test(token)) return { code: 404, status: "rejected", note: "unknown endpoint" };
  // Indexed, exact lookup: only this business's row is read and locked.
  const ws = await one(`SELECT * FROM workspaces WHERE ${source === "webhook" ? "hook_token" : "appx_token"}=? FOR UPDATE`, [token]);
  if (!ws) return { code: 404, status: "rejected", note: "unknown endpoint" };
  const { integ, deny } = await checkSender(ws, secretHeader, source);
  const rawHash = sha256(event + raw);
  const log = async (o: Out, payload = raw, hash = rawHash) => {
    bump(ws.id); // after the transaction commits, open pages of this business refresh
    // Test results and demo sign-ups are most of all calls: only the fields the panel reads back are kept (see slimBody).
    const kept = SLIM_EVENTS.has(event) && (o.status === "processed" || o.status === "logged") ? slimBody(payload) : payload;
    await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, lead_id, body_hash, payload) VALUES (?,?,?,?,?,?,?,?)", [ws.id, source, event, o.status, o.note.slice(0, 480), o.leadId ?? null, hash, kept]);
    return o;
  };
  if (deny) return log(deny, deny.code === 401 ? "" : raw);
  // A switched-off event is acknowledged (so the app does not retry) and dropped: nothing is stored, counted or turned into a student.
  if (eventsOff(ws.integration).has(event as AppxEvent)) return { code: 200, status: "ignored", note: "this event is switched off" };
  if (raw.length > 64000) return log({ code: 413, status: "rejected", note: "payload too large" }, "");
  const parsed = parseBody(raw, contentType);
  // Retries can arrive in a different key order or encoding. Keep checking the
  // original raw hash too for deliveries received just before this deployment.
  const hash = sha256(JSON.stringify([event, Object.keys(parsed).sort().map((k) => [k, parsed[k]])]));
  if (await one("SELECT id FROM inbound_events WHERE workspace_id=? AND body_hash IN (?,?) AND source=? AND event=? AND status IN ('processed','logged') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) LIMIT 1", [ws.id, hash, rawHash, source, event])) {
    return { code: 200, status: "duplicate", note: "already processed" };
  }
  const body = source === "webhook" ? applyMap(parsed, (integ as Hook).map) : parsed;
  if (Object.hasOwn(CLASS_EVENTS, event)) {
    const title = pick(body, "title", "classTitle");
    if (!title) throw new Fail("No class title in payload (map title).");
    const note = [title, pick(body, "courseName"), pick(body, "subject"), pick(body, "category"), pick(body, "datetime", "time")].filter(Boolean).join(" · ");
    return log({ code: 200, status: "logged", note }, JSON.stringify(body), hash);
  }
  // Analytics reads the stored payload, so a webhook's payload is kept under the panel's own field names.
  return log(await apply(ws, integ, event, normalize(body, event)), source === "webhook" ? JSON.stringify(body) : raw, hash);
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
    const d = normalize(parseBody(String(e.payload ?? "")));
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
  // Even a retry with different metadata must not create a second lead, edit a
  // course, change a score or enqueue an ad conversion for an existing payment.
  if (event === "purchase" && d.txn) {
    const existing = await one("SELECT lead_id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [ws.id, d.txn]);
    if (existing) return { code: 200, status: "duplicate", note: `Transaction ${d.txn} already recorded`, leadId: existing.lead_id };
  }
  const out = await applyEvent(ws, integ, event, d);
  if (out.leadId) await rescore(ws.id, [out.leadId]);
  return out;
}

async function applyEvent(ws: Row, integ: Integration, event: AppxEvent, d: ReturnType<typeof normalize>): Promise<Out> {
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

  if (!isEmail(d.email)) throw new Fail("No valid email in payload (map email or userEmail).");
  // Every event that names a course adds it to the catalogue, with the app's purchase link when Appx sends one.
  const course = await courseFor(wsId, d, ["purchase", "refund", "payment-cancelled", "demo-lead"].includes(event));
  const source = { signup: "appx_signup", "demo-lead": "appx_demo", contact: "website_contact" }[event as string] ?? "appx";
  const eventTag: Record<string, string> = { signup: "app-user", "demo-lead": "demo", "payment-cancelled": "cancelled-payment", purchase: "buyer", "test-submitted": "test-taker", refund: "refunded", contact: "website-contact" };
  const tags = [eventTag[event], d.district && `district:${slugTag(d.district)}`, d.state && `state:${slugTag(d.state)}`, d.status && `appx:${slugTag(d.status)}`].filter(Boolean).join(",");
  const lead = await upsertLead(wsId, {
    email: d.email, name: d.name, phone: d.phone, source, courseId: course?.id ?? null, tags,
    consent: integ.consent, consentText: "Collected in your business's Appx app (institute confirms students agreed to email)",
  });
  const L = lead.id;
  await addSignals(wsId, L, event, d, course?.name ?? d.course);
  const extra: Record<string, string> = { test_title: d.test, marks: d.marks, total_marks: d.total, amount: d.amount ? String(d.amount) : "", purchase_link: d.link };
  const key = d.txn || d.when || "";

  switch (event) {
    case "signup": {
      if (d.note) await activity(wsId, L, "appx.signup", d.note);
      await trigger(wsId, "app.signup", L, { courseId: course?.id, extra });
      // Institutes that only run the general enquiry flow still greet new app users.
      if (lead.created && !(await one("SELECT 1 FROM workflows WHERE workspace_id=? AND trigger_type='app.signup' AND status='active'", [wsId]))) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      return ok(lead.created ? "New lead created" : "Existing lead updated", L);
    }
    case "contact":
      if (d.note) await activity(wsId, L, "appx.contact", d.note);
      if (lead.created) await trigger(wsId, "lead.created", L, { courseId: course?.id });
      return ok(lead.created ? "New lead created" : "Existing lead updated", L);
    case "demo-lead": {
      await run("UPDATE leads SET status='demo' WHERE id=? AND status IN ('new','contacted','qualified')", [L]);
      await activity(wsId, L, "appx.demo", [d.course, d.note].filter(Boolean).join(" · "));
      const at = parseWhen(d.when);
      await trigger(wsId, "demo.booked", L, { courseId: course?.id, eventAt: at && at > new Date() ? at : null, key: `appx-demo-${course?.id ?? ""}-${key || Date.now()}`, extra });
      return ok(`Demo lead recorded${course ? `: ${course.name}` : ""}`, L);
    }
    case "purchase": {
      if (!course) throw new Fail("No course in payload (map ItemName).");
      let note = `Enrolled in ${course.name}${d.amount ? ` · ₹${d.amount}` : ""}`;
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
      await activity(wsId, L, "appx.test_submitted", `${d.test || "Test"}${d.marks ? `: ${d.marks}${d.total ? `/${d.total}` : ""}` : ""}${sb ? ` (${sb.pct}%)` : ""}`);
      await trigger(wsId, "test.submitted", L, { courseId: course?.id, key: `appx-test-${sha256(d.test + key).slice(0, 16)}`, extra });
      return ok(`Test result logged${sb ? `: ${sb.pct}%` : ""}`, L);
    }
    case "refund": {
      const enr = d.txn ? await one("SELECT id, course_id, lead_id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [wsId, d.txn])
        : course ? await one("SELECT id, course_id FROM enrollments WHERE workspace_id=? AND lead_id=? AND course_id=? AND status='active' ORDER BY id DESC LIMIT 1", [wsId, L, course.id]) : null;
      if (enr && d.txn && Number(enr.lead_id) !== Number(L)) throw new Fail("Refund email does not match the enrolled student for this transaction.");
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
  return log(await apply(ws, integ, m.event, normalize(m.body)), JSON.stringify(m.body));
}
