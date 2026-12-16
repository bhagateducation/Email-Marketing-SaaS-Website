# Panel redesign: armystudy-style look, instant navigation, Virtual-Employee features

Date: 2026-12-16 · Status: approved by owner ("ha sb kr do")

## Intent

The institute workspace (`app/w/[slug]`) has many layout problems and feels slow on every click. The owner wants it to look and
behave like the reference panel at armystudy.multiple.pe (clean, light/dark, no visible loading), to keep every existing feature,
to add the reference panel's features, and to drive everything from the Appx webhook events the institute already sends.

## Goals

1. New design system matching the reference: Plus Jakarta Sans, primary `#2563eb` (dark `#4f83f7`), page `#f4f6fb` / `#0b0f19`,
   cards `#fff` / `#141a28`, card radius 14px, control radius 10px, flat cards (shadow only on pop-ups), 40px buttons, 42px inputs,
   12px/700 pill badges with soft background + darker text per tone, page title 22px/800.
2. New shell: fixed 248px sidebar with five groups (Home, Students, Messaging, Insights, Setup), 64px top bar, content max 1400px,
   a thin top progress bar on navigation (no blocking overlay, no spinner), one sticky notice area instead of a banner stack,
   phone bottom bar with a "More" tab and student search available on phones.
3. Instant navigation: prefetch on, no `key={path}` remount, no count-up/stagger on navigation, cached session/workspace lookup,
   parallel queries, `<Suspense>` per slow card, live refresh throttled and scoped, send-progress polling via GET route.
4. Keep all current features (inventory: `repo-report` section 1, reproduced in the plan). Only their place in the menu and their
   look change. Old URLs keep working (redirects where a page moves).
5. Add the reference panel's features, adapted to this product:
   - **Overview**: Total students / Revenue / Unpaid / Conversion KPIs, Today card, Recent activity feed, Top categories.
   - **Getting started** checklist that ticks itself (built on the existing onboarding steps).
   - **Live Monitor**: raw Appx event feed, one tab per event with "+N today", auto-refresh 15 s.
   - **Intent score**: per student per course, decaying (half-life days), weights per event set in Settings.
   - **Hot Leads**: calling CRM (Call / WhatsApp links, call outcome Interested / No answer / Not interested / Bought + note,
     the outcome rules from the reference), filters and CSV.
   - **Audience**: did / did NOT on a course within N days, paid/unpaid, CSV, "save as segment".
   - **Student profile**: course-interest meters, buying-intent ring, activity timeline with filters, videos watched.
   - **WhatsApp channel**: provider settings (AiSensy, WATI, Meta Cloud API), Templates registry, Test Sender, Messages log,
     Template activity, and a "Send WhatsApp template" step in automations. Without a provider, sends are simulated and recorded
     (same rule the email side follows without SMTP). Test Mode switch, daily cap, monthly budget, marketing hours.
   - **Sales attribution**: purchases credited to the last email or WhatsApp message within an attribution window (same course /
     other course / after reply), with ROI.
   - **Smart Analytics**: top courses by revenue and sales, most demo leads, "many look, few buy".
   - **Event Health**: per Appx event last-received and DOWN/WARN thresholds (3 h; tests 6 h; cancelled 24 h; volume < 40 % of
     the 7-day average), worker status, mail/WhatsApp failure rate.
   - **History Import**: CSV of past purchases / users / demo leads with dry run, apply, and rollback for 7 days.
   - **Video watched** Appx event: new event URL; feeds intent score, Live Monitor and a Video report.
6. Appx: show per-event "Last received / Not received yet" and "X of Y events connected" on the Appx integration page.

## Non-goals

- Rewriting the app as a Vite SPA or changing the backend stack (Next.js 16 + MySQL stays; Razorpay, server actions and webhooks
  depend on it).
- Classplus support, Partner/reseller console, the reference's Master Admin features (our Super Admin stays as is, restyled).
- Rule Studio's full 19-step builder. Rules are our existing automations, extended with an intent-score trigger and a WhatsApp step.

## Anti-goals

- Losing any existing feature, URL, permission check or data.
- Real WhatsApp messages leaving without a configured provider and Test Mode off.
- Navigation that shows a full-screen loader or blocks clicks.

## Constraints

- Hostinger MySQL (remote, latency per query) and a 12-connection pool.
- TypeScript type check, the 112 unit tests and `next build --webpack` must pass at every step.
- Secrets (provider API keys) stored sealed with `APP_SECRET` like the SMTP password.
- Appx event payload keys for "video watched" are not known yet: accept the common aliases and show raw keys in Live Monitor.

## Approaches considered

1. **Rewrite as a Vite React SPA + JSON API** (what the reference does). Fastest feel, but rewrites ~25k lines, duplicates auth,
   loses server actions. Rejected: too much risk for the same visible result.
2. **Keep Next.js, new design system + shell, fix the server-side causes of slowness, add features as new pages.** Chosen:
   every existing feature keeps working, speed problems are specific and fixable (see repo-report section 4).
3. **Restyle only.** Rejected: does not fix speed or add features.

## Decisions made by the builder (owner may correct)

- WhatsApp provider unspecified by the owner: build provider-agnostic, simulated until configured.
- Sidebar mapping:
  - Home: Overview, Getting started, Live Monitor
  - Students: Students (all/paid/email database tabs), Hot Leads, Audience, Leads & follow-up, Enrollments, Import
  - Messaging: Email (campaigns, automations, logs, settings, design), WhatsApp (templates, messages, test sender, activity),
    Offers, Landing pages
  - Insights: Analytics, Smart Analytics, Sales, Reports, Growth plan, Ads (Meta, Google, spend & ROI)
  - Setup: Courses, Integrations, Settings, Team, Billing, Storage, Health
- Sidebar sub-links that repeat in-page tabs are removed; tabs live in the page only. One shared `Tabs` component.
- Dark mode moves to CSS variables used by components instead of remapping the Tailwind palette (kept as a fallback layer
  during the migration so pages not yet touched stay readable).

## Left to the builder

Exact component APIs, migration order of pages, table names for new data (call logs, intent scores, WhatsApp templates and
messages, import batches), and how scores are recomputed (on event + nightly decay job).
