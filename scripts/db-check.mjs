// Database checks for the email pipeline, settings and billing, run against a THROWAWAY local MariaDB (never the live one).
//   docker run -d --name emp-testdb -e MARIADB_ROOT_PASSWORD=testroot -e MARIADB_DATABASE=emp_test -p 33306:3306 mariadb:11
//   TEST_DATABASE_URL=mysql://root:testroot@127.0.0.1:33306/emp_test npm run test:db
// It drops every table in that database first, so it refuses any host other than this computer.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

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

// Fresh schema, as production builds it (all migrations, then 21).
for (const t of (await q("SELECT table_name t FROM information_schema.tables WHERE table_schema=DATABASE()")).map((r) => r.t ?? r.TABLE_NAME)) await run(`DROP TABLE IF EXISTS \`${t}\``);
await boot();
const ver = await db.getSetting("schema_version", 0);

const ws = (await run("INSERT INTO workspaces (name, slug, timezone, status, automail) VALUES ('Test Inst', 'test-inst', 'Asia/Kolkata', 'active', ?)", [JSON.stringify({ on: true, types: { "batch.launch": true, "payment.refunded": true } })])).insertId;
const course = (await run("INSERT INTO courses (workspace_id, name, fee, purchase_url) VALUES (?, 'NDA 2027', 999, 'https://x.test/buy-old')", [ws])).insertId;
const lead = async (email, status = "new") => (await run("INSERT INTO leads (workspace_id, email, name, status, course_id, consent) VALUES (?,?,?,?,?,1)", [ws, email, email.split("@")[0], status, course])).insertId;

await check("schema built up to version 22 (step_id column there)", async () => { assert.equal(Number(ver), 22); assert.ok(await one("SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='messages' AND column_name='step_id'")); });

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
  await run("UPDATE workspaces SET ads='{broken' WHERE id=?", [ws]);
  await assert.rejects(() => db.updateWsJson(ws, "ads", (c) => ({ ...c, x: 1 })), /could not be read/);
  assert.equal((await one("SELECT ads FROM workspaces WHERE id=?", [ws])).ads, "{broken");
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

for (const r of results) console.log(r.join("  "));
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
await db.pool().end();
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
