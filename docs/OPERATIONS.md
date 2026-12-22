# Operations

## Tenancy and access

- Every tenant row carries `workspace_id`. Every workspace page, action, export and download goes through `wsCtx`, which re-reads the membership on each request, so removing a member or ending a support session takes effect on their next click.
- Institute roles: Owner, Admin, Admissions, Marketing, Billing, Viewer, plus custom permission groups (`lib/perm.ts`).
- Platform staff have separate permissions: clients, billing, plans, support view, support edit, exports, audit, staff, site. Staff must pass TOTP two-step verification in every session before any Super Admin page loads.
- Support view: staff open a time-limited session for one workspace with a reason. A banner is shown, and every page view and action is written to `audit_logs` with the reason.

## Billing states

| Status | Access |
|---|---|
| `pending` | Read-only until a plan is chosen |
| `trialing` | Full until `trial_ends_at`, then read-only |
| `active` | Full; with scheduled cancellation, full until `current_period_end` |
| `past_due` | Full until `grace_ends_at` (grace period set in Super Admin, default 5 days) |
| `cancelled` / `expired` | Read-only, sending paused, billing recovery available |
| `suspended` | Blocked, set only by staff |

A time-limited access override from Super Admin grants full access over read-only states (not over suspension). Downgrades never delete data; over-limit items stay and only new ones are blocked.

## Data retention

- Leads, activity, campaigns and enrollments are kept until the institute deletes them or the workspace is deleted on request.
- Opt-outs and hard bounces are kept permanently in `suppressions`, even when a lead is deleted, so re-imports cannot resubscribe anyone.
- Videos watched in the app (`video_views`, one row per student and video) are deleted 180 days after the student last watched them.
- Sessions expire (30 days for institute users, 12 hours for staff) and are purged by the job runner.
- `audit_logs`, `webhook_events`, `subscription_events` and `invoices` are kept for at least 8 years for accounting and dispute purposes.
- Recommended: purge `messages.html` bodies older than 180 days, keeping the delivery rows.

## Export and deletion

- Institute users with **Export leads** can download CSV exports. Every export is audited with the filter used.
- Platform staff with **Exports** can export during a support view; the export is audited with the support reason.
- Deleting a lead removes the lead and its activity history and keeps its suppression entry.
- Deleting a whole workspace on request: run inside a transaction `DELETE FROM <table> WHERE workspace_id = ?` for every tenant table, then the `workspaces` row. Keep `audit_logs`, `invoices` and `subscription_events` for the retention period above.

## Backups and restore

- Hostinger takes automatic daily backups of databases and files (hPanel → Backups). Keep them enabled.
- Additionally take a weekly logical dump, stored off-server:
  ```bash
  mysqldump --single-transaction --routines u599119231_emsaas > emsaas-$(date +%F).sql
  ```
- Restore: create an empty database, `mysql <db> < dump.sql`, point `DATABASE_URL` at it and restart. The app checks `schema_version` and applies any missing tables on boot.
- Test a restore once a quarter into a scratch database.

## Monitoring

- **Super Admin → System** shows job-runner health (last scan time), queued and failed jobs, email results in the last 24 hours, and which integrations are connected.
- **Super Admin → Revenue & invoices** lists recent payment webhooks and how each was handled.
- Failed jobs (after 4 attempts with backoff of 2, 4 and 8 minutes) appear in **Automations → Failed jobs** for each institute and can be retried or dismissed.
- Add an external uptime check on `/` and alert if Super Admin → System shows the job runner as stalled.

## Security notes

- Passwords are hashed with scrypt; session tokens are stored as SHA-256 hashes; tokens for verification, reset and invitations are single-use and expire.
- Sign-in, signup, recovery, demo form, public lead forms and MFA are rate-limited.
- Rich content (landing pages, templates, campaigns, workflow emails) is sanitised on save; merge values are HTML-escaped.
- Payment webhooks are verified with HMAC-SHA256 before parsing; click-tracking links are signed so they cannot be used as open redirects.
- CSV exports neutralise spreadsheet formulas.

## Keeping the database small

- **Emails:** once the mail provider accepts an email, its text is removed (`messages.html`). The row (address, subject, status, opens, clicks, time) stays as the delivery record. Every email is rebuilt from its campaign or automation step before it is sent, so nothing needs the old copy. Failed emails keep their text until they are retried or cleaned.
- **Test results and demo events** (most of all app calls) are stored with only the fields the panel reads back (`slimBody` in `lib/appx-map.ts`), so analytics, the Live monitor and exports look the same. `tests/slim-body.test.ts` fails if `normalize()` starts reading a field that is not kept. Purchases, refunds, cancelled payments, signups and course events keep their whole body.
- **Nightly sweep** (`sweepStorage`, `lib/retention.ts`): finished jobs older than 7 days, the text of already-sent emails, and the older test/demo bodies, a slice a night (the place is remembered per business). Students, enrollments and `lead_activities` are never touched, so the live-chat student card is unaffected.
- **Switching an event off** (Integrations › Appx, a switch on each event): calls are acknowledged and dropped (nothing stored, no student created or updated) and the event's rows disappear from Health, the webhook list and the Live monitor. A "Switched off" list at the bottom switches them on again. Stored as `off` in the workspace's integration settings.
- Deleting rows does not shrink the database file until `OPTIMIZE TABLE` runs on the big tables (`inbound_events`, `messages`, `jobs`); the host's size meter counts the file.
