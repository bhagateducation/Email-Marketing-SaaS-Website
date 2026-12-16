# Panel Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the institute workspace the armystudy-style look, near-instant navigation, and the reference panel's
Virtual-Employee features (intent score, Hot Leads CRM, Live Monitor, Health, Audience, WhatsApp channel, sales attribution,
History Import), keeping every existing feature.

**Architecture:** Next.js 16 App Router stays. Part A replaces the design tokens and the shell and removes the causes of slow
navigation. Part B adds data (intent scores, call logs, video event) and pages built on Appx events. Part C adds a provider-agnostic
WhatsApp channel and attribution. Pure logic lives in `lib/*` files with no DB imports so it is unit-tested with `node --test`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, mysql2, lucide-react, node:test (TypeScript type stripping).

**Spec:** `docs/superpowers/specs/2026-12-16-panel-redesign-design.md`

## Global Constraints

- Font Plus Jakarta Sans 400–800 via `next/font/google`.
- Tokens light / dark: primary `#2563eb` / `#4f83f7`; page `#f4f6fb` / `#0b0f19`; card `#ffffff` / `#141a28`; card radius 14px;
  control radius 10px; button height 40px; input height 42px; badge 12px/700 pill; page title 22px/800.
- Shell: sidebar 248px, top bar 64px, content max-width 1400px. Sidebar groups in this order: Home, Students, Messaging, Insights, Setup.
- No full-screen loading overlay; navigation shows only a 2px top progress bar.
- Every existing route keeps working; a moved page redirects from its old URL.
- Permission checks unchanged: every new page uses `wsPage(slug, perm)` and every new action `wsAction(slug, perm, name)`.
- New schema changes go in `MIGRATIONS[29]`, `[30]`, … in `lib/schema.ts` and bump `SCHEMA_VERSION` in `lib/boot.ts`.
- Provider API keys are stored sealed with the existing secret-box helpers (as the SMTP password is).
- WhatsApp: no real send unless a provider is configured AND Test Mode is off; otherwise the message row is stored with status `simulated`.
- Gates on every task: `npx tsc --noEmit` 0 errors, `node --test tests/*.test.ts` all pass, `npx next build --webpack` passes.
- UI copy in English (remove the mixed Hindi confirm strings found in campaigns, courses, email-automation, automations/[id], pastel-designer).

## Review Focus

1. Workspace with zero Appx events (new institute): every new page must show an empty state, not crash or divide by zero — test in Task B1/B6 (`scoreFor([])` returns 0; `healthStatus` with no events returns `"waiting"`, not `"down"`).
2. Student without email but with phone (Appx often sends phone only for video events): video event must not be rejected — test in Task B2.
3. Duplicate call outcome / double-click on outcome button: one row only — idempotency key test in Task B4.
4. Role without `reports.view` or `leads.view`: new nav items hidden and pages redirect to `/restricted` — test in Task A3 (`navFor(perms)`).
5. WhatsApp Test Mode on with a provider configured: nothing leaves — test in Task C2 (`shouldSendReal`).

---

## Part A — Design system, shell, speed

### Task A1: Design tokens and base components

**Files:**
- Modify: `app/layout.tsx` (font → Plus Jakarta Sans as `--font-app`; keep `--font-head` pointing to the same font)
- Modify: `app/globals.css` (`@theme` tokens; `.card`, `.btn*`, `.input`, `.chip`, `.tbl`, `.seg-tabs`, badge tones; new
  `html[data-theme=dark]` variable block that sets the same variables; keep the old palette remap below it as a fallback)
- Modify: `components/ui.tsx` (`Badge` tones `blue|green|amber|red|violet|gray` → soft bg + dark text; `PageHeader` title 22px/800,
  no auto icon; `Card` no auto icon, flat with 1px border; `Stat` without `CountUp`)
- Test: `tests/tokens.test.ts`

**Interfaces:**
- Produces: CSS variables `--bg --card --line --text --muted --primary --primary-soft --ok --ok-soft --warn --warn-soft --bad --bad-soft --violet --violet-soft --radius-card --radius-ctl`; `Badge({tone})` with the six tones.

- [ ] Step 1: Write `tests/tokens.test.ts`: read `app/globals.css` as text and assert it contains `--primary: #2563eb`, `--bg: #f4f6fb`,
  `--card: #ffffff`, `--radius-card: 14px`, `--radius-ctl: 10px`, and inside the dark block `--primary: #4f83f7`, `--bg: #0b0f19`, `--card: #141a28`.
- [ ] Step 2: Run `node --test tests/tokens.test.ts` → FAIL.
- [ ] Step 3: Implement the token blocks and restyle the component classes to use them.
- [ ] Step 4: Run the test → PASS; run the global gates.
- [ ] Step 5: Screenshot dashboard light + dark with Playwright (demo DB if available, else the public `/login`) and commit
  `git commit -m "Design tokens: armystudy-style look"`.

### Task A2: Navigation model

**Files:**
- Create: `lib/nav.ts` (pure: no DB/Next imports)
- Test: `tests/nav.test.ts`

**Interfaces:**
- Produces: `type NavEntry = { href: string; label: string; icon: string; perm: Perm | null; group: "Home"|"Students"|"Messaging"|"Insights"|"Setup"; match?: string[] }`;
  `NAV_ENTRIES: NavEntry[]`; `navFor(can: (p: Perm) => boolean): { group: string; items: NavEntry[] }[]`;
  `activeHref(path: string, entries: NavEntry[]): string | null` (longest prefix of `href` or any `match`).

Entries (href relative to `/<slug>`): Home: `""` Overview, `/getting-started`, `/monitor` (perm `leads.view`).
Students: `/customers` Students, `/hot-leads` (`leads.view`), `/audience` (`leads.view`), `/leads` Leads & follow-up, `/enrollments`, `/leads/import` Import.
Messaging: `/emails` Email (match `/campaigns`, `/automations`, `/email-automation`, `/appx-marketing`, `/reports`), `/whatsapp` WhatsApp (`campaigns.manage`), `/offers`, `/pages`.
Insights: `/appx-analytics` Analytics, `/smart-analytics`, `/sales` (`reports.view`), `/growth`, `/meta-ads`, `/google-ads`, `/ads`.
Setup: `/courses`, `/integrations`, `/settings`, `/team`, `/billing`, `/storage`, `/health` (`settings.manage`). Perms for existing items copied from the current `NAV` in `app/w/[slug]/layout.tsx`.

- [ ] Step 1: Tests: `navFor(() => true)` returns 5 groups in the order above; `navFor(p => p === "leads.view")` contains no `/sales`, `/health`, `/whatsapp` and contains `/hot-leads`; empty groups are dropped; `activeHref("/campaigns/12", NAV_ENTRIES) === "/emails"`; `activeHref("/leads/import", …) === "/leads/import"`.
- [ ] Step 2: Run → FAIL. Step 3: implement. Step 4: Run → PASS. Step 5: commit.

### Task A3: New shell

**Files:**
- Create: `components/shell/sidebar.tsx`, `components/shell/topbar.tsx`, `components/shell/progress.tsx`, `components/shell/mobile.tsx` (client components, each one export)
- Modify: `components/client.tsx` (`Shell` delegates to the new parts; remove `key={path}` on `<main>`, the overlay in `NavProgress`, `prefetch={false}` on nav links; drop the drag-to-arrange menu and its cookies, keep pin)
- Modify: `app/w/[slug]/layout.tsx` (use `navFor(ctx.can)`; banners → one `<Notices>` list rendered in a sticky strip under the top bar, max 2 visible + "N more")
- Modify: `app/admin/layout.tsx` (same shell, its own nav)

**Interfaces:**
- Consumes: `navFor`, `activeHref` from A2.
- Produces: `<Sidebar groups brand footer />`, `<Topbar search switcher actions />`, `<TopProgress />`, `<MobileBar items more />`.

- [ ] Step 1: Implement. Sidebar 248px fixed, collapsible to 72px rail (pin cookie `nav_pin` kept). Top bar 64px with student search (visible on phones as an icon that opens a search sheet), workspace switcher using `router.push`, theme toggle, live chip.
- [ ] Step 2: Phone: bottom bar Overview, Students, Hot Leads, Email, More (opens drawer with full nav). Content padding uses `--mobile-bar-h`, not magic numbers.
- [ ] Step 3: Playwright check at 1440×900 and 390×844: no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`), sidebar width 248, top bar height 64. Save screenshots to the scratchpad.
- [ ] Step 4: Gates; commit `"New shell: sidebar groups, top bar, progress bar"`.

### Task A4: Fast navigation

**Files:**
- Modify: `lib/auth.ts` (`wsCtx`: one JOIN query for workspace + membership + group; short in-process cache keyed `session|slug`, TTL 15 s, invalidated by a `bumpAuth(wsId)` called from team/role actions)
- Modify: `app/layout.tsx` (drop the per-request `force-dynamic` only where safe; cache `platformBrand`/seo with `memo` 60 s)
- Modify pages with sequential awaits to `Promise.all`: `campaigns/[id]`, `leads/[id]`, `billing`, `reports`, `offers`, `automations/[id]`; dashboard checks onboarding before querying.
- Modify: `components/client.tsx` `LiveSync` (poll 15 s; refresh only when the tab is visible and at most once per 15 s)
- Create: `app/api/send-progress/[slug]/route.ts` (GET JSON); `components/send-progress.tsx` polls it instead of the server action
- Replace generic `loading.tsx` skeletons with `components/skeleton.tsx` variants `PageSkeleton({ kind: "table"|"cards"|"form" })` matching layouts
- Test: `tests/auth-cache.test.ts` for the cache helper `ttlCache<K,V>(ms)` in `lib/memo.ts`

**Interfaces:**
- Produces: `ttlCache<K, V>(ms: number): { get(k: K): V | undefined; set(k: K, v: V): void; drop(pred: (k: K) => boolean): void }`.

- [ ] Step 1: Test `ttlCache`: value returned before expiry, `undefined` after (use an injectable clock `now = () => Date.now()` param), `drop` removes matching keys.
- [ ] Step 2: FAIL → implement → PASS.
- [ ] Step 3: Apply the page and polling changes.
- [ ] Step 4: Measure with Playwright against `next start` + demo DB if `DATABASE_URL` is available: click 5 sidebar links, record time to first paint of new heading; report numbers. Gates; commit.

### Task A5: Page restyle sweep and layout fixes

**Files:** every `app/w/[slug]/**/page.tsx`, `components/{email-nav,student-tabs,integrations-nav,ads-report}.tsx`, `app/admin/**`.

- [ ] Step 1: Replace the 7 tab implementations with `Tabs` from `components/ui.tsx` (one active rule: exact `?tab=` match, else first).
- [ ] Step 2: Replace arbitrary font sizes with the scale `text-xs(12) text-sm(13) text-base(14) text-lg(16) text-xl(18) text-2xl(22)`; remove auto icons from card titles/table headers.
- [ ] Step 3: Fix sticky offsets to `top-[calc(var(--topbar-h)+12px)]` in `pages/[id]`, `pastel-designer`, `layout-code-editor`; make fixed widths responsive (list in repo report §3.13).
- [ ] Step 4: DataTable: server-side sort via `?sort=&dir=` on leads/customers; show "page X of Y".
- [ ] Step 5: Replace mixed Hindi confirm strings with English.
- [ ] Step 6: Playwright: visit every workspace route at 390 and 1440 width, assert no horizontal overflow and no console errors; screenshots. Gates; commit per area (students, email, insights, setup, admin).

---

## Part B — Appx-driven Virtual-Employee features

### Task B1: Intent score

**Files:**
- Create: `lib/intent.ts` (pure), `tests/intent.test.ts`
- Modify: `lib/schema.ts` MIGRATIONS[29]: `CREATE TABLE intent_signals (id PK, workspace_id, lead_id, course_id NULL, kind VARCHAR(20), weight INT, created_at, KEY(workspace_id, lead_id), KEY(workspace_id, course_id, created_at))`; `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS scoring LONGTEXT NULL`
- Modify: `lib/appx.ts` `apply()` inserts a signal for video, demo-lead, test-submitted, payment-cancelled, contact

**Interfaces:**
- Produces: `type Weights = { video: number; demo: number; test: number; cancelled: number; contact: number; halfLifeDays: number }`;
  `DEFAULT_WEIGHTS = { video: 2, demo: 5, test: 3, cancelled: 15, contact: 4, halfLifeDays: 7 }`;
  `scoreFor(signals: { weight: number; at: Date }[], now: Date, halfLifeDays: number): number` (sum of `weight * 0.5 ** (ageDays / halfLifeDays)`, rounded to 1 decimal);
  `heatWord(score: number): "Very hot" | "Warm" | "Low"` (≥ 20, ≥ 10, else);
  `scoresByCourse(rows: { courseId: number|null; weight: number; at: Date }[], now, hl): Map<number|null, number>`.

- [ ] Tests: `scoreFor([], now, 7) === 0`; one demo (5) now → 5; one demo 7 days old → 2.5; 14 days → 1.3 (1.25 rounded); `heatWord(20)==="Very hot"`, `heatWord(10)==="Warm"`, `heatWord(9.9)==="Low"`.
- [ ] FAIL → implement → PASS → migration + apply() hook → gates → commit.

### Task B2: Video-watched Appx event

**Files:** `lib/appx-map.ts` (add `"video-watched"` to `APPX_EVENTS` with keys `name, phone, email, itemName, videoTitle, isDemo, watchedAt`; aliases `videoTitle ← videoTitle, videoName, lectureName`; `isDemo ← isDemo, demo, isFree`), `lib/appx.ts`, `tests/appx-map.test.ts`.

- [ ] Tests: `normalize({ userPhone: "9876543210", videoName: "Demo class 1", courseName: "NDA" })` gives `phone`, `video: "Demo class 1"`, `course: "NDA"`; `isDemoVideo("Demo class 1", ["demo","free"]) === true`.
- [ ] apply(): video event accepts phone-only students (match lead by `phone_key`, create lead with placeholder email `phone@noemail.invalid` only if none — never sent to: add `noemail.invalid` to the suppression check in `lib/mail.ts`), records activity `appx.video` and an intent signal (`demo` weight if demo video, else `video`).
- [ ] Video report: `/monitor?event=video-watched` gets "All videos / Only demo videos" chips; the student profile (B5) shows per-student videos; a weekly "you watched N videos" WhatsApp utility template is a workflow preset added in C2.
- [ ] Gates; commit.

### Task B3: Live Monitor

**Files:** `app/w/[slug]/monitor/page.tsx`, `app/api/monitor/[slug]/route.ts` (GET `?event=&after=id` → latest 50 rows `{id, event, status, note, created_at, fields}` where `fields` = flattened payload keys with email/phone masked when the viewer lacks `leads.export`).

- [ ] Tabs per event with "+N today"; table auto-refreshes every 15 s via the GET route (client component, appends new rows). Pulsing LIVE dot.
- [ ] Empty state: "Data appears here once Appx webhooks start arriving" + link to `/integrations/appx`. Gates; commit.

### Task B4: Hot Leads and call CRM

**Files:** `app/w/[slug]/hot-leads/page.tsx`, `app/w/[slug]/hot-leads/actions.ts`, `lib/calls.ts` (pure rules), `tests/calls.test.ts`, MIGRATIONS[29] add `CREATE TABLE call_logs (id PK, workspace_id, lead_id, course_id NULL, outcome VARCHAR(16), note VARCHAR(500), user_id, idem CHAR(32) UNIQUE, created_at, KEY(workspace_id, lead_id))`.

**Interfaces:**
- Produces: `type Outcome = "interested" | "no_answer" | "not_interested" | "bought"`;
  `callState(logs: { outcome: Outcome; at: Date }[], now: Date): { hideUntil: Date | null; never: boolean; autoPauseUntil: Date | null }`
  rules: interested → no automatic message for 7 days (`autoPauseUntil`); no_answer → hidden 1 day, `never` after 3 no_answer; not_interested or bought → `never`.

- [ ] Tests for each rule, incl. 3× no_answer → never; interested 8 days ago → autoPauseUntil in the past.
- [ ] Page: KPIs Hot students (score ≥ 10) · Call now · Calls today; filters course, min score, paid/unpaid, active in days, sort score|recent; table Student (name, phone, `tel:` and `https://wa.me/<91…>` links) · Top course · Score ring + word · What they did (chips) · Last active · Call status; row detail with "Why hot" signals and outcome buttons (form carries `idem` = random per render; duplicate key ignored). CSV via `?csv=1` (needs `leads.export`).
- [ ] Workflow engine: skip sending to a lead whose `callState().autoPauseUntil > now` or `never` for that course (`lib/domain.ts` trigger guard). Gates; commit.

### Task B5: Student profile upgrade

**Files:** `app/w/[slug]/leads/[id]/page.tsx`.
- [ ] Add Course interest meters (per course score from `scoresByCourse`), Buying-intent ring with `heatWord`, Videos watched card, timeline kind filter chips (`?kind=signup|video|demo|purchase|email|whatsapp|call`). Gates; commit.

### Task B6: Event Health

**Files:** `lib/health.ts` (pure), `tests/health.test.ts`, `app/w/[slug]/health/page.tsx`.

**Interfaces:**
- `healthStatus(input: { event: string; lastAt: Date | null; count24h: number; avg7d: number; now: Date; tzHour: number; everReceived: boolean }): "ok" | "warn" | "down" | "waiting"`
  rules: never received → `waiting`; silent > 3 h (test-submitted/test-uploaded 6 h, payment-cancelled 24 h) during 8:00–22:00 local → `down`; `count24h < 0.4 * avg7d` → `warn`; else `ok`.
- [ ] Tests for each branch, including night hour (23:00) silent 5 h → not `down`.
- [ ] Page auto-refreshes 60 s: overall status card, per-event rows, job worker (last job run < 5 min), email fail rate (> 10 % down, > 3 % warn), WhatsApp fail rate (Part C). Gates; commit.

### Task B7: Audience builder

**Files:** `app/w/[slug]/audience/page.tsx`, `lib/audience.ts` (SQL builder, pure), `tests/audience.test.ts`.
- `audienceSql(f: { courseId?: number; did: string[]; didNot: string[]; days: number; paid: "all"|"paid"|"unpaid"; minTimes: number }): { sql: string; params: unknown[] }` using `lead_activities`/`intent_signals`.
- [ ] Tests: params order and that `didNot` produces a `NOT EXISTS` clause; no string interpolation of user input (all values in params).
- [ ] Page: filters, KPIs (Students, Unpaid, Paid), table, CSV, "Save as segment" (stores the filter in `segments.filter` with `kind:"audience"`; `lib/domain` segment resolver understands it). Gates; commit.

### Task B8: Overview, Getting started, Smart Analytics

**Files:** `app/w/[slug]/page.tsx` (Overview), `app/w/[slug]/getting-started/page.tsx`, `app/w/[slug]/smart-analytics/page.tsx`, `lib/insights.ts` (add `manyLookFewBuy(rows, minDemo)` pure), `tests/insights.test.ts` (extend).
- [ ] Overview: KPIs Total students · Total revenue · Unpaid · Conversion %; Today card (signups, purchases + revenue, videos, demo leads); Recent activity feed (latest 15 inbound events joined to leads); Top categories 30 days. Existing dashboard blocks (needs attention, call today, funnel, plan usage) stay below.
- [ ] Getting started: checklist computed from existing onboarding state + "Appx events connected X of Y" + WhatsApp provider; badges DONE / DO THIS NEXT / TO DO.
- [ ] Smart Analytics: top courses by revenue and by sales (Top 5/10), most demo leads, many look few buy (`manyLookFewBuy` sorted by lowest rate, min demo students 5), paid vs unpaid share. Test `manyLookFewBuy`. Gates; commit.

### Task B9: History Import

**Files:** `app/w/[slug]/import-history/page.tsx`, `app/w/[slug]/import-history/actions.ts`, `lib/history-import.ts` (pure parse + plan), `tests/history-import.test.ts`, MIGRATIONS[30]: `CREATE TABLE import_batches (id, workspace_id, kind, status, rows_json LONGTEXT, applied_ids LONGTEXT, created_at, applied_at, rollback_until)`.
- `planImport(kind: "purchases"|"users"|"demo", rows: string[][]): { ok: PlannedRow[]; skipped: { row: number; reason: string }[] }` reading Appx export headers (Name, Email, Phone/Mobile, Item/Course Name, Amount, Transaction Id, Purchase Date) case-insensitively.
- [ ] Tests: header aliases, date formats (DD-MM-YYYY, ISO), duplicate transaction id skipped, missing email+phone skipped with reason.
- [ ] Page: upload CSV → dry run table (what would change) → Apply (no emails/WhatsApp triggered; enrollments with `source='import'`) → Roll back within 7 days (deletes rows listed in `applied_ids`). Gates; commit.

### Task B10: Appx page — connection status

**Files:** `app/w/[slug]/integrations/appx/page.tsx`.
- [ ] Per event card: "Last received <time>" / "Not received yet"; header "Connected so far: X / Y events". Gates; commit.

---

## Part C — WhatsApp channel and attribution

### Task C1: WhatsApp provider settings and templates

**Files:** `lib/whatsapp/providers.ts` (pure request builders), `lib/whatsapp/send.ts`, `tests/whatsapp.test.ts`,
`app/w/[slug]/whatsapp/page.tsx` (tabs: Messages, Templates, Test sender, Activity, Settings), `app/w/[slug]/whatsapp/actions.ts`,
MIGRATIONS[31]: `CREATE TABLE wa_templates (id, workspace_id, name, category VARCHAR(10), language VARCHAR(10), vars LONGTEXT, header_kind, header_url, active, created_at, UNIQUE(workspace_id,name))`,
`CREATE TABLE wa_messages (id, workspace_id, lead_id NULL, template_id NULL, phone VARCHAR(20), vars LONGTEXT, status VARCHAR(12), provider_id VARCHAR(120), cost_paise INT, error VARCHAR(300), source VARCHAR(20), source_id BIGINT NULL, created_at, delivered_at, read_at, KEY(workspace_id, created_at), KEY(workspace_id, lead_id))`,
`ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS whatsapp LONGTEXT NULL`.

**Interfaces:**
- `type WaProvider = "aisensy" | "wati" | "meta"`; `type WaConfig = { provider: WaProvider | null; apiKey?: string; phoneId?: string; baseUrl?: string; testMode: boolean; dailyCap: number; monthlyBudget: number; costMarketing: number; costUtility: number; hoursFrom: number; hoursTo: number }`
- `buildRequest(cfg: WaConfig, msg: { phone: string; template: string; language: string; vars: string[]; mediaUrl?: string }): { url: string; headers: Record<string,string>; body: string }` — AiSensy `POST https://backend.aisensy.com/campaign/t1/api/v2` (`apiKey, campaignName, destination, userName, templateParams`); WATI `POST {baseUrl}/api/v1/sendTemplateMessage?whatsappNumber=` (`template_name, broadcast_name, parameters[{name,value}]`, `Authorization: Bearer`); Meta `POST https://graph.facebook.com/v21.0/{phoneId}/messages` (`messaging_product:"whatsapp", to, type:"template", template{name, language{code}, components[body params]}`).
- `normalizePhone(raw: string): string | null` → `91XXXXXXXXXX` for 10-digit Indian numbers, null if invalid.
- `shouldSendReal(cfg: WaConfig): boolean` → provider set, key present, `!testMode`.
- `sendTemplate(wsId, leadId|null, phone, templateName, vars, source): Promise<{ status: "sent"|"simulated"|"failed"|"skipped"; reason?: string }>` in `send.ts` (caps: daily cap, monthly budget, marketing hours; writes `wa_messages`).
- [ ] Tests: `buildRequest` for each provider (URL, header, body JSON shape); `normalizePhone("098765 43210") === "919876543210"`, `normalizePhone("123") === null`; `shouldSendReal({...,testMode:true}) === false`, no provider → false.
- [ ] FAIL → implement → PASS. Pages: Settings (provider, sealed key, test mode default ON, caps, hours), Templates (register/edit/disable/delete-if-never-sent), Test sender (real send to one number, ignores test mode, confirm), Messages (status chips, paging). Gates; commit.

### Task C2: WhatsApp in automations + delivery webhook

**Files:** `lib/domain.ts` / workflow step runner (`step.kind === "whatsapp"` → `sendTemplate`), `components/workflow-editor.tsx` (new step type with template picker and var mapping `{name} {course} {price} {link}`), `app/api/integrations/whatsapp/[token]/route.ts` (status callbacks: AiSensy `message.status.updated`, WATI, Meta → update `wa_messages.status/delivered_at/read_at`; replies stored as lead activity `whatsapp.reply`), `tests/whatsapp.test.ts` (`parseStatusCallback(provider, body)`).
- [ ] Tests: `parseStatusCallback("meta", sample)` → `{ providerId, status: "read" }`; AiSensy and WATI samples likewise; unknown → null.
- [ ] Intent trigger: new workflow trigger `intent.hot` fired by the nightly/each-signal check when a course score crosses the workspace threshold (default 10), respecting `callState`. Gates; commit.

### Task C3: Sales attribution and Sales page

**Files:** `lib/attribution.ts` (pure), `tests/attribution.test.ts`, `app/w/[slug]/sales/page.tsx`.
- `attribute(purchase: { at: Date; courseId: number; coupon?: string }, touches: { at: Date; channel: "email"|"whatsapp"; courseId: number|null; replied: boolean; id: number }[], windowHours: number): { touchId: number; kind: "same" | "other" | "chat" } | null` — last touch within the window before the purchase; `chat` if that touch got a reply; `same` if course matches; else `other`.
- [ ] Tests: no touch → null; touch 73 h before with 72 h window → null; same course → same; replied → chat; picks the latest touch.
- [ ] Page: KPIs attributed sales/revenue, other-course sales, spend (WhatsApp cost + email 0) → ROI; filters channel, kind; table Purchased · Student · Item · Kind · Message. CSV. Gates; commit.

### Task C4: Final verification

- [ ] Full gates; Playwright sweep of every route at 390/1440 (light and dark); open PR with screenshots; whole-branch review.
