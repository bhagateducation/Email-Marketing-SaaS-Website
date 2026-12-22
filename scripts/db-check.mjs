// Database checks for the email pipeline, settings and billing, run against a THROWAWAY local MariaDB (never the live one).
//   docker run -d --name emp-testdb -e MARIADB_ROOT_PASSWORD=testroot -e MARIADB_DATABASE=emp_test -p 33306:3306 mariadb:11
//   TEST_DATABASE_URL=mysql://root:testroot@127.0.0.1:33306/emp_test npm run test:db
// It drops every table in that database first, so it refuses any host other than this computer.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

const ROOT = process.cwd().split("\\").join("/");
const URL_ = process.env.TEST_DATABASE_URL || "";
if (!/^mysql:\/\/[^@]+@(127\.0\.0\.1|localhost)(:\d+)?\//.test(URL_)) { console.error("Set TEST_DATABASE_URL to a local throwaway database (127.0.0.1 or localhost). This script drops its tables."); process.exit(2); }
const req = createRequire(ROOT + "/package.json");
const { createJiti } = req("jiti");
Object.assign(process.env, {
  DATABASE_URL: URL_, DISABLE_JOBS: "1", APP_SECRET: "t".repeat(48), APP_URL: "http://localhost:3000",
  SEED_PASSWORD: "Test-Only-Pass-9!", NODE_ENV: "test", SMTP_HOST: "", SMTP_USER: "", SMTP_PASS: "", MAIL_SIMULATE: "", RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "",
});
const jiti = createJiti(ROOT + "/", { alias: { "@": ROOT }, moduleCache: true });
const L = (p) => jiti.import(`${ROOT}/lib/${p}.ts`);

const db = await L("db"), { boot } = await L("boot");
const { q, one, run } = db;
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name, e.message]); } };

// Fresh schema, as production builds it.
for (const t of (await q("SELECT table_name t FROM information_schema.tables WHERE table_schema=DATABASE()")).map((r) => r.t ?? r.TABLE_NAME)) await run(`DROP TABLE IF EXISTS \`${t}\``);
await boot();
const ver = await db.getSetting("schema_version", 0);

const ws = (await run("INSERT INTO workspaces (name, slug, timezone, status, automail) VALUES ('Test Inst', 'test-inst', 'Asia/Kolkata', 'active', ?)", [JSON.stringify({ on: true, types: { "batch.launch": true, "payment.refunded": true } })])).insertId;
const course = (await run("INSERT INTO courses (workspace_id, name, fee, purchase_url) VALUES (?, 'NDA 2027', 999, 'https://x.test/buy-old')", [ws])).insertId;
const lead = async (email, status = "new") => (await run("INSERT INTO leads (workspace_id, email, name, status, course_id, consent) VALUES (?,?,?,?,?,1)", [ws, email, email.split("@")[0], status, course])).insertId;

await check("schema built through the latest migration (recovery and sending engine present)", async () => {
  assert.equal(Number(ver), Math.max(...Object.keys((await L("schema")).MIGRATIONS).map(Number)));
  for (const [table, column] of [["messages", "step_id"], ["messages", "reviewed_at"], ["campaigns", "schedule_version"], ["workflow_runs", "next_run_at"]]) {
    assert.ok(await one("SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?", [table, column]));
  }
  for (const table of ["email_send_days", "email_engine_state"]) assert.ok(await one("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?", [table]));
});

await check("manual enrollment rejects invalid options and amounts before student creation", async () => {
  const { validateManualEnrollment } = await L("domain");
  const other = (await run("INSERT INTO courses(workspace_id,name,fee) VALUES (?,'Other course',100)", [ws])).insertId;
  const batch = (await run("INSERT INTO batches(workspace_id,course_id,name) VALUES (?,?,'Other batch')", [ws, other])).insertId;
  const offer = (await run("INSERT INTO offers(workspace_id,course_id,name,type,value) VALUES (?,?,'Other offer','fixed',10)", [ws, other])).insertId;
  const good = await validateManualEnrollment(ws, { courseId: course, batchId: null, offerId: null, amount: 0 });
  assert.equal(good.amount, 0);
  await assert.rejects(validateManualEnrollment(ws, { courseId: course, batchId: batch, offerId: null, amount: 10 }), /batch does not belong/);
  await assert.rejects(validateManualEnrollment(ws, { courseId: course, batchId: null, offerId: offer, amount: 10 }), /offer for this course/);
  await assert.rejects(validateManualEnrollment(ws, { courseId: course, batchId: null, offerId: null, amount: -1 }), /valid amount/);
  await assert.rejects(validateManualEnrollment(ws, { courseId: course, batchId: null, offerId: null, amount: null }), /valid amount/);
});

await check("daily quota is atomic across workers; sleeping jobs retain retries; raising quota wakes immediately", async () => {
  const engine = await L("sending-engine"), { enqueue, tick } = await L("jobs");
  const policy = { dailyLimit: 2, window: false, start: "09:00", end: "18:00" };
  const wid = (await run("INSERT INTO workspaces(name,slug,timezone,status,mailprefs) VALUES ('Quota','quota-test','UTC','active',?)", [JSON.stringify({ sending: policy })])).insertId;
  const ids = [];
  for (let i=0; i<3; i++) ids.push((await run("INSERT INTO messages(workspace_id,to_email,subject,html,track) VALUES (?,'quota@x.test','Quota','<p>Hi</p>',?)", [wid, `${i}e`.padEnd(32,"e")])).insertId);
  const attempts = await Promise.allSettled(ids.map(id => engine.claimSendingSlot(id)));
  assert.equal(attempts.filter(r => r.status === "fulfilled" && r.value).length, 2);
  const waiting = ids[attempts.findIndex(r => r.status === "rejected" && r.reason instanceof engine.SendingDeferred)];
  assert.ok(waiting);
  await enqueue("message.send", { id: waiting }, { wsId: wid, dedupe: "quota-sleep-test" });
  await tick(25);
  assert.equal((await one("SELECT attempts FROM jobs WHERE dedupe='quota-sleep-test'")).attempts, 0);
  assert.equal((await engine.sendingStatus(wid)).used, 2);
  await db.updateWsJson(wid, "mailprefs", cur => ({ ...cur, sending: { ...policy, dailyLimit: 3 } }));
  await engine.refreshSendingEngine(wid);
  assert.equal((await engine.sendingStatus(wid)).allowed, true);
  assert.equal(await engine.claimSendingSlot(waiting), true);
  const tomorrow = await engine.sendingStatus(wid, new Date(Date.now()+86400000));
  assert.equal(tomorrow.used, 0); assert.equal(tomorrow.allowed, true);
});

await check("orphaned queued email is rescued even when another email has a pending job", async () => {
  const wid = (await run("INSERT INTO workspaces(name,slug,timezone,status) VALUES ('Rescue','rescue-test','UTC','active')")).insertId;
  const ids = [];
  for (let i = 0; i < 2; i++) ids.push((await run("INSERT INTO messages(workspace_id,to_email,subject,html,track,status,updated_at) VALUES (?,'rescue@x.test','Rescue','<p>Hi</p>',?,'queued',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 20 MINUTE))", [wid, `${i}r`.padEnd(32, "r")])).insertId);
  await (await L("jobs")).enqueue("message.send", { id: ids[0] }, { wsId: wid, dedupe: `msg:${ids[0]}` });
  await (await L("mail")).rescueSends();
  for (const id of ids) assert.equal(Number((await one("SELECT COUNT(*) n FROM jobs WHERE workspace_id=? AND type='message.send' AND status='pending' AND JSON_VALUE(payload, '$.id')=?", [wid, id])).n), 1);
});

await check("event pagination includes rows beyond the former fixed limit", async () => {
  const wid = (await run("INSERT INTO workspaces(name,slug,timezone,status) VALUES ('Events','events-test','UTC','active')")).insertId;
  const values = Array.from({ length: 1000 }, (_, i) => [wid, `event-${i}`]);
  for (let batch = 0; batch < 6; batch++) {
    await run("INSERT INTO inbound_events(workspace_id,source,event,status,body_hash,payload) VALUES ?", [values.map(([workspace, hash]) => [workspace, "appx", "signup", "processed", `${hash}-${batch}`, "{}"])]);
  }
  const rows = await (await L("event-pages")).eventPages("SELECT id,event,created_at,payload FROM inbound_events WHERE workspace_id=?", [wid]);
  assert.equal(rows.length, 6000);
});

await check("local day starts at the correct midnight across DST", async () => {
  const { startOfDay } = await L("reports");
  assert.equal(startOfDay("America/New_York", new Date("2026-03-08T16:00:00Z")).toISOString(), "2026-03-08T05:00:00.000Z");
  assert.equal(startOfDay("America/New_York", new Date("2026-11-01T17:00:00Z")).toISOString(), "2026-11-01T04:00:00.000Z");
});

await check("historical chart SQL buckets both DST offsets by event timestamp", async () => {
  const { zoneOffsetSql } = await L("pure");
  const expr = zoneOffsetSql("America/New_York", "v.at", new Date("2026-03-07T00:00:00Z"), new Date("2026-03-10T00:00:00Z"));
  const rows = await q(`SELECT DATE_FORMAT(CONVERT_TZ(v.at,'+00:00',${expr}), '%Y-%m-%d %H:%i') local_time FROM
    (SELECT CAST('2026-03-08 04:30:00' AS DATETIME) at UNION ALL SELECT CAST('2026-03-08 05:30:00' AS DATETIME) UNION ALL SELECT CAST('2026-03-08 07:30:00' AS DATETIME)) v`);
  assert.deepEqual(rows.map((r) => r.local_time), ["2026-03-07 23:30", "2026-03-08 00:30", "2026-03-08 03:30"]);
  const fall = zoneOffsetSql("America/New_York", "v.at", new Date("2026-10-31T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
  const repeated = await q(`SELECT DATE_FORMAT(CONVERT_TZ(v.at,'+00:00',${fall}), '%Y-%m-%d %H:%i') local_time FROM
    (SELECT CAST('2026-11-01 05:30:00' AS DATETIME) at UNION ALL SELECT CAST('2026-11-01 06:30:00' AS DATETIME)) v`);
  assert.deepEqual(repeated.map((r) => r.local_time), ["2026-11-01 01:30", "2026-11-01 01:30"]);
});

await check("failed daily report is not marked sent and can retry", async () => {
  const wid = (await run("INSERT INTO workspaces(name,slug,timezone,status,mailprefs) VALUES ('Report','report-test','UTC','active',?)", [JSON.stringify({ daily: { on: true, to: "report@x.test", time: "00:00" } })])).insertId;
  const { dailyReports } = await L("reports");
  await dailyReports();
  await dailyReports();
  const saved = JSON.parse((await one("SELECT mailprefs FROM workspaces WHERE id=?", [wid])).mailprefs);
  assert.ok(!saved.last);
  assert.equal(Number((await one("SELECT COUNT(*) n FROM messages WHERE to_email='report@x.test' AND status='failed'")).n), 2);
});

await check("campaign queues hot, warm, then regular leads", async () => {
  const wid = (await run("INSERT INTO workspaces(name,slug,timezone,status) VALUES ('Priority','priority-test','UTC','active')")).insertId;
  const cold = (await run("INSERT INTO leads(workspace_id,email,name,consent,status,tags) VALUES (?,'cold@x.test','Cold',1,'new','[]')", [wid])).insertId;
  const warm = (await run("INSERT INTO leads(workspace_id,email,name,consent,status,tags) VALUES (?,'warm@x.test','Warm',1,'qualified','[]')", [wid])).insertId;
  const hot = (await run("INSERT INTO leads(workspace_id,email,name,consent,status,tags) VALUES (?,'hot@x.test','Hot',1,'new','[\"appx:hot\"]')", [wid])).insertId;
  for (let i = 0; i < 101; i++) await run("INSERT INTO leads(workspace_id,email,name,consent,status,tags) VALUES (?,?,?,1,'new','[]')", [wid, `cold-${i}@x.test`, `Cold ${i}`]);
  const campaign = (await run("INSERT INTO campaigns(workspace_id,name,subject,html,status,scheduled_at,schedule_version) VALUES (?,'Priority','Hi','<p>Hello</p>','scheduled',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE),1)", [wid])).insertId;
  await (await L("domain")).sendCampaignChunk(campaign, 0, 1);
  const continuation = await one("SELECT payload FROM jobs WHERE type='campaign.send' AND workspace_id=? ORDER BY id DESC LIMIT 1", [wid]);
  assert.ok(continuation);
  const cursor = JSON.parse(continuation.payload);
  await (await L("domain")).sendCampaignChunk(campaign, cursor.after, cursor.version, cursor.rank);
  const order = (await q("SELECT lead_id FROM messages WHERE campaign_id=? ORDER BY id", [campaign])).map((r) => Number(r.lead_id));
  assert.deepEqual(order.slice(0, 3), [hot, warm, cold]);
  assert.equal(order.length, 104);
});


await check("a missing campaign segment blocks sending instead of selecting everyone", async () => {
  const { campaignAudience } = await L("domain");
  await assert.rejects(() => campaignAudience(ws, 999999999), /audience was removed/);
  assert.ok((await campaignAudience(ws, null)).where);
});

await check("address correction rolls back atomically, queues once and keeps the old suppression and failure time", async () => {
  const { correctRecipient } = await L("delivery-recovery");
  const lid = await lead("wrong-recovery@x.test");
  await run("UPDATE leads SET bounced_at=UTC_TIMESTAMP() WHERE id=?", [lid]);
  await run("INSERT INTO suppressions(workspace_id,email,reason) VALUES (?,'wrong-recovery@x.test','bounce')", [ws]);
  const mid = (await run("INSERT INTO messages(workspace_id,lead_id,to_email,subject,html,track,status,error,updated_at) VALUES (?,?,'wrong-recovery@x.test','Recovery','<p>Hi</p>',?,'bounced','550 5.1.1 missing',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))", [ws, lid, "c".repeat(32)])).insertId;
  const failureAt = (await one("SELECT updated_at FROM messages WHERE id=?", [mid])).updated_at;
  await assert.rejects(() => db.tx(async () => {
    await correctRecipient(ws, mid, "correct-recovery@x.test", 0);
    throw new Error("fixture rollback");
  }), /fixture rollback/);
  assert.equal((await one("SELECT email FROM leads WHERE id=?", [lid])).email, "wrong-recovery@x.test");
  assert.equal(Number((await one("SELECT COUNT(*) n FROM messages WHERE lead_id=?", [lid])).n), 1);
  const attempts = await Promise.allSettled([correctRecipient(ws, mid, "correct-recovery@x.test", 0), correctRecipient(ws, mid, "correct-recovery@x.test", 0)]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  const corrected = attempts.find((r) => r.status === "fulfilled").value;
  assert.equal(Number((await one("SELECT COUNT(*) n FROM jobs WHERE dedupe=?", [`msg:${corrected}`])).n), 1);
  assert.equal((await one("SELECT status FROM messages WHERE id=?", [corrected])).status, "queued");
  assert.ok(await one("SELECT 1 FROM suppressions WHERE workspace_id=? AND email='wrong-recovery@x.test'", [ws]));
  const old = await one("SELECT reviewed_at,updated_at FROM messages WHERE id=?", [mid]);
  assert.ok(old.reviewed_at);
  assert.equal(+old.updated_at, +failureAt);
});

await check("failed emails: archive, restore and delete touch only this business's failures, and a deleted one is never queued again", async () => {
  const { fileFailures, ARCHIVED, RECENT_FAILURE } = await L("delivery-recovery"), { queueMessage } = await L("mail");
  const lid = await lead("file-failure@x.test");
  const add = async (status, key, w = ws) => (await run("INSERT INTO messages(workspace_id,lead_id,to_email,subject,html,track,status,error,dedupe) VALUES (?,?,'file-failure@x.test','S','<p>Hi</p>',?,?,'x',?)", [w, lid, key.padEnd(32, "0"), status, `file:${key}`])).insertId;
  const bad = await add("failed", "a1"), sent = await add("sent", "a2"), other = await add("failed", "a3", ws + 999), ids = [bad, sent, other];
  const is = async (id, sql) => Boolean(await one(`SELECT 1 FROM messages m WHERE m.id=? AND ${sql}`, [id]));
  assert.equal(await fileFailures(ws, "archive", []), 0);
  assert.equal(await fileFailures(ws, "archive", ids), 1);
  assert.ok(await is(bad, ARCHIVED)); assert.ok(!(await is(bad, RECENT_FAILURE)));
  assert.equal(await fileFailures(ws, "restore", ids), 1);
  assert.ok(await is(bad, RECENT_FAILURE));
  assert.equal(await fileFailures(ws, "delete", ids), 1);
  assert.ok(await is(bad, "m.workspace_id IS NULL AND m.lead_id IS NULL AND m.to_email='' AND m.html IS NULL AND m.status='deleted'"));
  assert.ok(await is(sent, "m.status='sent'")); assert.ok(await is(other, "m.status='failed' AND m.reviewed_at IS NULL"));
  assert.equal(await queueMessage({ wsId: ws, leadId: lid, to: "file-failure@x.test", subject: "S", html: "<p>Hi</p>", dedupe: "file:a1" }), null);
});

await check("bulk retry uses recent failure time and excludes unknown delivery and suppressed addresses", async () => {
  const { RETRYABLE, RECENT_FAILURE } = await L("delivery-recovery");
  const lid = await lead("retry-recovery@x.test");
  const mid = (await run("INSERT INTO messages(workspace_id,lead_id,to_email,subject,html,track,status,error,created_at) VALUES (?,?,'retry-recovery@x.test','Retry','<p>Hi</p>',?,'failed','Temporary failure',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 10 DAY))", [ws, lid, "d".repeat(32)])).insertId;
  const eligible = () => one(`SELECT m.id FROM messages m WHERE m.id=? AND ${RETRYABLE} AND ${RECENT_FAILURE}`, [mid]);
  assert.ok(await eligible());
  for (const error of ["Delivery outcome unknown. Check delivery", "Not sure it was sent: connection interrupted"]) {
    await run("UPDATE messages SET error=? WHERE id=?", [error, mid]);
    assert.equal(await eligible(), null);
  }
  await run("UPDATE messages SET error='Temporary failure' WHERE id=?", [mid]);
  await run("INSERT INTO suppressions(workspace_id,email,reason) VALUES (?,'retry-recovery@x.test','unsubscribe')", [ws]);
  assert.equal(await eligible(), null);
});

await check("migration 21: 'enrolled' without an active purchase becomes 'qualified'; real buyers stay 'enrolled'", async () => {
  const a = await lead("refunded@x.test", "enrolled"), b = await lead("buyer@x.test", "enrolled");
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, source, status) VALUES (?,?,?,999,'manual','refunded')", [ws, a, course]);
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, source, status) VALUES (?,?,?,999,'manual','active')", [ws, b, course]);
  const { MIGRATIONS } = await L("schema");
  for (const sql of MIGRATIONS[21]) await run(sql);
  assert.equal((await one("SELECT status FROM leads WHERE id=?", [a])).status, "qualified");
  assert.equal((await one("SELECT status FROM leads WHERE id=?", [b])).status, "enrolled");
});

await check("batch launch: reaches a refunded student, skips an active buyer, each automation at its own days-before, never twice", async () => {
  const fresh = await lead("fresh@x.test"), refunded = await lead("refund2@x.test", "enrolled"), buyer = await lead("buyer2@x.test", "enrolled");
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, source, status) VALUES (?,?,?,999,'manual','refunded')", [ws, refunded, course]);
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, source, status) VALUES (?,?,?,999,'manual','active')", [ws, buyer, course]);
  const step = JSON.stringify([{ type: "email", subject: "Batch starts {{event_date}}", html: "<p>Join</p>" }]);
  const wf7 = (await run("INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?, 'Launch 7d', 'batch.launch', '{\"days_before\":7}', ?, ?, 'active')", [ws, step, step])).insertId;
  const wf2 = (await run("INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?, 'Launch 2d', 'batch.launch', '{\"days_before\":2}', ?, ?, 'active')", [ws, step, step])).insertId;
  await run("INSERT INTO batches (workspace_id, course_id, name, start_date) VALUES (?,?, 'Jan batch', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 3 DAY))", [ws, course]);
  const { scheduledScan } = await L("domain");
  await scheduledScan(); await scheduledScan();
  const runs = await q("SELECT workflow_id, lead_id FROM workflow_runs WHERE workflow_id IN (?,?)", [wf7, wf2]);
  const got = (wf) => runs.filter((r) => r.workflow_id === wf).map((r) => r.lead_id).sort();
  assert.ok(got(wf7).includes(fresh), "new lead is told");
  assert.ok(got(wf7).includes(refunded), "refunded student is told (was skipped by the old label check)");
  assert.ok(!got(wf7).includes(buyer), "active buyer is not told");
  assert.equal(got(wf2).length, 0, "the 2-days-before automation waits (batch is 3 days away)");
  assert.equal(new Set(got(wf7)).size, got(wf7).length, "no one twice after two scans");
});

await check("refund from Appx: enrollment refunded and the label goes back to 'qualified'", async () => {
  const s = await lead("appxrefund@x.test", "enrolled");
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, source, status, payment_ref) VALUES (?,?,?,999,'appx','active','TXN-42')", [ws, s, course]);
  const appx = await L("appx");
  const integ = await appx.integrationFor(await one("SELECT * FROM workspaces WHERE id=?", [ws]));
  const out = await appx.handleAppx(integ.token, "refund", JSON.stringify({ userEmail: "appxrefund@x.test", transactionId: "TXN-42", paymentAmount: 999 }), "application/json", integ.secret);
  assert.equal(out.code, 200, JSON.stringify(out));
  assert.equal((await one("SELECT status FROM enrollments WHERE payment_ref='TXN-42'")).status, "refunded");
  assert.equal((await one("SELECT status FROM leads WHERE id=?", [s])).status, "qualified");
});

await check("Appx setup keeps other providers, rolls back previews, and receives each event type", async () => {
  const { integrationFor, previewWebhook, handleAppx } = await L("appx");
  const { APPX_EVENTS, CLASS_EVENTS } = await L("appx-map");
  const plan = (await run("INSERT INTO plans (code, name, limits) VALUES ('appx-plan', 'Appx', ?)", [JSON.stringify({ contacts: 100, sends: 100, seats: 5, pages: 5, workflows: 5, storage: 1e9 })])).insertId;
  const other = { hook: { token: "44".repeat(16), consent: false } };
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status, plan_id, integration) VALUES ('Appx', 'appx-check', 'Asia/Kolkata', 'active', ?, ?)", [plan, JSON.stringify(other)])).insertId;
  const row = await one("SELECT * FROM workspaces WHERE id=?", [w]);
  const [a, b] = await Promise.all([integrationFor(row), integrationFor(row)]);
  assert.ok(a.secret && a.token && !a.consent);
  assert.deepEqual(a, b);
  const stored = JSON.parse((await one("SELECT integration FROM workspaces WHERE id=?", [w])).integration);
  assert.deepEqual(stored.hook, other.hook);
  assert.ok(stored.secret.startsWith("v2."));
  const sample = { name: "Preview", email: "preview@example.test", title: "Preview", courseName: "Example", videoTitle: "Sample", testTitle: "Test", transactionId: "example-1", purchaseLink: "https://example.test/buy", price: "123" };
  await run("INSERT INTO courses (workspace_id, name, fee) VALUES (?, 'Example', 321)", [w]);
  for (const event of Object.keys(APPX_EVENTS)) {
    const result = await previewWebhook(a, event, sample, "appx");
    assert.ok(["logged", "processed"].includes(result.status), event + " · " + result.note);
  }
  for (const table of ["leads", "campaigns", "inbound_events", "enrollments", "video_views", "jobs", "workflow_runs"]) {
    assert.equal(Number((await one(`SELECT COUNT(*) n FROM ${table} WHERE workspace_id=?`, [w])).n), 0, table);
  }
  assert.equal((await one("SELECT fee FROM courses WHERE workspace_id=? AND name='Example'", [w])).fee, 321);
  const send = (event, body) => handleAppx(a.token, event, JSON.stringify(body), "application/json", a.secret);
  for (const event of Object.keys(CLASS_EVENTS)) {
    assert.equal((await send(event, { title: "Geometry", courseName: "Example" })).status, "logged");
    assert.equal((await send(event, { courseName: "Example", title: "Geometry" })).status, "duplicate");
    assert.equal((await send(event, { courseName: "Example" })).status, "rejected");
  }
  assert.equal((await send("purchase", sample)).status, "processed");
  assert.equal((await send("purchase", { ...sample, email: "incorrect@example.test", courseName: "Wrong" })).status, "duplicate");
  assert.equal((await send("refund", { transactionId: sample.transactionId, email: "incorrect@example.test" })).status, "rejected");
  assert.equal((await one("SELECT status FROM enrollments WHERE workspace_id=?", [w])).status, "active");
  assert.equal(Number((await one("SELECT COUNT(*) n FROM leads WHERE workspace_id=?", [w])).n), 1);
  assert.equal(Number((await one("SELECT COUNT(*) n FROM courses WHERE workspace_id=?", [w])).n), 1);
  assert.equal((await send("video-watched", { email: sample.email, title: "Demo", coursename: "Example", time: "2026-01-01 11:57:02" })).status, "processed");
  assert.equal((await send("video-watched", { email: sample.email, title: "Demo", coursename: "Example", time: "2026-01-01 11:57:37" })).status, "processed");
  assert.equal((await one("SELECT views FROM video_views WHERE workspace_id=?", [w])).views, 2);
  const { integrationOverview, integrationStatus } = await L("integration-status");
  const summary = await integrationOverview(row);
  assert.equal(summary.events.length, Object.keys(APPX_EVENTS).length);
  assert.equal(summary.events.find((r) => r.event === "purchase").received, 1);
  assert.equal(summary.events.find((r) => r.event === "refund").rejected, 1);
  assert.equal(summary.events.find((r) => r.event === "live-class-created").received, 1);
  assert.equal(summary.events.find((r) => r.event === "signup").state, "Waiting");
  assert.deepEqual(await integrationStatus(row), summary.status);
  const { warmIntegrationEvents } = await L("integration-status");
  const { forgetIntegrationEvents } = await L("memo");
  const signupCount = async () => (await warmIntegrationEvents(w)).find((r) => r.source === "appx" && r.event === "signup")?.ok ?? 0;
  const before = await signupCount();
  await run("INSERT INTO inbound_events (workspace_id,source,event,status,body_hash,created_at) VALUES (?,'appx','signup','logged',SHA2(UUID(),256),DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 DAY))", [w]);
  forgetIntegrationEvents(w);
  assert.equal(await signupCount(), before + 1, "archive contributes to lifetime totals");
  await run("DELETE FROM inbound_events WHERE workspace_id=? AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 9 DAY)", [w]);
  forgetIntegrationEvents(w);
  assert.equal(await signupCount(), before, "deletion clears cached archive totals");
});

await check("settings: 6 saves at the same moment each change their own key; none is lost", async () => {
  await run("UPDATE workspaces SET mailprefs=? WHERE id=?", [JSON.stringify({ reserve: 10 }), ws]);
  await Promise.all(Array.from({ length: 6 }, (_, i) => db.updateWsJson(ws, "mailprefs", (cur) => ({ ...cur, [`k${i}`]: i }))));
  const v = JSON.parse((await one("SELECT mailprefs FROM workspaces WHERE id=?", [ws])).mailprefs);
  assert.equal(v.reserve, 10);
  for (let i = 0; i < 6; i++) assert.equal(v[`k${i}`], i, `k${i} kept`);
});
await check("settings: the old way (read, change, write the whole object) loses changes in the same race (proves the test can see it)", async () => {
  await run("UPDATE workspaces SET mailprefs='{}' WHERE id=?", [ws]);
  await Promise.all(Array.from({ length: 6 }, async (_, i) => { const cur = JSON.parse((await one("SELECT mailprefs FROM workspaces WHERE id=?", [ws])).mailprefs); await new Promise((r) => setTimeout(r, 20)); await run("UPDATE workspaces SET mailprefs=? WHERE id=?", [JSON.stringify({ ...cur, [`k${i}`]: i }), ws]); }));
  const v = JSON.parse((await one("SELECT mailprefs FROM workspaces WHERE id=?", [ws])).mailprefs);
  assert.ok(Object.keys(v).length < 6, `old way kept ${Object.keys(v).length} of 6`);
});

await check("unreadable saved settings are never overwritten", async () => {
  await run("UPDATE workspaces SET brand='{broken' WHERE id=?", [ws]);
  await assert.rejects(() => db.updateWsJson(ws, "brand", (c) => ({ ...c, x: 1 })), /could not be read/);
  assert.equal((await one("SELECT brand FROM workspaces WHERE id=?", [ws])).brand, "{broken");
});

await check("email design save keeps the footer (brand.mail.foot)", async () => {
  await run("UPDATE workspaces SET brand=? WHERE id=?", [JSON.stringify({ color: "#111111", mail: { foot: { tagline: "Defence Coaching" } } }), ws]);
  await db.updateWsJson(ws, "brand", (cur) => ({ ...cur, mail: { ...(cur.mail ?? {}), header: "band", accent: "#222222" } }));
  const b = JSON.parse((await one("SELECT brand FROM workspaces WHERE id=?", [ws])).brand);
  assert.equal(b.mail.foot.tagline, "Defence Coaching");
  assert.equal(b.mail.header, "band");
});

await check("before sending: rebuilt with the latest course link; skipped when the campaign or step is gone", async () => {
  const s = await lead("fresh2@x.test");
  const camp = (await run("INSERT INTO campaigns (workspace_id, name, subject, html, status) VALUES (?, 'C', 'Buy {{course}}', '<a href=\"{{purchase_link}}\">Buy</a>', 'sending')", [ws])).insertId;
  const msg = (cid, dedupe) => run("INSERT INTO messages (workspace_id, lead_id, campaign_id, to_email, subject, html, track, dedupe) VALUES (?,?,?,?, 'old', 'old link', ?, ?)", [ws, s, cid, "fresh2@x.test", Math.random().toString(16).slice(2, 18).padEnd(32, "0"), dedupe]);
  const m1 = (await msg(camp, `c:${camp}:${s}`)).insertId;
  await run("UPDATE courses SET purchase_url='https://x.test/buy-NEW' WHERE id=?", [course]);
  const gone = (await msg(999999, "c:999999:x")).insertId;
  const { freshen } = await L("batch");
  const keep = await freshen([m1, gone]);
  assert.deepEqual(keep, [m1]);
  const r1 = await one("SELECT subject, html FROM messages WHERE id=?", [m1]);
  assert.match(r1.html, /buy-NEW/); assert.equal(r1.subject, "Buy NDA 2027");
  const r2 = await one("SELECT status, error FROM messages WHERE id=?", [gone]);
  assert.equal(r2.status, "skipped"); assert.equal(r2.error, "Campaign deleted");
  // automation step removed after the email was queued
  const wf = (await run("INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?, 'W', 'lead.created', '{}', '[]', '[]', 'active')", [ws])).insertId;
  const runId = (await run("INSERT INTO workflow_runs (workspace_id, workflow_id, lead_id, course_id, context) VALUES (?,?,?,?, '{}')", [ws, wf, s, course])).insertId;
  const m3 = (await run("INSERT INTO messages (workspace_id, lead_id, run_id, to_email, subject, html, track, dedupe) VALUES (?,?,?,?, 'old', 'old', ?, ?)", [ws, s, runId, "fresh2@x.test", "f".repeat(32), `wf:${runId}:0`])).insertId;
  assert.deepEqual(await freshen([m3]), []);
  assert.equal((await one("SELECT error FROM messages WHERE id=?", [m3])).error, "This email was removed from the automation");
});

await check("steps moved in the editor after an email was queued: the email still finds its own step (by id), nothing skipped", async () => {
  const { validateSteps } = await L("domain");
  const steps = validateSteps([{ type: "email", subject: "First email", html: "<p>1</p>" }, { type: "delay", amount: 1, unit: "days" }, { type: "email", subject: "Second email", html: "<p>2</p>" }]);
  assert.ok(steps[0].id && steps[2].id && steps[0].id !== steps[2].id, "email steps get ids");
  assert.equal(validateSteps(steps)[2].id, steps[2].id, "ids are kept when saved again");
  const s = await lead("moved@x.test");
  const wf = (await run("INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?, 'Moves', 'lead.created', '{}', ?, ?, 'active')", [ws, JSON.stringify(steps), JSON.stringify(steps)])).insertId;
  const runId = (await run("INSERT INTO workflow_runs (workspace_id, workflow_id, lead_id, course_id, context) VALUES (?,?,?,?, '{}')", [ws, wf, s, course])).insertId;
  const { queueMessage } = await L("mail");
  const mid = await queueMessage({ wsId: ws, leadId: s, runId, to: "moved@x.test", subject: "old", html: "old", dedupe: `wf:${runId}:2`, stepId: steps[2].id });
  const moved = validateSteps([steps[2], steps[1], steps[0]]); // "Second email" is now first
  await run("UPDATE workflows SET steps=? WHERE id=?", [JSON.stringify(moved), wf]);
  const { freshen } = await L("batch");
  assert.deepEqual(await freshen([mid]), [mid]);
  assert.equal((await one("SELECT subject FROM messages WHERE id=?", [mid])).subject, "Second email");
  // an email queued before steps had ids still uses its position
  const old = (await run("INSERT INTO messages (workspace_id, lead_id, run_id, to_email, subject, html, track, dedupe) VALUES (?,?,?,?, 'old', 'old', ?, ?)", [ws, s, runId, "moved@x.test", "b".repeat(32), `wf:${runId}:0`])).insertId;
  assert.deepEqual(await freshen([old]), [old]);
  assert.equal((await one("SELECT subject FROM messages WHERE id=?", [old])).subject, "Second email");
});

await check("no mail server: the email is not marked sent", async () => {
  const s = await lead("nosmtp@x.test");
  await run("UPDATE workspaces SET sender='{\"platform_ok\":true}' WHERE id=?", [ws]); // allowed on the platform mailbox, but no SMTP set up
  const m = (await run("INSERT INTO messages (workspace_id, lead_id, to_email, subject, html, track) VALUES (?,?,?, 'Hi', '<p>Hi</p>', ?)", [ws, s, "nosmtp@x.test", "a".repeat(32)])).insertId;
  const { deliver } = await L("mail");
  await deliver(m);
  const r = await one("SELECT status, error, provider_id FROM messages WHERE id=?", [m]);
  assert.notEqual(r.status, "sent"); assert.notEqual(r.provider_id, "simulated");
  assert.match(String(r.error), /Connect your own email|No mail server/);
});

await check("subscription check failure is recorded, not swallowed", async () => {
  await run("UPDATE workspaces SET provider_subscription_id='sub_X', status='active', current_period_end=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) WHERE id=?", [ws]);
  process.env.RAZORPAY_KEY_ID = "rzp_test_fake"; process.env.RAZORPAY_KEY_SECRET = "fake";
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).includes("razorpay.com") ? Promise.reject(new Error("Razorpay is down (test)")) : realFetch(u, o));
  try { await (await L("billing")).billingSweep(); } finally { globalThis.fetch = realFetch; process.env.RAZORPAY_KEY_ID = ""; }
  const e = await one("SELECT detail FROM subscription_events WHERE workspace_id=? AND type='reconcile.failed' ORDER BY id DESC LIMIT 1", [ws]);
  assert.ok(e, "a reconcile.failed event was written");
  assert.match(e.detail, /Razorpay is down/);
});

await check("removing staff keeps the client login, its workspace data and the audit history", async () => {
  const { removeStaff } = await L("tokens");
  const email = "both@x.test";
  const add = async (kind, disabled) => (await run("INSERT INTO users (email, name, password_hash, is_platform, disabled) VALUES (?, 'Both', 'x', ?, ?)", [email, kind, disabled])).insertId;
  const client = await add(0, 0);
  await run("INSERT INTO memberships (workspace_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')", [ws, client]);
  const before = JSON.stringify([await one("SELECT * FROM users WHERE id=?", [client]), await q("SELECT * FROM memberships WHERE user_id=?", [client]), await one("SELECT (SELECT COUNT(*) FROM campaigns) c, (SELECT COUNT(*) FROM workflows) w, (SELECT COUNT(*) FROM leads) l")]);
  const active = await add(1, 0);
  await assert.rejects(removeStaff({ id: active, email }), /Disable this account first/);
  await assert.rejects(removeStaff({ id: client, email }), /Disable this account first/);
  // Twice: the same email can be added again and removed again, and the log keeps every action.
  for (let i = 0; i < 2; i++) {
    const id = i ? await add(1, 1) : active;
    await run("UPDATE users SET disabled=1 WHERE id=?", [id]);
    await run("INSERT INTO audit_logs (actor_id, actor_type, action) VALUES (?, 'platform', 'test.staff_action')", [id]);
    await run("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))", [String(i).repeat(64), id]);
    await run("INSERT INTO tokens (kind, token_hash, email, expires_at) VALUES ('owner_reset', ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR)), ('reset', ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))", [`o${i}`.padEnd(64, "0"), email, `c${i}`.padEnd(64, "0"), email]);
    await removeStaff({ id, email });
    assert.equal(await one("SELECT id FROM users WHERE email=? AND is_platform=1", [email]), null);
    assert.equal(await one("SELECT id FROM sessions WHERE user_id=?", [id]), null);
  }
  assert.equal(await one("SELECT id FROM tokens WHERE email=? AND kind='owner_reset' AND used_at IS NULL", [email]), null);
  assert.equal((await q("SELECT id FROM tokens WHERE email=? AND kind='reset' AND used_at IS NULL", [email])).length, 2);
  assert.equal((await q("SELECT a.id FROM audit_logs a JOIN users u ON u.id=a.actor_id WHERE a.action='test.staff_action' AND u.email=?", [email])).length, 2);
  assert.equal(JSON.stringify([await one("SELECT * FROM users WHERE id=?", [client]), await q("SELECT * FROM memberships WHERE user_id=?", [client]), await one("SELECT (SELECT COUNT(*) FROM campaigns) c, (SELECT COUNT(*) FROM workflows) w, (SELECT COUNT(*) FROM leads) l")]), before);
});

await check("email revenue counts only clicks, once per purchase, by which email it was", async () => {
  const { clickSales, BOUGHT_AFTER_CLICK } = await L("email-sales");
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status) VALUES ('Sales', 'sales-inst', 'Asia/Kolkata', 'active')")).insertId;
  let seq = 0;
  const student = async () => (await run("INSERT INTO leads (workspace_id, email, name) VALUES (?,?,'S')", [w, `sale${++seq}@x.test`])).insertId;
  // sent, clicked and ago are days before now.
  const mail = (l, sent, clicked = null) => run(`INSERT INTO messages (workspace_id, lead_id, to_email, subject, status, track, sent_at, clicked_at) VALUES (?,?,'s@x.test','s','sent',?,
    DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR), DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR))`, [w, l, String(++seq).padStart(32, "e"), sent * 24, clicked === null ? null : clicked * 24]);
  const buy = (l, c, amount, ago, status = "active") => run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, status, created_at) VALUES (?,?,?,?,?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR))", [w, l, c, amount, status, ago * 24]);
  const [a, b, c, d, e, f, g] = [await student(), await student(), await student(), await student(), await student(), await student(), await student()];
  await mail(a, 5, 4); await buy(a, 1, 100, 3);                                     // first email
  await mail(b, 9); await mail(b, 5, 4); await buy(b, 1, 200, 3);                   // second email
  await mail(c, 9, 8); await mail(c, 7); await mail(c, 5, 4); await buy(c, 1, 400, 3); // clicked two: one sale, for the third email
  await mail(d, 5); await buy(d, 1, 1000, 3);                                       // got an email, never clicked
  await mail(e, 5, 2); await buy(e, 1, 1000, 3);                                    // clicked after paying
  await mail(f, 20, 19); await buy(f, 1, 1000, 3); await mail(f, 2, 1); await buy(f, 2, 1000, 0.5, "refunded"); await buy(f, 3, 0, 0.5); // too late, refunded, free
  await mail(g, 20); await buy(g, 1, 1000, 15); await mail(g, 5, 4); await buy(g, 2, 800, 3); // the count starts again after a purchase
  const s = await clickSales(w);
  assert.deepEqual([s.purchases, s.people, s.revenue], [4, 4, 1500]);
  const { latestSales, salesFilters, salesRows } = await L("sales-report");
  const filters = (f = {}) => salesFilters({ range: "all", ...f }, "Asia/Kolkata");
  const rows = await salesRows(w, "", filters(), false);
  assert.equal(rows.length, 4);
  assert.equal(Number(rows[0].revenue), s.revenue);
  assert.ok(rows.every((r) => !("email" in r) && !("student" in r) && !("lead_id" in r)));
  assert.equal((await salesRows(w, "", filters({ source: "campaign" }), false)).length, 0);
  const exported = await salesRows(w, "", filters(), true, true);
  assert.deepEqual(exported.map((r) => r.id), rows.map((r) => r.id));
  assert.ok(exported.every((r) => r.email.endsWith("@x.test")));
  assert.equal((await salesRows(w, "", filters({ type: "same" }), false)).length, 0);
  assert.equal((await salesRows(w, "", filters({ type: "unknown" }), false)).length, 4);
  // The dashboard list credits the same click as the Sales page, and also shows sales no email click came before.
  const latest = await latestSales(w, new Date(0), new Date(Date.now() + 864e5), 100);
  assert.deepEqual(latest.filter((r) => r.relation).map((r) => [r.id, +r.clicked]).sort(), rows.map((r) => [r.id, +r.clicked]).sort());
  assert.ok(latest.length > rows.length && latest.some((r) => r.relation === null && r.clicked === null));
  assert.deepEqual(s.steps.map((x) => [x.purchases, x.revenue]), [[2, 900], [1, 200], [1, 400], [0, 0]]);
  assert.equal((await clickSales(w, { from: new Date(Date.now() - 2 * 864e5), to: new Date() })).purchases, 0);
  assert.equal((await clickSales(ws)).steps.length, 4);
  assert.equal(Number((await one(`SELECT COUNT(DISTINCT m.lead_id) n FROM messages m WHERE m.workspace_id=? AND ${BOUGHT_AFTER_CLICK}`, [w])).n), 4);
});

await check("course rankings and sales follow scope, last click, date, workflow and refund rules", async () => {
  const { coursePerformance } = await L("course-performance"), { salesFilters, salesRows } = await L("sales-report");
  const w = (await run("INSERT INTO workspaces (name,slug,status) VALUES ('Rankings','rankings-test','active')")).insertId;
  const product = async (name, kind) => (await run("INSERT INTO courses (workspace_id,name,kind) VALUES (?,?,?)", [w, name, kind])).insertId;
  const a = await product("A", "course"), b = await product("B", "test");
  const student = (await run("INSERT INTO leads (workspace_id,email,course_id,created_at) VALUES (?, 'buyer@x.test', ?, UTC_TIMESTAMP() - INTERVAL 8 DAY)", [w,a])).insertId;
  const workflow = (await run("INSERT INTO workflows (workspace_id,name,trigger_type,draft_steps) VALUES (?, 'Demo', 'demo.booked', '[]')", [w])).insertId;
  const wr = (await run("INSERT INTO workflow_runs (workspace_id,workflow_id,lead_id,course_id) VALUES (?,?,?,?)", [w,workflow,student,a])).insertId;
  await run("INSERT INTO intent_signals (workspace_id,lead_id,day,kind,course,at) VALUES (?, ?, CURDATE(), 'demo','B',UTC_TIMESTAMP()-INTERVAL 2 DAY), (?, ?, CURDATE()-INTERVAL 1 DAY, 'demo','B',UTC_TIMESTAMP()-INTERVAL 6 DAY)", [w,student,w,student]);
  await run("INSERT INTO messages (workspace_id,lead_id,run_id,to_email,subject,status,track,clicked_at) VALUES (?,?,?,'a@x.test','mail','sent',MD5(UUID()),UTC_TIMESTAMP()-INTERVAL 5 DAY)", [w,student,wr]);
  await run("INSERT INTO enrollments (workspace_id,lead_id,course_id,amount,status,created_at) VALUES (?,?,?,120,'active',UTC_TIMESTAMP()-INTERVAL 1 DAY),(?,?,?,900,'refunded',UTC_TIMESTAMP()-INTERVAL 1 DAY)", [w,student,b,w,student,a]);
  const filters = (f = {}) => salesFilters({ range: "7", ...f }, "UTC");
  const sales = await salesRows(w, "test", filters({ workflow: String(workflow), type: "other" }), true);
  assert.deepEqual(sales.map((r) => [r.product, r.context_name, r.rule_name, r.amount]), [["B", "A", "Demo", 120]]);
  assert.equal((await salesRows(w, "test", filters({ window: "72" }), true)).length, 0);
  assert.equal((await salesRows(w, "course", filters(), true)).length, 0);
  assert.equal((await salesRows(w, "", filters({ range: "today" }), true)).length, 0);
  const stats = await coursePerformance(w, "test", filters().span);
  assert.deepEqual([stats.revenue, stats.sales, stats.buyers, stats.students], [120, 1, 1, 1]);
  assert.deepEqual(stats.demos.map((r) => [r.name,r.demos,r.buyers]), [["B",1,1]]);
  const other = await coursePerformance(w, "course", null);
  assert.deepEqual([other.revenue, other.demos.length, other.buyers], [0,0,0]);
  const global = await coursePerformance(w, "", null);
  assert.deepEqual([global.revenue, global.demos.length, global.buyers], [120,1,1]);
});

await check("after a restart the warm-up fills exactly what the dashboard and Hot leads ask for", async () => {
  const [{ warmPages }, { overview }, { hotReads }, { spanOf }, { forget }] = await Promise.all(["warm", "overview", "hot-leads", "range", "memo"].map(L));
  await run("INSERT INTO inbound_events (workspace_id, source, event, status, body_hash) VALUES (?, 'appx', 'signup', 'logged', REPEAT('w', 64))", [ws]);
  forget(""); await warmPages();
  const pool = db.pool(), query = pool.query, asked = [];
  pool.query = function (sql, ...rest) { asked.push(String(sql)); return query.call(this, sql, ...rest); };
  try {
    for (const range of ["today", "yesterday", "7", "30"]) { const { chartFrom, ...reads } = overview(ws, "Asia/Kolkata", spanOf({ range }, "Asia/Kolkata")); assert.ok(chartFrom); await Promise.all(Object.values(reads).map((r) => r())); }
    for (const view of [undefined, "all"]) { const h = hotReads(ws, { view, min: undefined, q: undefined }, "", spanOf({ range: "today" }, "Asia/Kolkata").from); await Promise.all([h.tiles(), h.count(), h.list(), h.courses()]); }
  } finally { pool.query = query; await run("DELETE FROM inbound_events WHERE workspace_id=? AND body_hash=REPEAT('w', 64)", [ws]); }
  assert.deepEqual(asked, []);
});
await check("dashboard activity counted by the database matches the full event statistics", async () => {
  const { appActivity } = await L("app-activity"), { appxStats } = await L("appx-map");
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status) VALUES ('Act', 'act-inst', 'Asia/Kolkata', 'active')")).insertId;
  const ev = (event, at, payload = {}, status = "processed") => run("INSERT INTO inbound_events (workspace_id, source, event, status, body_hash, payload, created_at) VALUES (?,'appx',?,?,SHA2(UUID(),256),?,?)", [w, event, status, JSON.stringify(payload), new Date(at)]);
  // 18:29 and 18:31 UTC are two different days in India.
  await ev("purchase", "2026-03-01T18:29:00Z", { paymentAmount: "₹1,499" }); await ev("purchase", "2026-03-01T18:31:00Z", { paymentAmount: "500" });
  await ev("signup", "2026-03-01T18:29:00Z"); await ev("signup", "2026-03-01T18:31:00Z"); await ev("signup", "2026-03-04T05:00:00Z"); await ev("signup", "2026-03-04T05:00:00Z", {}, "rejected");
  await ev("payment-cancelled", "2026-03-01T10:00:00Z"); await ev("demo-lead", "2026-03-01T10:00:00Z");
  const got = await appActivity(w, "Asia/Kolkata", new Date("2026-03-01T00:00:00Z"), new Date("2026-03-05T00:00:00Z"));
  const all = appxStats(await q("SELECT id, event, created_at, payload FROM inbound_events WHERE workspace_id=? AND status='processed' AND event IN ('purchase','signup','payment-cancelled')", [w]), { tz: "Asia/Kolkata" }).series;
  const flat = (d, v) => [d, v.revenue, v.purchases, v.signups, v.cancelled];
  assert.deepEqual([...got].map(([d, v]) => flat(d, v)).sort(), all.map((d) => flat(d.label, d)).sort());
  assert.deepEqual(flat("", got.get("2026-03-01")), ["", 1499, 1, 1, 1]);
});

await check("email timeline and the AI agent read one business only, hide addresses and never send", async () => {
  const { mailTimeline } = await L("reports"), { spanOf } = await L("range"), A = await L("agent-tools");
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status, integration) VALUES ('Agent', 'agent-inst', 'Asia/Kolkata', 'active', ?)", [JSON.stringify({ agent: { token: "AbcdefghijKLMNOPqrst-1234", drafts: true } })])).insertId;
  const msg = (wsId, status, error = null) => run("INSERT INTO messages (workspace_id, to_email, subject, html, status, error, sent_at, track) VALUES (?,?, 'S', 'H', ?, ?, UTC_TIMESTAMP(), MD5(UUID()))", [wsId, "secret.student@x.test", status, error]);
  await msg(w, "sent"); await msg(w, "sent"); await msg(w, "failed", "550 <secret.student@x.test> refused"); await msg(ws, "sent");
  const day = await mailTimeline(w, "Asia/Kolkata", spanOf({ range: "today" }, "Asia/Kolkata", null, new Date(Date.now() + 60_000)), "", new Date(Date.now() + 60_000)), week = await mailTimeline(w, "Asia/Kolkata", spanOf({ range: "7" }, "Asia/Kolkata", null, new Date(Date.now() + 60_000)));
  assert.equal(day.hourly, true); assert.equal(week.rows.length, 7);
  for (const t of [week]) assert.deepEqual([t.rows.reduce((a, r) => a + r.sent, 0), t.rows.reduce((a, r) => a + r.failed, 0)], [2, 1]);
  // A period far in the past keeps its own days.
  await run("INSERT INTO messages (workspace_id, to_email, subject, status, created_at, track) VALUES (?, 'old@x.test', 'S', 'sent', '2026-01-10 06:00:00', MD5(UUID()))", [w]);
  const old = await mailTimeline(w, "Asia/Kolkata", spanOf({ from: "2026-01-09", to: "2026-01-11" }, "Asia/Kolkata"));
  assert.deepEqual(old.rows.map((r) => r.sent), [0, 1, 0]);
  // One unsubscribed student who got an email does not hide the one who can still be emailed.
  const { audienceCounts } = await L("audience-counts");
  const gone = (await run("INSERT INTO leads (workspace_id, email, name, consent, tags, unsubscribed_at) VALUES (?, 'gone@x.test', 'G', 1, 'app-user', UTC_TIMESTAMP())", [w])).insertId;
  await run("INSERT INTO leads (workspace_id, email, name, consent, tags) VALUES (?, 'free@x.test', 'F', 1, 'app-user')", [w]);
  await run("INSERT INTO messages (workspace_id, lead_id, to_email, subject, status, track) VALUES (?, ?, 'gone@x.test', 'S', 'skipped', MD5(UUID()))", [w, gone]);
  const aud = (await audienceCounts(w)).find((x) => x.key === "signup_not_bought");
  assert.deepEqual([aud.total, aud.mailable, aud.recent, aud.rested], [2, 1, 1, 1]);
  assert.equal(await A.agentWs("abcdefghijklmnopqrst-1234"), null); // same letters, other capitals
  const { ws: row, agent } = await A.agentWs("AbcdefghijKLMNOPqrst-1234");
  for (const t of A.agentTools(agent).filter((x) => x.name !== "create_campaign_draft")) assert.ok(!(await A.callAgentTool(row, agent, t.name, {})).includes("secret.student"), t.name);
  const before = Number((await one("SELECT COUNT(*) n FROM messages")).n), args = { audience: "signup_not_bought", subject: "Hello", message: "One\n\n<b>Two</b>" };
  await A.callAgentTool(row, agent, "create_campaign_draft", args);
  const c = await one("SELECT * FROM campaigns WHERE workspace_id=?", [w]);
  assert.equal(c.status, "draft"); assert.ok(!c.html.includes("<b>")); assert.equal(Number((await one("SELECT COUNT(*) n FROM messages")).n), before);
  await assert.rejects(A.callAgentTool(row, { ...agent, drafts: false }, "create_campaign_draft", args));
  await run("UPDATE workspaces SET status='suspended' WHERE id=?", [w]);
  assert.equal(await A.agentWs("AbcdefghijKLMNOPqrst-1234"), null);
});

await check("video watched: one row per student and video, resends not counted, no flood in the event log, cleaned up with the student", async () => {
  const { handleAppx } = await L("appx"), { deleteLeads } = await L("domain"), { sweepVideos } = await L("retention");
  const plan = (await run("INSERT INTO plans (code, name, limits) VALUES ('video-plan', 'Video', ?)", [JSON.stringify({ contacts: 100, sends: 100, seats: 5, pages: 5, workflows: 5, storage: 1e9 })])).insertId;
  const token = "a1".repeat(16), w = (await run("INSERT INTO workspaces (name, slug, timezone, status, plan_id, integration) VALUES ('Video', 'video-test', 'Asia/Kolkata', 'active', ?, ?)", [plan, JSON.stringify({ token, secret: "s3cret", consent: true })])).insertId;
  const c = (await run("INSERT INTO courses (workspace_id, name, fee) VALUES (?, 'Army X - 2027', 999)", [w])).insertId;
  const send = (o, secret = "s3cret") => handleAppx(token, "video-watched", JSON.stringify({ name: "Asha", email: "asha@x.test", phone: "9000000001", courseName: "Army X - 2027*", videoTitle: "Demo Class- 02", timestamp: "2026-01-05 22:12:00", ...o }), "application/json", secret);
  const views = () => q("SELECT * FROM video_views WHERE workspace_id=? ORDER BY title", [w]);
  const logged = async () => Number((await one("SELECT COUNT(*) n FROM inbound_events WHERE workspace_id=?", [w])).n);
  assert.equal((await send({})).status, "processed");
  await send({}); // Appx retry
  let v = await views();
  assert.deepEqual([v.length, v[0].views, v[0].demo, v[0].course_id, v[0].course], [1, 1, 1, c, "Army X - 2027"]);
  await send({ timestamp: "2026-01-06 22:12:00" });
  assert.equal((await views())[0].views, 2);
  // No email: the phone finds the student; a number shared by two students is refused rather than guessed.
  await send({ email: "", videoTitle: "Maths 1" });
  v = await views(); assert.equal(v.length, 2); assert.equal(v[1].lead_id, v[0].lead_id); assert.equal(v[1].demo, 0);
  await run("INSERT INTO leads (workspace_id, email, name, phone) VALUES (?, 'brother@x.test', 'B', '+91 90000 00001')", [w]);
  assert.equal(await logged(), 0);
  assert.match((await send({ email: "", videoTitle: "Maths 2" })).note, /valid email/);
  await send({ email: "", videoTitle: "Maths 3" });
  assert.equal(await logged(), 1); // same reason, logged once
  assert.equal((await send({}, "wrong")).code, 401); assert.equal(await logged(), 2);
  assert.match((await send({ videoTitle: "" })).note, /video title/);
  const lead = await one("SELECT id, tags FROM leads WHERE workspace_id=? AND email='asha@x.test'", [w]);
  assert.equal(lead.tags, "video-watcher"); // never "app-user": that would put old buyers in "signed up, not bought"
  await run("UPDATE video_views SET last_at='2020-01-01' WHERE workspace_id=? AND title='Maths 1'", [w]);
  await run("UPDATE video_views SET last_at=UTC_TIMESTAMP() WHERE workspace_id=? AND title='Demo Class- 02'", [w]);
  await sweepVideos(); assert.equal((await views()).length, 1);
  await deleteLeads(w, [lead.id]); assert.equal((await views()).length, 0);
  // The other events still go through the shared sender check.
  assert.equal((await handleAppx(token, "signup", "email=new@x.test&name=N", "application/x-www-form-urlencoded", "wrong")).code, 401);
  assert.equal((await handleAppx(token, "signup", "email=new@x.test&name=N", "application/x-www-form-urlencoded", "s3cret")).status, "processed");
});

await check("lead score: built from app activity, fades, drops a course the student has, backfills old events, goes with the student", async () => {
  const { handleAppx } = await L("appx"), { deleteLeads, SCORE_SQL, SMART_SEGMENTS: SMART } = await L("domain"), S = await L("scores"), { tick } = await L("jobs");
  const plan = (await one("SELECT id FROM plans WHERE code='video-plan'")).id, token = "b2".repeat(16);
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status, plan_id, integration) VALUES ('Score', 'score-test', 'Asia/Kolkata', 'active', ?, ?)", [plan, JSON.stringify({ token, secret: "", consent: true })])).insertId;
  const send = (event, o) => handleAppx(token, event, JSON.stringify({ name: "Ravi", email: "ravi@x.test", phone: "9000000011", ...o }), "application/json", null);
  const score = async (email = "ravi@x.test") => Number((await one(`SELECT ${SCORE_SQL} s FROM leads l WHERE l.workspace_id=? AND l.email=?`, [w, email])).s);
  const hot = async () => (await q(`SELECT l.email FROM leads l WHERE l.workspace_id=? AND ${SMART.hot_score_not_bought.sql}`, [w])).map((r) => r.email);
  assert.equal((await send("demo-lead", { courseName: "NDA 2027" })).status, "processed");
  assert.equal(await score(), 35); // demo 25 + new this week 10
  assert.equal((await one("SELECT course FROM intent_signals WHERE workspace_id=?", [w])).course, "NDA 2027"); // shown as written
  await send("demo-lead", { courseName: "nda 2027", datetime: "2027-01-05 10:00:00" }); assert.equal(await score(), 35); // once a day per course
  await send("video-watched", { courseName: "NDA 2027*", videoTitle: "Maths 1" }); assert.equal(await score(), 45);
  assert.deepEqual(await hot(), []);
  await send("payment-cancelled", { itemName: "NDA 2027", transactionId: "c1", status: "failed" }); assert.equal(await score(), 100); assert.deepEqual(await hot(), ["ravi@x.test"]);
  await run("UPDATE lead_scores SET at=DATE_SUB(at, INTERVAL 14 DAY) WHERE workspace_id=?", [w]); assert.equal(await score(), 24); // (demo and video 35 + cancelled 60) after 14 days + 10
  assert.equal((await send("purchase", { itemName: "NDA 2027", transactionId: "t1", paymentAmount: "999", purchaseDate: "2026-12-01 10:00:00" })).status, "processed");
  assert.equal(await score(), 10); assert.deepEqual(await hot(), []);
  const id = (await one("SELECT id FROM leads WHERE workspace_id=? AND email='ravi@x.test'", [w])).id, row = await one("SELECT * FROM workspaces WHERE id=?", [w]);
  assert.equal((await S.interestOf(row, id)).courses[0].has, "bought");
  await send("refund", { itemName: "NDA 2027", transactionId: "t1" }); assert.equal(await score(), 100); // theirs to buy again
  // Watches eight classes of a course not bought here: has it already, so it stops counting.
  for (let i = 1; i <= 8; i++) { await send("video-watched", { email: "meena@x.test", phone: "9000000012", courseName: "Old batch", videoTitle: `Class ${i}` }); if (i === 7) assert.equal(await score("meena@x.test"), 45); }
  assert.equal(await score("meena@x.test"), 10);
  // The first start after the update: scores come from events already received, and new points reach every student.
  await run("DELETE FROM intent_signals WHERE workspace_id=?", [w]); await run("DELETE FROM lead_scores WHERE workspace_id=?", [w]); assert.equal(await score(), 10);
  const rebuild = async (p) => { await run("DELETE FROM jobs WHERE type='scores.rebuild'"); await S.rebuildSlice(w, p, 1, 2); for (let i = 2; i < 30; i++) { const j = await one("SELECT * FROM jobs WHERE type='scores.rebuild' AND workspace_id=? AND status='pending' ORDER BY id LIMIT 1", [w]); if (!j) return; await run("DELETE FROM jobs WHERE id=?", [j.id]); await S.rebuildSlice(w, JSON.parse(j.payload), i, 2); } throw new Error("rebuild never ends"); };
  await rebuild({ backfill: true }); assert.equal(await score(), 100);
  await run("UPDATE workspaces SET scoring=? WHERE id=?", [JSON.stringify({ cancelled: 0, demo: 5, video: 1 }), w]);
  await S.queueRebuild(w); for (let i = 0; i < 4; i++) await tick(); assert.equal(await score(), 16); // 5 + 1 + 10
  await run("UPDATE intent_signals SET at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 100 DAY) WHERE workspace_id=?", [w]); await run("UPDATE lead_scores SET at=DATE_SUB(at, INTERVAL 400 DAY) WHERE workspace_id=?", [w]);
  await S.sweepScores(); for (const t of ["intent_signals", "lead_scores"]) assert.equal(Number((await one(`SELECT COUNT(*) n FROM ${t} WHERE workspace_id=?`, [w])).n), 0, t);
  await send("demo-lead", { courseName: "CDS" }); await deleteLeads(w, [id]);
  for (const t of ["intent_signals", "lead_scores"]) assert.equal(Number((await one(`SELECT COUNT(*) n FROM ${t} WHERE workspace_id=? AND lead_id=?`, [w, id])).n), 0, t);
});

await check("sales calls: saved once, move the student off the list, pause sales emails, undo puts them back, stay inside the business", async () => {
  const { handleAppx } = await L("appx"), { trigger, deleteLeads, SCORE_SQL } = await L("domain"), C = await L("call-log"), H = await L("hot-leads");
  const plan = (await one("SELECT id FROM plans WHERE code='video-plan'")).id, token = "c4".repeat(16);
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status, plan_id, automail, integration) VALUES ('Calls', 'calls-test', 'Asia/Kolkata', 'active', ?, ?, ?)", [plan, JSON.stringify({ on: true, types: { "payment.cancelled": true, "demo.booked": true } }), JSON.stringify({ token, secret: "", consent: true })])).insertId;
  const other = (await run("INSERT INTO workspaces (name, slug, timezone, status, plan_id) VALUES ('Other', 'calls-other', 'Asia/Kolkata', 'active', ?)", [plan])).insertId;
  for (const c of ["NDA 2027", "CDS"]) await run("INSERT INTO courses (workspace_id, name) VALUES (?,?)", [w, c]);
  const send = (event, o) => handleAppx(token, event, JSON.stringify({ name: "Ravi", email: "ravi@calls.test", phone: "9000000021", ...o }), "application/json", null);
  await send("payment-cancelled", { itemName: "NDA 2027", transactionId: "k1", status: "failed" });
  const id = (await one("SELECT id FROM leads WHERE workspace_id=?", [w])).id, u = (await one("SELECT id FROM users ORDER BY id LIMIT 1"))?.id ?? 1;
  const { JOINED_SCORE } = await L("domain");
  const list = async (f = {}, ws = w) => {
    const x = H.hotWhere(ws, f, "", new Date(Date.now() - 36e5));
    const rows = await q(`SELECT l.id, ${JOINED_SCORE} score, ${SCORE_SQL} original FROM ${x.from} WHERE ${x.where} ORDER BY ${x.order}`, x.params);
    for (const row of rows) assert.equal(row.score, row.original);
    return rows.map((r) => r.id);
  };
  const score = async () => Number((await one(`SELECT ${SCORE_SQL} s FROM leads l WHERE l.id=?`, [id])).s);
  let i = 0; const call = (outcome, o = {}) => C.logCall(o.ws ?? w, { leadId: id, outcome, course: "NDA 2027", note: "", userId: u, userName: "Owner", idem: (++i).toString(16).padStart(32, "0"), ...o });
  const wf = (type) => run("INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,'{}','[]','[]','active')", [w, type, type]).then((r) => r.insertId);
  const sale = await wf("payment.cancelled"), demo = await wf("demo.booked"), runs = async (f) => (await q("SELECT status FROM workflow_runs WHERE workflow_id=? ORDER BY id", [f])).map((r) => r.status);
  const courseId = async (n) => (await one("SELECT id FROM courses WHERE workspace_id=? AND name=?", [w, n])).id, nda = await courseId("NDA 2027"), cds = await courseId("CDS");
  const top = await one("SELECT top_course, seen_at FROM lead_scores WHERE lead_id=?", [id]); assert.equal(top.top_course, "NDA 2027"); assert.ok(top.seen_at);
  assert.deepEqual([await list(), await list({ course: "NDA 2027", active: "1", paid: "no" }), await list({ course: "CDS" }), await list({ paid: "yes" }), await list({ view: "called" }), await list({}, other)], [[id], [id], [], [], [], []]);
  await assert.rejects(call("interested", { ws: other }), /not found/); await assert.rejects(call("nope"), /how the call went/); await assert.rejects(call("bought", { course: "" }), /course/);
  // No answer: off the list until tomorrow, emails still go.
  const idem = "f".repeat(32); assert.deepEqual([await call("no_answer", { idem }), await call("no_answer", { idem })], [true, false]);
  assert.deepEqual([await list(), await list({ view: "all" }), await list({ view: "called" })], [[], [id], [id]]);
  await trigger(w, "payment.cancelled", id, { courseId: nda, key: "a" }); assert.deepEqual(await runs(sale), ["running"]);
  await call("no_answer"); await call("no_answer"); // third in a row: waits for something new in the app
  await run("UPDATE call_state SET last_at=DATE_SUB(last_at, INTERVAL 5 DAY) WHERE lead_id=?", [id]); await run("UPDATE lead_scores SET seen_at=DATE_SUB(seen_at, INTERVAL 9 DAY) WHERE lead_id=?", [id]); assert.deepEqual(await list(), []);
  await run("UPDATE lead_scores SET seen_at=UTC_TIMESTAMP() WHERE lead_id=?", [id]); assert.deepEqual(await list(), [id]);
  // Interested: sales emails under way stop and none start, demo emails still go.
  await call("interested"); assert.deepEqual(await runs(sale), ["cancelled"]); assert.deepEqual(await list(), []);
  await trigger(w, "payment.cancelled", id, { courseId: cds, key: "b" }); await trigger(w, "demo.booked", id, { courseId: cds, key: "b" });
  assert.deepEqual([await runs(sale), await runs(demo)], [["cancelled"], ["running"]]);
  await C.undoCall(w, (await one("SELECT MAX(id) id FROM call_logs WHERE lead_id=?", [id])).id);
  await trigger(w, "payment.cancelled", id, { courseId: cds, key: "b" }); assert.deepEqual(await runs(sale), ["cancelled", "running"]);
  // Not interested in one course: its points go and only its emails stop.
  assert.equal(await score(), 70); await call("not_interested"); assert.equal(await score(), 10); assert.deepEqual(await runs(sale), ["cancelled", "running"]);
  await trigger(w, "payment.cancelled", id, { courseId: nda, key: "c" }); assert.equal((await runs(sale)).length, 2);
  await assert.rejects(C.undoCall(other, (await one("SELECT MAX(id) id FROM call_logs WHERE lead_id=?", [id])).id), /already removed/);
  await deleteLeads(w, [id]); for (const t of ["call_logs", "call_state"]) assert.equal(Number((await one(`SELECT COUNT(*) n FROM ${t} WHERE lead_id=?`, [id])).n), 0, t);
});

await check("audience page, totals and contact detail agree across activity filters and workspace boundaries", async () => {
  const { audienceRule, audienceQuery } = await L("audience");
  const w = (await run("INSERT INTO workspaces(name,slug,timezone) VALUES ('Audience','audience-test','UTC')")).insertId;
  const c = (await run("INSERT INTO courses(workspace_id,name) VALUES (?, 'Math')", [w])).insertId;
  const add = async (workspace, email) => {
    const id = (await run("INSERT INTO leads(workspace_id,email,course_id) VALUES (?,?,?)", [workspace, email, c])).insertId;
    await run("INSERT INTO inbound_events(workspace_id,source,event,status,lead_id,body_hash,payload) VALUES (?,'appx','signup','processed',?,SHA2(?,256),'{}')", [workspace,id,email]);
    return id;
  };
  const first = await add(w,"a@audience.test"), second = await add(w,"b@audience.test");
  await add(ws,"outside@audience.test");
  await run("INSERT INTO enrollments(workspace_id,lead_id,course_id,amount) VALUES (?,?,?,300)", [w,first,c]);
  const now = new Date(Date.now()+1000);
  for (const [filter, expected] of [
    [{}, [first,second]], [{did:"signup",without:"purchase"}, [second]],
    [{course:String(c)}, [second]], [{course:String(c),owners:"1"}, [first,second]],
    [{did:"purchase"}, [first]], [{min:"2"}, [first]], [{did:"demo"}, []],
  ]) {
    const rule = audienceRule(filter,"","UTC");
    const all = audienceQuery(w,rule,now);
    const rows = await q(all.page,all.params), full = await q(all.list,all.params);
    assert.deepEqual(rows.map(r=>r.id).sort(),expected.slice().sort());
    assert.deepEqual(rows.map(r=>r.id),full.map(r=>r.id));
    const totals = await one(all.stats,all.params);
    assert.equal(Number(totals.total), expected.length);
    if (rows.length) assert.equal(Number(rows[0].paid), Number(totals.paid));
    const part = audienceQuery(w,rule,now,rows.slice(0,1).map(r=>r.id));
    assert.deepEqual(await q(part.list,part.params),full.slice(0,1));
  }
});


// ---- cloud storage (R2): images and old years, against a mock S3 server ----
{
  const { startMockR2, useMock } = await jiti.import(`${ROOT}/tests/mock-r2.ts`);
  const png = (n) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(String(n).padEnd(64, "x"))]);
  const upload = (buf) => new File([buf], "a.png", { type: "image/png" });
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  const getImage = async (route, hash) => route.GET(new Request("http://x/a/" + hash), { params: Promise.resolve({ hash }) });
  const wsCloud = (await run("INSERT INTO workspaces (name, slug, timezone, status) VALUES ('Cloud Inst', 'cloud-inst', 'UTC', 'active')")).insertId;
  const mock = await startMockR2();
  const fallbackBuf = png("fallback-in-database"), cloudBuf = png("goes-to-cloud");
  let fallbackHash = "";

  await check("migration 33: assets can be marked as stored in cloud storage", async () => {
    for (const c of ["in_r2", "bytes"]) assert.ok(await one("SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='assets' AND column_name=?", [c]));
  });

  await check("images: a new upload goes to cloud storage, the database keeps no bytes, /a/<hash> serves it and the storage meter still counts it", async () => {
    useMock(mock);
    try {
      const { saveImage } = await L("assets"), route = await jiti.import(`${ROOT}/app/a/[hash]/route.ts`), storage = await L("storage");
      const path = await saveImage(upload(cloudBuf), wsCloud), hash = path.slice(3);
      assert.equal(hash, sha(cloudBuf));
      assert.ok(mock.objects.has(`assets/${hash}`));
      const row = await one("SELECT in_r2, bytes, LENGTH(data) len FROM assets WHERE hash=?", [hash]);
      assert.deepEqual([Number(row.in_r2), Number(row.bytes), Number(row.len)], [1, cloudBuf.length, 0]);
      const res = await getImage(route, hash);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "image/png");
      assert.match(res.headers.get("cache-control"), /immutable/);
      assert.ok(Buffer.from(await res.arrayBuffer()).equals(cloudBuf));
      assert.equal((await storage.storageAll(true)).get(wsCloud).files, cloudBuf.length);
      // The same image uploaded again is not stored twice.
      await saveImage(upload(cloudBuf), wsCloud);
      assert.equal(Number((await one("SELECT COUNT(*) n FROM assets WHERE hash=?", [hash])).n), 1);
    } finally { useMock(null); }
  });

  await check("images: if cloud storage is down at upload time the image is saved in the database instead, and still shows", async () => {
    useMock(mock); mock.mode = "fail";
    const { saveImage } = await L("assets"), route = await jiti.import(`${ROOT}/app/a/[hash]/route.ts`);
    const origError = console.error; console.error = () => {};
    let hash;
    try { hash = (await saveImage(upload(fallbackBuf), wsCloud)).slice(3); } finally { console.error = origError; mock.mode = "ok"; useMock(null); }
    fallbackHash = hash;
    const row = await one("SELECT in_r2, LENGTH(data) len FROM assets WHERE hash=?", [hash]);
    assert.deepEqual([Number(row.in_r2), Number(row.len)], [0, fallbackBuf.length]);
    assert.ok(Buffer.from(await (await getImage(route, hash)).arrayBuffer()).equals(fallbackBuf), "served from the database with no cloud settings at all");
  });

  await check("images: a cloud image is not shown as missing during an outage or without the settings (no caching of the error)", async () => {
    const route = await jiti.import(`${ROOT}/app/a/[hash]/route.ts`), hash = sha(cloudBuf);
    let res = await getImage(route, hash);
    assert.equal(res.status, 503); assert.equal(res.headers.get("cache-control"), "no-store");
    useMock(mock); mock.mode = "fail";
    try { res = await getImage(route, hash); assert.equal(res.status, 502); assert.equal(res.headers.get("cache-control"), "no-store"); } finally { mock.mode = "ok"; }
    mock.objects.delete(`assets/${hash}`);
    try { res = await getImage(route, hash); assert.equal(res.status, 404); } finally { useMock(null); }
    mock.objects.set(`assets/${hash}`, { body: cloudBuf, type: "image/png", meta: {} });
  });

  await check("moving images: a copy that does not match is never trusted (the database keeps the image); a good copy then moves it", async () => {
    const { moveAssetsToCloud, assetsInDatabase } = await L("cloud-archive");
    useMock(mock); mock.mode = "truncate";
    let r;
    try { r = await moveAssetsToCloud(10, 5000); } finally { mock.mode = "ok"; }
    assert.equal(r.moved, 0); assert.equal(r.failed, 1); assert.match(r.error, /does not match/);
    const kept = await one("SELECT in_r2, LENGTH(data) len FROM assets WHERE hash=?", [fallbackHash]);
    assert.deepEqual([Number(kept.in_r2), Number(kept.len)], [0, fallbackBuf.length]);
    try {
      r = await moveAssetsToCloud(10, 5000);
      assert.equal(r.failed, 0); assert.ok(r.moved >= 1); assert.equal(r.remaining, 0); assert.equal(await assetsInDatabase(), 0);
      const done = await one("SELECT in_r2, bytes, LENGTH(data) len FROM assets WHERE hash=?", [fallbackHash]);
      assert.deepEqual([Number(done.in_r2), Number(done.bytes), Number(done.len)], [1, fallbackBuf.length, 0]);
      assert.ok(mock.objects.get(`assets/${fallbackHash}`).body.equals(fallbackBuf));
      assert.equal((await moveAssetsToCloud(10, 5000)).moved, 0, "nothing left to move");
    } finally { useMock(null); }
    // Wrong settings: stops at the first image and says why, instead of failing on every one.
    await run("INSERT INTO assets (workspace_id, hash, mime, data) VALUES (?,?,?,?)", [wsCloud, sha(png("again")), "image/png", png("again")]);
    useMock(mock); process.env.R2_ACCESS_KEY_ID = "WRONG";
    try { r = await moveAssetsToCloud(10, 5000); assert.equal(r.failed, 1); assert.equal(r.remaining, 1); } finally { useMock(null); }
  });

  await check("cloud archive: a past year is saved as a gzip CSV with the same columns, counted, and counts as a copy only while it holds every row", async () => {
    const { archiveYearToCloud, archiveKey, cloudArchives, cloudCopyCovers } = await L("cloud-archive");
    for (let i = 0; i < 5; i++) await run("INSERT INTO inbound_events (workspace_id, source, event, status, note, body_hash, payload, created_at) VALUES (?,?,?,?,?,?,?,?)",
      [wsCloud, "appx", "purchase", "processed", i === 0 ? "=cmd|' /C calc'!A0" : `note ${i}`, sha("e" + i), JSON.stringify({ name: "Ravi, \"Kumar\"", n: i, hindi: "सेना" }), `2024-06-0${i + 1} 10:00:00`]);
    for (let i = 0; i < 3; i++) await run("INSERT INTO messages (workspace_id, to_email, subject, html, track, status, created_at) VALUES (?,?,?,?,?,?,?)", [wsCloud, `s${i}@x.test`, `Subject ${i}`, "<p>BODY-SHOULD-NOT-BE-IN-ARCHIVE</p>", sha("m" + i).slice(0, 32), "sent", `2024-07-0${i + 1} 10:00:00`]);
    useMock(mock);
    try {
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), false, "no copy yet");
      const ev = await archiveYearToCloud(wsCloud, "events", 2024), em = await archiveYearToCloud(wsCloud, "emails", 2024);
      assert.equal(ev.rows, 5); assert.equal(em.rows, 3);
      const csv = gunzipSync(mock.objects.get(archiveKey(wsCloud, "events", 2024)).body).toString("utf8");
      assert.ok(csv.startsWith("\ufeffid,created_at,source,event,status,lead_id,note,payload\r\n"));
      assert.equal(csv.trim().split("\r\n").length, 6, "header plus 5 rows");
      assert.ok(csv.includes("'=cmd"), "a spreadsheet formula is neutralised");
      assert.ok(csv.includes("सेना"), "Hindi text survives");
      const mails = gunzipSync(mock.objects.get(archiveKey(wsCloud, "emails", 2024)).body).toString("utf8");
      assert.ok(!mails.includes("BODY-SHOULD-NOT-BE-IN-ARCHIVE"), "email text is not in the archive");
      assert.deepEqual((await cloudArchives(wsCloud)).map((a) => `${a.kind}-${a.year}`).sort(), ["emails-2024", "events-2024"]);
      assert.equal(await cloudArchives(999999).then((a) => a.length), 0, "another workspace sees none of it");
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), true);
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2023), false, "a year that was never saved");
      await run("INSERT INTO inbound_events (workspace_id, source, event, status, body_hash, payload, created_at) VALUES (?,?,?,?,?,?,?)", [wsCloud, "appx", "signup", "processed", sha("late"), "{}", "2024-12-30 10:00:00"]);
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), false, "a row added after the copy was made: deleting would lose it");
      assert.equal((await archiveYearToCloud(wsCloud, "events", 2024)).rows, 6);
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), true);
    } finally { useMock(null); }
  });

  await check("cloud archive: a save that stops part way never leaves a copy that looks complete", async () => {
    const { archiveYearToCloud, cloudCopyCovers } = await L("cloud-archive");
    useMock(mock);
    try {
      await archiveYearToCloud(wsCloud, "events", 2024);
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), true);
      mock.failAfter = 1; // the old count file is removed, then the connection drops before the upload finishes
      await assert.rejects(archiveYearToCloud(wsCloud, "events", 2024));
      mock.failAfter = undefined;
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), false, "no companion count, so deleting is not allowed");
      assert.equal((await archiveYearToCloud(wsCloud, "events", 2024)).rows, 6, "and saving again repairs it");
      assert.equal(await cloudCopyCovers(wsCloud, "events", 2024), true);
    } finally { mock.failAfter = undefined; useMock(null); }
  });

  await mock.close();
}


// ---- live chat link: student lookup by mobile and/or email ----
await check("chat lookup: matches by email, by mobile (last 10 digits) or both, and reports batches, payment ids, failed, cancelled and refunds", async () => {
  const { studentHistory } = await L("chat-link");
  const w = (await run("INSERT INTO workspaces (name, slug, timezone, status) VALUES ('Chat Inst', 'chat-inst', 'UTC', 'active')")).insertId;
  const course = (await run("INSERT INTO courses (workspace_id, name, fee) VALUES (?, 'Army GD 2027', 699)", [w])).insertId;
  const course2 = (await run("INSERT INTO courses (workspace_id, name, fee) VALUES (?, 'Navy MR 2027', 499)", [w])).insertId;
  const batch = (await run("INSERT INTO batches (workspace_id, course_id, name) VALUES (?,?,'Mission Fauji')", [w, course])).insertId;
  const mk = async (email, phone, name) => (await run("INSERT INTO leads (workspace_id, email, phone, name, status, consent) VALUES (?,?,?,?, 'new', 1)", [w, email, phone, name])).insertId;
  const both = await mk("ravi@x.test", "+91 98765 43210", "Ravi");
  const sameMobile = await mk("ravi.second@x.test", "09876543210", "Ravi 2");
  const onlyEmail = await mk("only@x.test", "", "Only Email");
  await mk("other@x.test", "+91 70000 00000", "Other");
  await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, batch_id, amount, payment_ref, source) VALUES (?,?,?,?,?,?, 'appx')", [w, both, course, batch, 699, "pay_ABC123xyz"]);
  const refundedId = (await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, amount, payment_ref, source) VALUES (?,?,?,?,?, 'appx')", [w, both, course2, 499, "pay_REF456xyz"])).insertId;
  await run("UPDATE enrollments SET status='refunded', refunded_at=UTC_TIMESTAMP() WHERE id=?", [refundedId]);
  await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [w, both, "appx.signup", "Signed up"]);
  await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [w, both, "appx.payment_cancelled", "Army GD 2027 · status failed · ₹699 · pay_FAIL789xyz"]);
  await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [w, both, "appx.payment_cancelled", "Navy MR 2027 · ₹499"]);
  await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [w, sameMobile, "appx.payment_cancelled", "Navy MR 2027 · ₹499"]);

  const r = await studentHistory(w, "+91 98765 43210", "ravi@x.test");
  assert.equal(r.matched, true);
  assert.deepEqual(r.profiles.map((p) => p.email).sort(), ["ravi.second@x.test", "ravi@x.test"], "found through both the email and the mobile");
  const p = r.profiles.find((x) => x.email === "ravi@x.test");
  assert.deepEqual(p.matched_by.sort(), ["email", "mobile"]);
  assert.deepEqual(r.profiles.find((x) => x.email === "ravi.second@x.test").matched_by, ["mobile"]);
  const bought = p.purchases.find((x) => x.course === "Army GD 2027");
  assert.deepEqual([bought.batch, bought.amount, bought.payment_id, bought.status], ["Mission Fauji", 699, "pay_ABC123xyz", "active"]);
  assert.equal(p.failed_payments.length, 1); assert.equal(p.failed_payments[0].txn, "pay_FAIL789xyz"); assert.equal(p.failed_payments[0].amount, 699);
  assert.equal(p.cancelled_payments.length, 1); assert.equal(p.cancelled_payments[0].course, "Navy MR 2027");
  assert.equal(p.refunds.length, 1); assert.equal(p.refunds[0].txn, "pay_REF456xyz");
  assert.deepEqual([p.totals.batches, p.totals.paid], [1, 699], "a refunded purchase is not counted as a batch or as paid");
  // Only the email, only the mobile, neither.
  assert.deepEqual((await studentHistory(w, "", "only@x.test")).profiles.map((x) => x.matched_by), [["email"]]);
  assert.deepEqual((await studentHistory(w, "98765-43210", "")).profiles.map((x) => x.email).sort(), ["ravi.second@x.test", "ravi@x.test"]);
  assert.equal((await studentHistory(w, "11111 11111", "nobody@x.test")).matched, false);
  assert.equal((await studentHistory(w, "", "")).matched, false);
  // Another business never sees this student.
  assert.equal((await studentHistory(w + 1000, "+91 98765 43210", "ravi@x.test")).matched, false);
  assert.ok(onlyEmail);
});


for (const r of results) console.log(r.join("  "));
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
await db.pool().end();
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
