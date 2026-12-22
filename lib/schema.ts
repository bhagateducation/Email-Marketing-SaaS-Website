// Idempotent schema. JSON is stored as LONGTEXT so it behaves the same on MySQL and MariaDB.
const T = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const id = "id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY";
const ws = "workspace_id BIGINT UNSIGNED NOT NULL";
const ts = "created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP";

export const SCHEMA: string[] = [
  // An email can have one client account (is_platform=0) and one owner/staff account (is_platform=1), each with its own password.
  `CREATE TABLE IF NOT EXISTS users (${id}, email VARCHAR(190) NOT NULL, name VARCHAR(120) NOT NULL DEFAULT '',
    password_hash VARCHAR(255), email_verified_at DATETIME NULL, is_platform TINYINT NOT NULL DEFAULT 0,
    platform_perms LONGTEXT, totp_secret VARCHAR(64), totp_enabled TINYINT NOT NULL DEFAULT 0, disabled TINYINT NOT NULL DEFAULT 0, ${ts}, UNIQUE KEY email_kind (email, is_platform)) ${T}`,
  `CREATE TABLE IF NOT EXISTS sessions (id CHAR(64) PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, mfa_ok TINYINT NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL, ip VARCHAR(64), ${ts}, KEY (user_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS tokens (${id}, kind VARCHAR(20) NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE, email VARCHAR(190) NOT NULL,
    data LONGTEXT, expires_at DATETIME NOT NULL, used_at DATETIME NULL, ${ts}, KEY (email, kind)) ${T}`,
  `CREATE TABLE IF NOT EXISTS plans (${id}, code VARCHAR(40) NOT NULL UNIQUE, name VARCHAR(80) NOT NULL, description VARCHAR(255) NOT NULL DEFAULT '',
    currency CHAR(3) NOT NULL DEFAULT 'INR', price_monthly INT NOT NULL DEFAULT 0, price_annual INT NOT NULL DEFAULT 0, trial_days INT NOT NULL DEFAULT 0,
    limits LONGTEXT NOT NULL, features LONGTEXT, is_public TINYINT NOT NULL DEFAULT 1, active TINYINT NOT NULL DEFAULT 1, sort INT NOT NULL DEFAULT 0,
    provider_plan_monthly VARCHAR(80), provider_plan_annual VARCHAR(80), ${ts}) ${T}`,
  `CREATE TABLE IF NOT EXISTS workspaces (${id}, name VARCHAR(120) NOT NULL, slug VARCHAR(60) NOT NULL UNIQUE, timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
    brand LONGTEXT, sender LONGTEXT, status VARCHAR(20) NOT NULL DEFAULT 'pending', plan_id BIGINT UNSIGNED NULL, billing_interval VARCHAR(10) NOT NULL DEFAULT 'monthly',
    provider_customer_id VARCHAR(80), provider_subscription_id VARCHAR(80), current_period_end DATETIME NULL, cancel_at_period_end TINYINT NOT NULL DEFAULT 0,
    pending_plan_id BIGINT UNSIGNED NULL, trial_ends_at DATETIME NULL, grace_ends_at DATETIME NULL, override_until DATETIME NULL, override_reason VARCHAR(255),
    onboarding_step INT NOT NULL DEFAULT 0, ${ts}, KEY (provider_subscription_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS permission_groups (${id}, ${ws}, name VARCHAR(80) NOT NULL, permissions LONGTEXT NOT NULL, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS memberships (${id}, ${ws}, user_id BIGINT UNSIGNED NULL, invited_email VARCHAR(190), role VARCHAR(20) NOT NULL DEFAULT 'viewer', group_id BIGINT UNSIGNED NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'active', ${ts}, UNIQUE KEY (workspace_id, user_id), KEY (user_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS saas_coupons (${id}, code VARCHAR(40) NOT NULL UNIQUE, percent_off INT NOT NULL DEFAULT 0, amount_off INT NOT NULL DEFAULT 0,
    max_redemptions INT NULL, redeemed INT NOT NULL DEFAULT 0, expires_at DATETIME NULL, active TINYINT NOT NULL DEFAULT 1, provider_offer_id VARCHAR(80), ${ts}) ${T}`,
  `CREATE TABLE IF NOT EXISTS checkout_sessions (${id}, token CHAR(48) NOT NULL UNIQUE, kind VARCHAR(10) NOT NULL, ${ws}, plan_id BIGINT UNSIGNED NULL, billing_interval VARCHAR(10),
    coupon_id BIGINT UNSIGNED NULL, amount INT NOT NULL DEFAULT 0, currency CHAR(3) NOT NULL DEFAULT 'INR', status VARCHAR(12) NOT NULL DEFAULT 'pending',
    provider_ref VARCHAR(80), url VARCHAR(500), data LONGTEXT, ${ts}, KEY (workspace_id), KEY (provider_ref)) ${T}`,
  `CREATE TABLE IF NOT EXISTS sandbox_subscriptions (id VARCHAR(80) PRIMARY KEY, ${ws}, plan_id BIGINT UNSIGNED NOT NULL, billing_interval VARCHAR(10) NOT NULL,
    status VARCHAR(20) NOT NULL, current_end DATETIME NULL, cancel_at_cycle_end TINYINT NOT NULL DEFAULT 0, ${ts}) ${T}`,
  `CREATE TABLE IF NOT EXISTS webhook_events (${id}, provider VARCHAR(20) NOT NULL, event_id VARCHAR(120) NOT NULL, type VARCHAR(60) NOT NULL, workspace_id BIGINT UNSIGNED NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'received', note VARCHAR(255), payload LONGTEXT, ${ts}, UNIQUE KEY (provider, event_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS subscription_events (${id}, ${ws}, type VARCHAR(40) NOT NULL, detail LONGTEXT, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS invoices (${id}, ${ws}, provider_invoice_id VARCHAR(80) NOT NULL UNIQUE, amount INT NOT NULL, currency CHAR(3) NOT NULL, status VARCHAR(12) NOT NULL,
    description VARCHAR(190), paid_at DATETIME NULL, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS usage_counters (${ws}, period CHAR(7) NOT NULL, sends INT NOT NULL DEFAULT 0, PRIMARY KEY (workspace_id, period)) ${T}`,
  `CREATE TABLE IF NOT EXISTS demo_requests (${id}, name VARCHAR(120) NOT NULL, email VARCHAR(190) NOT NULL, phone VARCHAR(30), institute VARCHAR(160), message TEXT,
    status VARCHAR(12) NOT NULL DEFAULT 'new', ${ts}) ${T}`,
  `CREATE TABLE IF NOT EXISTS settings (k VARCHAR(60) PRIMARY KEY, v LONGTEXT NOT NULL) ${T}`,
  `CREATE TABLE IF NOT EXISTS audit_logs (${id}, actor_id BIGINT UNSIGNED NULL, actor_type VARCHAR(12) NOT NULL, workspace_id BIGINT UNSIGNED NULL, action VARCHAR(80) NOT NULL,
    target VARCHAR(190), reason VARCHAR(255), meta LONGTEXT, ip VARCHAR(64), ${ts}, KEY (workspace_id, created_at), KEY (created_at)) ${T}`,
  `CREATE TABLE IF NOT EXISTS support_sessions (${id}, staff_id BIGINT UNSIGNED NOT NULL, ${ws}, reason VARCHAR(255) NOT NULL, expires_at DATETIME NOT NULL, ended_at DATETIME NULL, ${ts},
    KEY (staff_id, workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS rate_limits (k VARCHAR(190) PRIMARY KEY, n INT NOT NULL, reset_at DATETIME NOT NULL) ${T}`,

  `CREATE TABLE IF NOT EXISTS courses (${id}, ${ws}, name VARCHAR(160) NOT NULL, description TEXT, fee INT NOT NULL DEFAULT 0, active TINYINT NOT NULL DEFAULT 1, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS batches (${id}, ${ws}, course_id BIGINT UNSIGNED NOT NULL, name VARCHAR(160) NOT NULL, start_date DATETIME NULL, end_date DATETIME NULL,
    seats INT NULL, fee INT NULL, mode VARCHAR(20) NOT NULL DEFAULT 'online', status VARCHAR(12) NOT NULL DEFAULT 'upcoming', launch_notified TINYINT NOT NULL DEFAULT 0, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS leads (${id}, ${ws}, email VARCHAR(190) NOT NULL, name VARCHAR(120) NOT NULL DEFAULT '', phone VARCHAR(30), status VARCHAR(16) NOT NULL DEFAULT 'new',
    source VARCHAR(60) NOT NULL DEFAULT 'manual', utm LONGTEXT, consent TINYINT NOT NULL DEFAULT 0, consent_at DATETIME NULL, consent_text VARCHAR(255),
    unsubscribed_at DATETIME NULL, bounced_at DATETIME NULL, course_id BIGINT UNSIGNED NULL, tags VARCHAR(500) NOT NULL DEFAULT '', ${ts},
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY (workspace_id, email), KEY (workspace_id, status), KEY (workspace_id, created_at)) ${T}`,
  `CREATE TABLE IF NOT EXISTS lead_activities (${id}, ${ws}, lead_id BIGINT UNSIGNED NOT NULL, type VARCHAR(40) NOT NULL, detail VARCHAR(500), ${ts}, KEY (workspace_id, lead_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS suppressions (${ws}, email VARCHAR(190) NOT NULL, reason VARCHAR(20) NOT NULL, ${ts}, PRIMARY KEY (workspace_id, email)) ${T}`,
  `CREATE TABLE IF NOT EXISTS segments (${id}, ${ws}, name VARCHAR(120) NOT NULL, filter LONGTEXT NOT NULL, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS imports (${id}, ${ws}, user_id BIGINT UNSIGNED NOT NULL, filename VARCHAR(190), total INT NOT NULL, created_n INT NOT NULL, updated_n INT NOT NULL,
    invalid_n INT NOT NULL, invalid_rows LONGTEXT, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS offers (${id}, ${ws}, name VARCHAR(160) NOT NULL, type VARCHAR(16) NOT NULL, value INT NOT NULL DEFAULT 0, code VARCHAR(40), course_id BIGINT UNSIGNED NULL,
    starts_at DATETIME NULL, ends_at DATETIME NULL, max_redemptions INT NULL, claimed_count INT NOT NULL DEFAULT 0, redeemed_count INT NOT NULL DEFAULT 0,
    eligibility VARCHAR(255) NOT NULL DEFAULT '', status VARCHAR(12) NOT NULL DEFAULT 'active', expiry_notified TINYINT NOT NULL DEFAULT 0, ${ts},
    KEY (workspace_id), UNIQUE KEY (workspace_id, code)) ${T}`,
  `CREATE TABLE IF NOT EXISTS offer_claims (${id}, ${ws}, offer_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'claimed',
    confirmed_at DATETIME NULL, ${ts}, UNIQUE KEY (offer_id, lead_id), KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS scholarship_applications (${id}, ${ws}, offer_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, statement TEXT, status VARCHAR(12) NOT NULL DEFAULT 'pending',
    reviewer_id BIGINT UNSIGNED NULL, reviewed_at DATETIME NULL, note VARCHAR(500), ${ts}, UNIQUE KEY (offer_id, lead_id), KEY (workspace_id, status)) ${T}`,
  `CREATE TABLE IF NOT EXISTS pages (${id}, ${ws}, slug VARCHAR(80) NOT NULL, type VARCHAR(16) NOT NULL, title VARCHAR(190) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'draft',
    draft LONGTEXT NOT NULL, published LONGTEXT, course_id BIGINT UNSIGNED NULL, batch_id BIGINT UNSIGNED NULL, offer_id BIGINT UNSIGNED NULL, preview_token CHAR(32) NOT NULL,
    published_at DATETIME NULL, ${ts}, UNIQUE KEY (workspace_id, slug)) ${T}`,
  `CREATE TABLE IF NOT EXISTS enrollments (${id}, ${ws}, lead_id BIGINT UNSIGNED NOT NULL, course_id BIGINT UNSIGNED NOT NULL, batch_id BIGINT UNSIGNED NULL, offer_id BIGINT UNSIGNED NULL,
    campaign_id BIGINT UNSIGNED NULL, amount INT NOT NULL DEFAULT 0, source VARCHAR(12) NOT NULL DEFAULT 'manual', payment_ref VARCHAR(80), ${ts},
    UNIQUE KEY (workspace_id, lead_id, course_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS templates (${id}, ${ws}, name VARCHAR(120) NOT NULL, subject VARCHAR(190) NOT NULL, html MEDIUMTEXT NOT NULL, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS campaigns (${id}, ${ws}, name VARCHAR(160) NOT NULL, subject VARCHAR(190) NOT NULL DEFAULT '', html MEDIUMTEXT, segment_id BIGINT UNSIGNED NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'draft', scheduled_at DATETIME NULL, sent_at DATETIME NULL, created_by BIGINT UNSIGNED NULL, ${ts}, KEY (workspace_id)) ${T}`,
  `CREATE TABLE IF NOT EXISTS workflows (${id}, ${ws}, name VARCHAR(160) NOT NULL, category VARCHAR(16) NOT NULL DEFAULT 'admissions', trigger_type VARCHAR(30) NOT NULL,
    trigger_config LONGTEXT, steps LONGTEXT, draft_steps LONGTEXT NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'draft', ${ts}, KEY (workspace_id, status)) ${T}`,
  `CREATE TABLE IF NOT EXISTS workflow_runs (${id}, ${ws}, workflow_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, course_id BIGINT UNSIGNED NULL, status VARCHAR(12) NOT NULL DEFAULT 'running',
    step_index INT NOT NULL DEFAULT 0, context LONGTEXT, note VARCHAR(255), is_test TINYINT NOT NULL DEFAULT 0, dedupe VARCHAR(120) NULL UNIQUE, finished_at DATETIME NULL, ${ts},
    KEY (workspace_id, workflow_id), KEY (lead_id, status)) ${T}`,
  `CREATE TABLE IF NOT EXISTS messages (${id}, workspace_id BIGINT UNSIGNED NULL, lead_id BIGINT UNSIGNED NULL, campaign_id BIGINT UNSIGNED NULL, run_id BIGINT UNSIGNED NULL,
    to_email VARCHAR(190) NOT NULL, subject VARCHAR(255) NOT NULL, html MEDIUMTEXT, status VARCHAR(12) NOT NULL DEFAULT 'queued', error VARCHAR(500), provider_id VARCHAR(190),
    track CHAR(32) NOT NULL, dedupe VARCHAR(120) NULL UNIQUE, opened_at DATETIME NULL, clicked_at DATETIME NULL, sent_at DATETIME NULL, ${ts},
    UNIQUE KEY (track), KEY (workspace_id, campaign_id), KEY (workspace_id, created_at)) ${T}`,
  `CREATE TABLE IF NOT EXISTS jobs (${id}, workspace_id BIGINT UNSIGNED NULL, type VARCHAR(40) NOT NULL, payload LONGTEXT, run_at DATETIME NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'pending',
    attempts INT NOT NULL DEFAULT 0, max_attempts INT NOT NULL DEFAULT 4, lock_id CHAR(16) NULL, locked_at DATETIME NULL, last_error VARCHAR(500), dedupe VARCHAR(120) NULL UNIQUE, ${ts},
    KEY (status, run_at), KEY (workspace_id, status)) ${T}`,
];

// Version 2: Appx integration. MariaDB's IF NOT EXISTS keeps these safe to re-run.
export const MIGRATIONS: Record<number, string[]> = {
  // Every link that receives calls from outside is found through its own indexed column, filled by the database from the
  // JSON settings (nothing in the app writes them). Before, each call scanned (and, in a transaction, locked) every business's row,
  // so one busy or attacked endpoint slowed every other business. Binary collation: links are compared exactly, capitals included.
  27: [
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS appx_token VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin AS (CASE WHEN JSON_VALID(integration) AND JSON_VALUE(integration, '$.token') REGEXP '^[A-Za-z0-9_-]{16,100}$' THEN JSON_VALUE(integration, '$.token') END) STORED",
    "ALTER TABLE workspaces ADD UNIQUE INDEX IF NOT EXISTS appx_token (appx_token)",
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS hook_token VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin AS (CASE WHEN JSON_VALID(integration) AND JSON_VALUE(integration, '$.hook.token') REGEXP '^[A-Za-z0-9_-]{16,100}$' THEN JSON_VALUE(integration, '$.hook.token') END) STORED",
    "ALTER TABLE workspaces ADD UNIQUE INDEX IF NOT EXISTS hook_token (hook_token)",
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS rzp_token VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin AS (CASE WHEN JSON_VALID(integration) AND JSON_VALUE(integration, '$.razorpay.token') REGEXP '^[A-Za-z0-9_-]{16,100}$' THEN JSON_VALUE(integration, '$.razorpay.token') END) STORED",
    "ALTER TABLE workspaces ADD UNIQUE INDEX IF NOT EXISTS rzp_token (rzp_token)",
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS agent_token VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin AS (CASE WHEN JSON_VALID(integration) AND JSON_VALUE(integration, '$.agent.token') REGEXP '^[A-Za-z0-9_-]{16,100}$' THEN JSON_VALUE(integration, '$.agent.token') END) STORED",
    "ALTER TABLE workspaces ADD UNIQUE INDEX IF NOT EXISTS agent_token (agent_token)",
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS gads_token VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin AS (CASE WHEN JSON_VALID(ads) AND JSON_VALUE(ads, '$.google.token') REGEXP '^[A-Za-z0-9_-]{16,100}$' THEN JSON_VALUE(ads, '$.google.token') END) STORED",
    "ALTER TABLE workspaces ADD UNIQUE INDEX IF NOT EXISTS gads_token (gads_token)",
  ],
  // 28: live updates. One tiny row per business whose number goes up when its data changes, so open pages know when to refresh.
  28: [
    "CREATE TABLE IF NOT EXISTS live_ver (workspace_id INT UNSIGNED NOT NULL PRIMARY KEY, v BIGINT UNSIGNED NOT NULL DEFAULT 0, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB",
  ],
  // 33: images can live in cloud storage (R2) instead of the database. in_r2 = 1 means the file is there and `data` is empty; `bytes` keeps its size so the storage meter still counts it.
  33: [
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS in_r2 TINYINT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS bytes INT UNSIGNED NOT NULL DEFAULT 0",
  ],
  // 32: stricter lead score (lib/intent.ts). Everyone is worked out again, and a business that saved the old standard points gets the new ones.
  32: [
    `UPDATE workspaces SET scoring = NULL WHERE scoring = '{"video":10,"demo":25,"test":15,"cancelled":75,"contact":20,"halfLife":7,"accessVideos":8}'`,
    "INSERT IGNORE INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT id, 'scores.rebuild', '{}', UTC_TIMESTAMP(), CONCAT('scores:v32:', id) FROM workspaces",
  ],
  // 31: Hot leads page. Each student's top course and last activity beside the score, and sales calls. The job fills the two new columns.
  31: [
    "ALTER TABLE lead_scores ADD COLUMN IF NOT EXISTS top_course VARCHAR(160) NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS seen_at DATETIME NULL",
    `CREATE TABLE IF NOT EXISTS call_logs (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, workspace_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, course VARCHAR(160) NOT NULL DEFAULT '', outcome VARCHAR(16) NOT NULL,
      note VARCHAR(400) NOT NULL DEFAULT '', user_id BIGINT UNSIGNED NULL, idem CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ws_lead (workspace_id, lead_id), KEY ws_at (workspace_id, created_at)) ${T}`,
    `CREATE TABLE IF NOT EXISTS call_state (workspace_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, outcome VARCHAR(16) NOT NULL, last_at DATETIME NOT NULL, hide_until DATETIME NOT NULL,
      misses SMALLINT UNSIGNED NOT NULL DEFAULT 0, PRIMARY KEY (workspace_id, lead_id)) ${T}`,
    "INSERT IGNORE INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT id, 'scores.rebuild', '{}', UTC_TIMESTAMP(), CONCAT('scores:v31:', id) FROM workspaces",
  ],
  // 30: how close each student is to buying (lib/scores.ts): the signals app events gave, and the points worked out from them.
  // The last line queues one background job per business that fills both from the events already received.
  30: [
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS scoring LONGTEXT NULL",
    `CREATE TABLE IF NOT EXISTS intent_signals (workspace_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, day DATE NOT NULL, kind VARCHAR(12) NOT NULL, course VARCHAR(160) NOT NULL DEFAULT '',
      at DATETIME NOT NULL, PRIMARY KEY (workspace_id, lead_id, day, kind, course), KEY ws_at (workspace_id, at)) ${T}`,
    `CREATE TABLE IF NOT EXISTS lead_scores (workspace_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, points DOUBLE NOT NULL, at DATETIME NOT NULL, half_life SMALLINT UNSIGNED NOT NULL,
      PRIMARY KEY (workspace_id, lead_id)) ${T}`,
    "INSERT IGNORE INTO jobs (workspace_id, type, payload, run_at, dedupe) SELECT id, 'scores.rebuild', '{\"backfill\":true}', UTC_TIMESTAMP(), CONCAT('scores:backfill:', id) FROM workspaces",
  ],
  // 29: videos watched in the app. One row per student and video with a count, not one per view: this is by far the busiest app event.
  29: [
    `CREATE TABLE IF NOT EXISTS video_views (workspace_id BIGINT UNSIGNED NOT NULL, lead_id BIGINT UNSIGNED NOT NULL, video_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      course_id BIGINT UNSIGNED NULL, course VARCHAR(160) NOT NULL DEFAULT '', title VARCHAR(190) NOT NULL, demo TINYINT NOT NULL DEFAULT 0, views INT UNSIGNED NOT NULL DEFAULT 1,
      first_at DATETIME NOT NULL, last_at DATETIME NOT NULL, PRIMARY KEY (workspace_id, lead_id, video_key), KEY ws_last (workspace_id, last_at)) ${T}`,
  ],
  // Student search at any size (lib/search.ts): phone_key holds a number's last 10 digits, and a full-text index finds words in names and emails.
  // Generated columns fill themselves for every old and new row; nothing in the app writes them.
  26: [
    "ALTER TABLE leads ADD COLUMN IF NOT EXISTS phone_key VARCHAR(10) AS (RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', ''), 10)) STORED",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE leads ADD INDEX IF NOT EXISTS ws_phone_key (workspace_id, phone_key)",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE leads ADD INDEX IF NOT EXISTS ws_name (workspace_id, name)",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE leads ADD FULLTEXT INDEX IF NOT EXISTS ft_name_email (name, email)",
    // The job runner finds which businesses have due work, and each one's oldest due jobs, straight from this index (lib/jobs.ts).
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE jobs ADD INDEX IF NOT EXISTS status_ws_run (status, workspace_id, run_at), ALGORITHM=INPLACE, LOCK=NONE",
  ],
  // The integration pages count events by status; without this they read every stored webhook payload.
  25: ["SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE inbound_events ADD INDEX IF NOT EXISTS ws_src_status (workspace_id, source, status, created_at, event), ALGORITHM=INPLACE, LOCK=NONE",
    // The email tiles and reports count every email of a period; this index holds all they read, so the stored email bodies stay untouched.
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD INDEX IF NOT EXISTS ws_stats (workspace_id, created_at, status, sent_at, opened_at, clicked_at, campaign_id, run_id, lead_id), ALGORITHM=INPLACE, LOCK=NONE"],
  24: [
    `CREATE TABLE IF NOT EXISTS email_send_days (workspace_id BIGINT UNSIGNED NOT NULL, day DATE NOT NULL, used BIGINT UNSIGNED NOT NULL DEFAULT 0, PRIMARY KEY (workspace_id,day)) ${T}`,
    `CREATE TABLE IF NOT EXISTS email_engine_state (workspace_id BIGINT UNSIGNED PRIMARY KEY, wake_at DATETIME NULL, check_at DATETIME NOT NULL, reason VARCHAR(20) NULL, KEY (check_at)) ${T}`,
  ],
  23: ["ALTER TABLE messages ADD COLUMN IF NOT EXISTS reviewed_at DATETIME NULL", "ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS schedule_version INT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS audience_queued_at DATETIME NULL", "ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS next_run_at DATETIME NULL"],
  2: [
    "ALTER TABLE courses ADD COLUMN IF NOT EXISTS purchase_url VARCHAR(500) NULL, ADD COLUMN IF NOT EXISTS appx_course_id VARCHAR(80) NULL, ADD INDEX IF NOT EXISTS appx_course (workspace_id, appx_course_id)",
    "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS status VARCHAR(12) NOT NULL DEFAULT 'active', ADD COLUMN IF NOT EXISTS refunded_at DATETIME NULL, ADD UNIQUE INDEX IF NOT EXISTS payment_ref_u (workspace_id, payment_ref)",
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS integration LONGTEXT NULL",
    `CREATE TABLE IF NOT EXISTS inbound_events (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, workspace_id BIGINT UNSIGNED NOT NULL, source VARCHAR(20) NOT NULL,
      event VARCHAR(40) NOT NULL, status VARCHAR(12) NOT NULL, note VARCHAR(500), lead_id BIGINT UNSIGNED NULL, body_hash CHAR(64) NOT NULL, payload LONGTEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY (workspace_id, created_at), KEY (workspace_id, body_hash)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // demo data only: give the fictional institutes' courses a sample purchase link
    "UPDATE courses c JOIN workspaces w ON w.id=c.workspace_id SET c.purchase_url=CONCAT('https://example.test/app/course/', c.id) WHERE c.purchase_url IS NULL AND w.slug IN ('brightpath','summit')",
  ],
  // Automatic email switches per workspace. NULL means everything is off until your business turns it on.
  3: ["ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS automail LONGTEXT NULL"],
  // Ad spend for ROI analytics, and your business's revenue goals.
  4: [
    `CREATE TABLE IF NOT EXISTS ad_spend (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, workspace_id BIGINT UNSIGNED NOT NULL, spent_on DATE NOT NULL,
      channel VARCHAR(40) NOT NULL, course VARCHAR(160) NOT NULL DEFAULT '', amount INT NOT NULL, leads INT NULL, note VARCHAR(255), created_by BIGINT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY (workspace_id, spent_on)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS goals LONGTEXT NULL",
  ],
  // Email delivery priority and the daily report; an index for per-student email history.
  5: [
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS mailprefs LONGTEXT NULL",
    "ALTER TABLE messages ADD INDEX IF NOT EXISTS ws_lead (workspace_id, lead_id)",
    `CREATE TABLE IF NOT EXISTS assets (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, workspace_id BIGINT UNSIGNED NULL, hash CHAR(64) NOT NULL UNIQUE, mime VARCHAR(40) NOT NULL,
      data MEDIUMBLOB NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ],
  // Repair: on 18 Nov 2026 the mail provider blocked our account and those refusals were wrongly stored as student bounces.
  // Un-bounce students whose only "bounce" was that account block; their emails become plain failures.
  6: [
    `UPDATE leads l SET bounced_at = NULL WHERE l.bounced_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.status = 'bounced' AND m.error LIKE '%sending is disabled%')
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.status = 'bounced' AND m.error NOT LIKE '%sending is disabled%')`,
    `DELETE s FROM suppressions s WHERE s.reason = 'bounce'
       AND EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id = s.workspace_id AND m.to_email = s.email AND m.status = 'bounced' AND m.error LIKE '%sending is disabled%')
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.workspace_id = s.workspace_id AND m.to_email = s.email AND m.status = 'bounced' AND m.error NOT LIKE '%sending is disabled%')`,
    "UPDATE messages SET status = 'failed' WHERE status = 'bounced' AND error LIKE '%sending is disabled%'",
  ],
  // Ad platform sync: where each spend row came from, campaign-level numbers, and a key so re-syncs update instead of duplicating.
  7: [
    "ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS ads LONGTEXT NULL",
    `ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS source VARCHAR(12) NOT NULL DEFAULT 'manual', ADD COLUMN IF NOT EXISTS campaign VARCHAR(190) NOT NULL DEFAULT '',
       ADD COLUMN IF NOT EXISTS impressions INT NULL, ADD COLUMN IF NOT EXISTS clicks INT NULL, ADD COLUMN IF NOT EXISTS ext_key VARCHAR(190) NULL, ADD UNIQUE INDEX IF NOT EXISTS ext_key_u (workspace_id, ext_key)`,
  ],
  // Purchases the ad platform says it caused, to compare with the purchases the app really recorded.
  8: ["ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS platform_sales INT NULL, ADD COLUMN IF NOT EXISTS platform_value INT NULL"],
  // An business's own domain for its panel, and when its DNS was confirmed.
  // One-time "lifetime" price per plan, and a Lifetime plan: everything unlimited, Rs 25,000 + GST once.
  11: [
    "ALTER TABLE plans ADD COLUMN IF NOT EXISTS price_lifetime INT NOT NULL DEFAULT 0",
    `INSERT IGNORE INTO plans (code, name, description, currency, price_monthly, price_annual, price_lifetime, trial_days, limits, features, is_public, active, sort)
     VALUES ('lifetime', 'Lifetime', 'Pay once, use forever. Everything unlimited.', 'INR', 0, 0, 25000, 0,
       '{"unlimited":true,"contacts":0,"seats":0,"sends":0,"pages":0,"workflows":0}',
       '["Unlimited contacts, team seats and emails","Unlimited landing pages and automations","Every feature, now and future","One-time payment, no renewals"]', 1, 1, 9)`,
  ],
  // Indexes for the dashboard, analytics and purchase reports (they filtered by date without one).
  10: [
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE inbound_events ADD INDEX IF NOT EXISTS ws_src_event_at (workspace_id, source, event, created_at), ALGORITHM=INPLACE, LOCK=NONE",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD INDEX IF NOT EXISTS ws_sent (workspace_id, sent_at), ADD INDEX IF NOT EXISTS ws_clicked (workspace_id, clicked_at), ALGORITHM=INPLACE, LOCK=NONE",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE enrollments ADD INDEX IF NOT EXISTS ws_created (workspace_id, created_at), ADD INDEX IF NOT EXISTS course_ix (course_id), ADD INDEX IF NOT EXISTS batch_ix (batch_id), ALGORITHM=INPLACE, LOCK=NONE",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE leads ADD INDEX IF NOT EXISTS course_ix (course_id), ALGORITHM=INPLACE, LOCK=NONE",
  ],
  9: ["ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS custom_domain VARCHAR(190) NULL, ADD COLUMN IF NOT EXISTS domain_verified_at DATETIME NULL, ADD UNIQUE INDEX IF NOT EXISTS custom_domain_u (custom_domain)"],
  12: ["ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20) NULL"],
  // The one-time plan is 3 years, not lifetime: renamed to Unlimited Use, and its price is final (no GST on top). Storage stays 3 GB.
  13: [
    `UPDATE plans SET name='Unlimited Use', description='Pay once, valid for 3 years. Unlimited contacts, emails, pages and automations, with 3 GB storage.' WHERE code='lifetime' AND name='Lifetime'`,
  ],
  14: [
    "ALTER TABLE courses ADD COLUMN IF NOT EXISTS kind VARCHAR(10) NULL",
  ],
  // Owner/staff and client logins become separate accounts. An owner who was also a live member of a client workspace gets a
  // separate client account (same email and name, NO password: the owner password must not open /login without MFA; they
  // set one with client Forgot password or the owner sets it), and the memberships move to it. Safe to run again.
  // Indexes for the report and chart queries (students by enrollment, emails by campaign, automation and status).
  // The platform mailbox is for the platform owner's own business only: every client sends through its own mailbox.
  // Each automation email remembers its step's id (steps keep their id when moved in the editor). Instant on MariaDB 10.3+: no table copy.
  22: ["SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD COLUMN IF NOT EXISTS step_id VARCHAR(16) NULL, ALGORITHM=INSTANT"],
  // Students refunded before the label was kept in step: "enrolled" with no active enrollment becomes "qualified".
  21: ["UPDATE leads l SET l.status='qualified' WHERE l.status='enrolled' AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.status='active')"],
  20: ["UPDATE workspaces SET sender = REPLACE(sender, '\"platform_ok\":true', '\"platform_ok\":false') WHERE slug <> 'army-study' AND sender LIKE '%\"platform_ok\":true%'"],
  // Bounce notices find the email they return by its provider id.
  19: ["SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD INDEX IF NOT EXISTS provider (provider_id), ALGORITHM=INPLACE, LOCK=NONE"],
  // Emails remember when they last changed, so one left "sending" by a crashed worker can be found and put back in the queue.
  18: ["SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD COLUMN IF NOT EXISTS updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"],
  17: [
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE enrollments ADD INDEX IF NOT EXISTS ws_lead_status (workspace_id, lead_id, status), ALGORITHM=INPLACE, LOCK=NONE",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE messages ADD INDEX IF NOT EXISTS camp_status (campaign_id, status), ADD INDEX IF NOT EXISTS ws_run (workspace_id, run_id), ADD INDEX IF NOT EXISTS ws_status_created (workspace_id, status, created_at), ALGORITHM=INPLACE, LOCK=NONE",
    "SET STATEMENT lock_wait_timeout=5 FOR ALTER TABLE leads ADD INDEX IF NOT EXISTS ws_source (workspace_id, source), ALGORITHM=INPLACE, LOCK=NONE",
  ],
  // The platform mailbox is switched on per workspace by the platform owner (sender.platform_ok). The first workspace on this install keeps the access it already had,
  // and every workspace that existed before the guided setup is treated as already set up.
  16: [
    "UPDATE workspaces SET sender = IF(sender IS NULL OR sender IN ('', '{}'), '{\"platform_ok\":true}', CONCAT('{\"platform_ok\":true,', SUBSTRING(sender, 2))) WHERE slug = 'army-study' AND (sender IS NULL OR sender NOT LIKE '%platform_ok%')",
    "UPDATE workspaces SET onboarding_step = 6 WHERE onboarding_step < 6",
  ],
  15: [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_notice VARCHAR(255) NULL",
    "ALTER TABLE users DROP INDEX IF EXISTS email",
    "ALTER TABLE users ADD UNIQUE INDEX IF NOT EXISTS email_kind (email, is_platform)",
    `INSERT INTO users (email, name, phone, password_hash, email_verified_at, is_platform, disabled)
     SELECT p.email, p.name, p.phone, NULL, p.email_verified_at, 0, p.disabled FROM users p
     WHERE p.is_platform = 1 AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = p.id AND m.status IN ('active','invited'))
       AND NOT EXISTS (SELECT 1 FROM users c WHERE c.email = p.email AND c.is_platform = 0)`,
    `UPDATE memberships m JOIN users p ON p.id = m.user_id AND p.is_platform = 1 JOIN users c ON c.email = p.email AND c.is_platform = 0
     LEFT JOIN memberships x ON x.workspace_id = m.workspace_id AND x.user_id = c.id
     SET m.user_id = c.id WHERE x.id IS NULL AND m.status IN ('active','invited')`,
    "DELETE m FROM memberships m JOIN users p ON p.id = m.user_id WHERE p.is_platform = 1",
    // Reset links/codes issued before this point used the shared flow; for owner/staff emails they are now ambiguous, so they die.
    // (Staff invited before deploy use Forgot password on /cmsone.)
    `UPDATE tokens t JOIN users p ON p.email = t.email AND p.is_platform = 1 SET t.used_at = UTC_TIMESTAMP()
     WHERE t.kind IN ('reset','reset_code') AND t.used_at IS NULL`,
    // Rows they created in those workspaces are credited to the new client account.
    ...["campaigns", "ad_spend"].map((t) => `UPDATE ${t} r JOIN users p ON p.id = r.created_by AND p.is_platform = 1 JOIN users c ON c.email = p.email AND c.is_platform = 0
     JOIN memberships m ON m.workspace_id = r.workspace_id AND m.user_id = c.id SET r.created_by = c.id`),
    `UPDATE imports r JOIN users p ON p.id = r.user_id AND p.is_platform = 1 JOIN users c ON c.email = p.email AND c.is_platform = 0
     JOIN memberships m ON m.workspace_id = r.workspace_id AND m.user_id = c.id SET r.user_id = c.id`,
  ],
};
