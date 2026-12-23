import { one, q, run, pool, getSetting, setSetting } from "./db";
import { MIGRATIONS, SCHEMA } from "./schema";
import { hashPassword, randomToken } from "./pure";
import { ALL_PLATFORM } from "./perm";
import { WORKFLOW_TEMPLATES, defaultPage } from "./domain";

const SCHEMA_VERSION = 32; // see the note on migration 33 in schema.ts
const g = globalThis as unknown as { __booted?: boolean; __booting?: Promise<void> };

export async function boot() {
  if (g.__booted) return;
  if (!process.env.DATABASE_URL) return console.warn("[boot] DATABASE_URL not set; skipping database setup");
  if (!g.__booting) g.__booting = initialize().finally(() => { g.__booting = undefined; });
  return g.__booting;
}

async function initialize() {
  const c = await pool().getConnection();
  const lockName = `admitflow:migrate:${c.config.database}`.slice(0, 64);
  let locked = false;
  try {
    const lock = await one("SELECT GET_LOCK(?, 60) won", [lockName], c);
    if (Number(lock?.won) !== 1) throw new Error("Database migrations are busy. Retry startup after the other instance finishes.");
    locked = true;
    const v = await getSetting("schema_version", 0).catch(() => 0);
    if (v < SCHEMA_VERSION) {
      for (const sql of SCHEMA) await run(sql);
      for (let n = Math.max(2, v + 1); n <= SCHEMA_VERSION; n++) for (const sql of MIGRATIONS[n] ?? []) await run(sql);
      await setSetting("schema_version", SCHEMA_VERSION);
    }
    await seedBase();
    // Stored secrets move to the current key (after an APP_SECRET change, or from the older key format). In the background: start-up never waits.
    import("./rotate").then((m) => m.reencryptSecrets()).then((r) => { if (r.moved || r.unreadable) console.warn(`[boot] re-encrypted ${r.moved} stored secrets; ${r.unreadable} could not be opened with APP_SECRET or APP_SECRET_OLD`); }).catch((e) => console.error("[boot] re-encrypt", e));
    await planStorage();
    // Fictional institutes are for local development only, never a live database.
    if (process.env.SEED_DEMO === "1" && process.env.NODE_ENV !== "production") { await seedDemo(); await demoWorkflows(); }
  } catch (e) {
    console.error("[boot] database setup failed", e);
    throw e;
  } finally {
    if (locked) await run("SELECT RELEASE_LOCK(?)", [lockName], c).catch(() => {});
    c.release();
  }
  g.__booted = true;
  // In-process ticker. The hosting cron hitting /api/cron is the backstop if the process sleeps.
  // DISABLE_JOBS=1 keeps a local copy that shares the live database from sending live emails.
  if (process.env.DISABLE_JOBS === "1") return;
  const { tick } = await import("./jobs");
  // Looks for work every 5 seconds, so an email leaves moments after it is queued. While there is a backlog it goes
  // straight on to the next round. Speed is not limited here: each mailbox keeps its own safe pace (lib/mail.ts), so a
  // busy business never slows the others.
  const loop = async () => {
    const r = await tick().catch((e) => { console.error("[jobs]", e); return { claimed: 0 }; });
    setTimeout(loop, r.claimed > 0 ? 200 : 5000).unref();
  };
  setTimeout(loop, 5000).unref();
  // Deploys empty the numbers kept in memory. Pages count them again when opened (lib/memo.ts then serves the last count for up
  // to 30 minutes while it reads again in the background). Counting them ahead of time read and parsed weeks of app events, which
  // held up incoming webhooks (Appx) and caused lock-wait timeouts: every 20 minutes until 23 Dec, and on each restart after that.
  // WARM_ON_START=1 brings back one warm-up at start-up (dashboard and Hot leads first, then the reports, never side by side).
  if (process.env.WARM_ON_START === "1") {
    const [{ warmPages }, { warmReports }] = await Promise.all([import("./warm"), import("./analytics")]);
    setTimeout(() => warmPages().then(warmReports).catch((e) => console.error("[warm]", e)), 1_000).unref();
  }
}

async function user(email: string, name: string, extra: Record<string, unknown> = {}) {
  const pw = process.env.SEED_PASSWORD;
  if (!pw) throw new Error("SEED_PASSWORD is required to seed accounts");
  const cols = { email, name, password_hash: hashPassword(pw), email_verified_at: new Date(), ...extra };
  return (await run(`INSERT INTO users (${Object.keys(cols).join(",")}) VALUES (?)`, [Object.values(cols)])).insertId;
}

async function seedBase() {
  // The admin account is checked on its own: on a new database it must exist even when the plans below are already there.
  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_PASSWORD && !(await one("SELECT id FROM users WHERE email=?", [process.env.SEED_ADMIN_EMAIL.toLowerCase()]))) {
    await user(process.env.SEED_ADMIN_EMAIL.toLowerCase(), "Platform Admin", { is_platform: 1, platform_perms: JSON.stringify(ALL_PLATFORM) });
  }
  // Sale plans exist already: done. (A migration adds the "lifetime" plan first, so "any plan" is not the right test.)
  if (await one("SELECT id FROM plans WHERE code IN ('starter','growth','pro') LIMIT 1")) return;
  const plan = (code: string, name: string, description: string, m: number, a: number, trial: number, limits: object, features: string[], sort: number) =>
    run("INSERT INTO plans (code, name, description, price_monthly, price_annual, trial_days, limits, features, sort) VALUES (?,?,?,?,?,?,?,?,?)", [code, name, description, m, a, trial, JSON.stringify(limits), JSON.stringify(features), sort]);
  // Placeholder prices: edit in Super Admin > Plans before launch.
  await plan("starter", "Starter", "For a single-course institute getting started.", 1499, 14990, 14, { contacts: 1000, seats: 2, sends: 5000, pages: 3, workflows: 2 }, ["Landing pages and forms", "Broadcast campaigns", "Enquiry follow-up automation"], 1);
  await plan("growth", "Growth", "For growing institutes with an admissions team.", 3999, 39990, 14, { contacts: 10000, seats: 6, sends: 50000, pages: 15, workflows: 10 }, ["Everything in Starter", "All automation templates", "Offers and scholarships", "Custom roles"], 2);
  await plan("pro", "Pro", "For multi-course institutes at scale.", 8999, 89990, 0, { contacts: 50000, seats: 20, sends: 250000, pages: 60, workflows: 40 }, ["Everything in Growth", "Priority support", "Own SMTP sender per institute"], 3);
  await run("INSERT INTO saas_coupons (code, percent_off, max_redemptions) VALUES ('WELCOME20', 20, 100)");
  await setSetting("grace_days", 5);
  await setSetting("seo", { title: "Admissions and email marketing for coaching institutes", description: "Capture enquiries, nurture them with automated email and convert them into enrollments, all in one workspace per institute.", ogImage: "" });
}

/** Demo institute gets every workflow template active, including ones added after it was first seeded. */
async function demoWorkflows() {
  const ws = await one("SELECT id FROM workspaces WHERE slug='brightpath'");
  if (!ws) return;
  for (const t of WORKFLOW_TEMPLATES) {
    if (await one("SELECT id FROM workflows WHERE workspace_id=? AND trigger_type=?", [ws.id, t.trigger_type])) continue;
    await run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,?,?,?,?, 'active')", [ws.id, t.name, t.category, t.trigger_type, JSON.stringify(t.trigger_config ?? {}), JSON.stringify(t.steps), JSON.stringify(t.steps)]);
  }
}

async function seedDemo() {
  if (await one("SELECT id FROM workspaces LIMIT 1")) return;
  const plans = Object.fromEntries((await q("SELECT id, code FROM plans")).map((p) => [p.code, p.id]));
  const day = 864e5, now = Date.now();
  const mkWs = async (name: string, slug: string, color: string, cols: Record<string, unknown>) => {
    const all = { name, slug, brand: JSON.stringify({ color, tagline: "Admissions open" }), sender: JSON.stringify({ from_name: name }), onboarding_step: 6, ...cols };
    return (await run(`INSERT INTO workspaces (${Object.keys(all).join(",")}) VALUES (?)`, [Object.values(all)])).insertId;
  };
  const member = (ws: number, uid: number, role: string) => run("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?,?,?)", [ws, uid, role]);

  // Institute 1: paid and busy
  const sub = "sub_sbx_demo" + randomToken(4);
  const a = await mkWs("Brightpath Academy", "brightpath", "#4f46e5", { status: "active", plan_id: plans.growth, provider_subscription_id: sub, current_period_end: new Date(now + 21 * day) });
  await run("INSERT INTO sandbox_subscriptions (id, workspace_id, plan_id, billing_interval, status, current_end) VALUES (?,?,?, 'monthly', 'active', ?)", [sub, a, plans.growth, new Date(now + 21 * day)]);
  await run("INSERT INTO invoices (workspace_id, provider_invoice_id, amount, currency, status, description, paid_at) VALUES (?,?,3999,'INR','paid','Subscription started',?)", [a, "pay_sbx_seed1", new Date(now - 9 * day)]);
  await run("INSERT INTO subscription_events (workspace_id, type, detail) VALUES (?, 'status.active', '{\"from\":\"pending\"}')", [a]);
  for (const [role, name] of [["owner", "Asha Verma"], ["admin", "Rohan Mehta"], ["admissions", "Neha Kapoor"], ["marketing", "Imran Sheikh"], ["billing", "Divya Nair"], ["viewer", "Karan Joshi"]]) {
    await member(a, await user(`${role}@brightpath.test`, name), role);
  }
  const course = async (ws: number, name: string, fee: number) => (await run("INSERT INTO courses (workspace_id, name, description, fee, purchase_url) VALUES (?,?,?,?,?)", [ws, name, `${name}: live classes, mock tests and mentoring.`, fee, `https://example.test/app/course/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`])).insertId;
  const c1 = await course(a, "NDA Foundation", 24000), c2 = await course(a, "CDS Crash Course", 12000), c3 = await course(a, "SSB Interview Prep", 18000);
  const b1 = (await run("INSERT INTO batches (workspace_id, course_id, name, start_date, seats, fee) VALUES (?,?,?,?,60,24000)", [a, c1, "NDA Foundation: January Morning", new Date(now + 20 * day)])).insertId;
  await run("INSERT INTO batches (workspace_id, course_id, name, start_date, seats, fee) VALUES (?,?,?,?,40,12000)", [a, c2, "CDS Weekend Batch", new Date(now + 35 * day)]);
  const o1 = (await run("INSERT INTO offers (workspace_id, name, type, value, code, course_id, starts_at, ends_at, max_redemptions, claimed_count, redeemed_count) VALUES (?, 'Early bird 15%', 'early_bird', 15, 'EARLY15', ?, ?, ?, 50, 3, 1)", [a, c1, new Date(now - 5 * day), new Date(now + 10 * day)])).insertId;
  const o2 = (await run("INSERT INTO offers (workspace_id, name, type, value, code, course_id, max_redemptions, eligibility) VALUES (?, 'Merit scholarship 40%', 'scholarship', 40, NULL, ?, 10, 'Scored 85% or above in Class 12')", [a, c1])).insertId;
  await run("INSERT INTO offers (workspace_id, name, type, value, code, ends_at, status) VALUES (?, 'Diwali flat 2000 off', 'fixed', 2000, 'DIWALI2K', ?, 'expired')", [a, new Date(now - 3 * day)]);

  const first = ["Aarav", "Vivaan", "Aditya", "Ishaan", "Kabir", "Ananya", "Diya", "Meera", "Saanvi", "Riya", "Arjun", "Dev", "Tara", "Zoya", "Nikhil", "Pooja", "Rahul", "Sneha", "Yash", "Kavya", "Manav", "Isha", "Harsh", "Naina"];
  const last = ["Sharma", "Patel", "Singh", "Reddy", "Iyer", "Khan", "Das", "Gupta"], sources = ["landing_page", "import", "manual", "referral", "instagram"], statuses = ["new", "new", "contacted", "qualified", "demo", "enrolled", "lost"];
  const leadIds: number[] = [];
  for (let i = 0; i < 48; i++) {
    const fn = first[i % first.length], ln = last[(i * 3) % last.length], st = statuses[i % statuses.length];
    const r = await run("INSERT INTO leads (workspace_id, email, name, phone, status, source, consent, consent_at, consent_text, course_id, tags, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", [
      a, `${fn}.${ln}${i}@example.test`.toLowerCase(), `${fn} ${ln}`, `+91 90000 ${String(10000 + i * 37).slice(0, 5)}`, st, sources[i % sources.length], i % 9 ? 1 : 0, i % 9 ? new Date(now - i * day) : null, i % 9 ? "Form consent" : null, [c1, c2, c3][i % 3], i % 4 === 0 ? "hot,callback" : i % 5 === 0 ? "scholarship" : "", new Date(now - (i % 30) * day - i * 3600000),
    ]);
    leadIds.push(r.insertId);
    await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?, 'lead.created', ?)", [a, r.insertId, `Source: ${sources[i % sources.length]}`]);
  }
  await run("UPDATE leads SET name='Bhagyalakshmi Venkatanarasimharajuvaripeta Subramaniam-Krishnamurthy', tags='hot,callback,long-name-check' WHERE id=?", [leadIds[1]]);
  await run("UPDATE leads SET unsubscribed_at=UTC_TIMESTAMP() WHERE id=?", [leadIds[2]]);
  await run("INSERT INTO suppressions (workspace_id, email, reason) SELECT workspace_id, email, 'unsubscribe' FROM leads WHERE id=?", [leadIds[2]]);

  const camp = (await run("INSERT INTO campaigns (workspace_id, name, subject, html, status, sent_at) VALUES (?, 'January batch announcement', 'New NDA batch starts in January', '<p>Hi {{first_name|there}}, our January batch is open.</p>', 'sent', ?)", [a, new Date(now - 6 * day)])).insertId;
  await run("INSERT INTO campaigns (workspace_id, name, subject, html, status) VALUES (?, 'Scholarship test invite', 'Win up to 40% scholarship', '<p>Hi {{first_name|there}}, register for our scholarship test.</p>', 'draft')", [a]);
  for (let i = 0; i < 30; i++) {
    await run("INSERT INTO messages (workspace_id, lead_id, campaign_id, to_email, subject, status, provider_id, track, sent_at, opened_at, clicked_at) SELECT ?, id, ?, email, 'New NDA batch starts in January', ?, 'simulated', ?, ?, ?, ? FROM leads WHERE id=?", [
      a, camp, i === 7 ? "bounced" : "sent", randomToken(16), new Date(now - 6 * day), i % 2 ? new Date(now - 6 * day + 3600000) : null, i % 5 === 0 ? new Date(now - 6 * day + 7200000) : null, leadIds[i],
    ]);
  }
  await run("INSERT INTO usage_counters (workspace_id, period, sends) VALUES (?, ?, 30)", [a, new Date().toISOString().slice(0, 7)]);
  for (const [i, lid] of leadIds.filter((_, i) => statuses[i % statuses.length] === "enrolled").entries()) {
    await run("INSERT INTO enrollments (workspace_id, lead_id, course_id, batch_id, offer_id, campaign_id, amount, source, created_at) VALUES (?,?,?,?,?,?,?,?,?)", [a, lid, [c1, c2, c3][i % 3], i % 3 === 0 ? b1 : null, i === 0 ? o1 : null, i % 2 ? camp : null, [24000, 12000, 18000][i % 3], i % 2 ? "checkout" : "manual", new Date(now - i * 2 * day)]);
  }
  await run("INSERT INTO offer_claims (workspace_id, offer_id, lead_id, status, confirmed_at) VALUES (?,?,?, 'confirmed', UTC_TIMESTAMP()), (?,?,?, 'claimed', NULL), (?,?,?, 'claimed', NULL)", [a, o1, leadIds[5], a, o1, leadIds[8], a, o1, leadIds[9]]);
  await run("INSERT INTO scholarship_applications (workspace_id, offer_id, lead_id, statement) VALUES (?,?,?, 'I scored 91% in Class 12 and my father is a retired serviceman.'), (?,?,?, 'First-generation aspirant from a farming family, scored 87%.')", [a, o2, leadIds[10], a, o2, leadIds[15]]);
  await run("INSERT INTO segments (workspace_id, name, filter) VALUES (?, 'Hot leads', '{\"tag\":\"hot\"}'), (?, 'New enquiries with consent', '{\"status\":\"new\",\"consent\":\"yes\"}')", [a, a]);
  await run("INSERT INTO templates (workspace_id, name, subject, html) VALUES (?, 'Batch announcement', 'New batch of {{course|our course}}', '<h2>New batch announced</h2><p>Hi {{first_name|there}},</p><p>Admissions are open at {{institute}}.</p>')", [a]);
  const page = { ...defaultPage("batch", "NDA Foundation"), eventAt: new Date(now + 20 * day).toISOString(), checkout: true };
  await run("INSERT INTO pages (workspace_id, slug, type, title, status, draft, published, course_id, batch_id, offer_id, preview_token, published_at) VALUES (?, 'nda-january', 'batch', 'NDA Foundation: January batch', 'published', ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())", [a, JSON.stringify(page), JSON.stringify(page), c1, b1, o1, randomToken(16)]);
  const demo = defaultPage("demo", "SSB Interview Prep");
  await run("INSERT INTO pages (workspace_id, slug, type, title, status, draft, course_id, preview_token) VALUES (?, 'ssb-demo', 'demo', 'SSB demo class', 'draft', ?, ?, ?)", [a, JSON.stringify(demo), c3, randomToken(16)]);
  for (const t of WORKFLOW_TEMPLATES) {
    const live = ["enquiry", "welcome", "offer"].includes(t.key);
    await run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,?,?,?,?,?)", [a, t.name, t.category, t.trigger_type, JSON.stringify(t.trigger_config ?? {}), live ? JSON.stringify(t.steps) : null, JSON.stringify(t.steps), live ? "active" : "draft"]);
  }

  // Institute 2: brand new, on trial, almost empty (for empty states and cross-tenant checks)
  const b = await mkWs("Summit Defence Coaching", "summit", "#0d9488", { status: "trialing", plan_id: plans.starter, trial_ends_at: new Date(now + 9 * day), onboarding_step: 6 });
  await run("INSERT INTO subscription_events (workspace_id, type, detail) VALUES (?, 'trial.started', '{\"plan\":\"starter\"}')", [b]);
  await member(b, await user("owner@summit.test", "Meenal Rao"), "owner");
  const sc = await course(b, "AFCAT Complete", 15000);
  await run("INSERT INTO leads (workspace_id, email, name, status, source, consent, consent_at, course_id) VALUES (?, 'summit.lead@example.test', 'Summit Only Lead', 'new', 'manual', 1, UTC_TIMESTAMP(), ?)", [b, sc]);

  await run("INSERT INTO demo_requests (name, email, phone, institute, message) VALUES ('Sunil Agarwal', 'sunil@example.test', '+91 98888 12345', 'Agarwal Classes', 'We have 3 branches and about 4,000 enquiries a year. Can we import from Excel?')");
  if (process.env.SEED_PASSWORD) await user("support@admitflow.test", "Support Staff", { is_platform: 1, platform_perms: JSON.stringify(["clients.view", "support.view"]) }).catch(() => {});
}

/** Plans saved before storage existed get a size: Starter 1 GB, Growth 1.5 GB, Pro 5 GB (others 1 GB). Runs once per plan. */
async function planStorage() {
  const SIZE: Record<string, number> = { starter: 1024, growth: 1536, pro: 5120 };
  for (const p of await q("SELECT id, code, limits, features FROM plans")) {
    const l = JSON.parse(String(p.limits || "{}"));
    // The limits are listed on the card already, so the bullets only add what the limits do not say.
    if (p.code === "lifetime" && String(p.features ?? "").includes("Unlimited contacts, team seats and emails")) {
      await run("UPDATE plans SET features=? WHERE id=?", [JSON.stringify(["Valid for 3 years from activation", "Every feature included", "Emails go from your own email account (set up once in Settings)", "Activated by our team"]), p.id]);
    }
    if (p.code === "lifetime" && l.storage == null) {
      await run("UPDATE plans SET limits=?, description=IF(description LIKE 'Pay once, use forever%', ?, description), features=? WHERE id=?", [JSON.stringify({ ...l, unlimited: true, storage: 3072 }),
        "Pay once, valid for 3 years. Unlimited contacts, emails, pages and automations, with 3 GB storage.",
        JSON.stringify(["Valid for 3 years from activation", "Every feature included", "Emails go from your own email account (set up once in Settings)", "Activated by our team"]), p.id]);
      continue;
    }
    if (l.storage != null || l.unlimited) continue;
    await run("UPDATE plans SET limits=? WHERE id=?", [JSON.stringify({ ...l, storage: SIZE[String(p.code)] ?? 1024 }), p.id]);
  }
}
