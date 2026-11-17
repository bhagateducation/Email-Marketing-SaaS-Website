# AdmitFlow (working name)

Multi-tenant admissions and email marketing SaaS for online coaching institutes: a public sales site, a private workspace per institute, and a platform Super Admin panel.

The product name is a placeholder. Change `NEXT_PUBLIC_PRODUCT_NAME` to rename it everywhere.

## Stack

- Next.js 16 (App Router, server actions), TypeScript, Tailwind CSS 4
- MySQL / MariaDB (Hostinger) through `mysql2`
- Durable background jobs stored in the `jobs` table, run by an in-process ticker every 30 s plus a cron backstop (`/api/cron`)
- Payments: Razorpay hosted checkout (subscriptions + payment links). Without Razorpay keys, paid checkout is off (free trials still work); `ALLOW_SANDBOX=1` enables a test-only sandbox.
- Email: any SMTP mailbox (Hostinger Mail by default) through `nodemailer`. Without SMTP settings, sends are **simulated** and recorded.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill DATABASE_URL, APP_SECRET, CRON_SECRET, SEED_PASSWORD
npm run dev
```

On first start the app creates all tables (`lib/schema.ts`), seeds the plan catalog and a Super Admin, and, with `SEED_DEMO=1`, two fictional institutes.

```bash
npm test          # unit tests for billing access, CSV, TOTP, timezones, signatures
npx tsc --noEmit  # type check
npm run build     # production build
```

## Demo accounts (local development only: `SEED_DEMO=1` on an empty database, never in production)

All use the password in `SEED_PASSWORD`.

| Email | Role |
|---|---|
| `admin@admitflow.test` | Super Admin (all platform permissions, MFA enrolled on first sign-in) |
| `support@admitflow.test` | Platform support (view clients, read-only support view) |
| `owner@brightpath.test` | Institute Owner, Brightpath Academy (paid, Growth) |
| `admin@`, `admissions@`, `marketing@`, `billing@`, `viewer@brightpath.test` | Each built-in role |
| `owner@summit.test` | Owner of Summit Defence Coaching (trial, Starter, nearly empty) |

## Environment variables

See `.env.example`. Secrets live in `.env.local` locally and in the hosting panel in production; never in the repository.

## Integrations

### Appx (course app) webhooks
Institutes sell courses in their own Appx app; this tool never takes course payments. Each workspace has **Appx integration** in its sidebar with one URL per Appx event (User Signup, Successful Purchase, Cancelled Payment, Demo Leads, Test Submitted By Student, New Course Published, Test Uploaded, Website Contact Submission, Payment Refund), the Key-Value rows to enter in Appx (Payload Type *Key-Value Based*), and an `X-Webhook-Secret` header value. Purchases become enrollments (deduplicated by transaction ID), refunds mark them refunded, cancelled payments start the *Payment recovery* workflow, and new courses are added with their purchase link, which emails use as `{{purchase_link}}`. Every call is shown in the workspace's event log.


### Payments (Razorpay)
1. Create API keys in the Razorpay dashboard (test mode first). Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. Add a webhook to `https://<your-domain>/api/webhooks/billing` with events `subscription.*`, `payment.failed`, `payment_link.paid`. Put its secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Razorpay plans are created automatically per catalog plan and billing period on first checkout.
4. SaaS coupons in live mode need a matching Razorpay *offer*; paste its ID on the coupon in Super Admin.

Paid access is granted only from verified webhook events, which are signature-checked, de-duplicated by event ID and reconciled against the provider's current subscription state.

### Email (Hostinger Mail or any SMTP)
Set `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` for the platform sender. Each institute can also connect its own mailbox in **Settings → Email sender**; its password is stored encrypted with `APP_SECRET`. The **Check DNS** button verifies SPF and DMARC for the sender domain.

SMTP gives delivery and hard-bounce results (5xx rejections suppress the address). Opens and clicks are tracked through a pixel and signed redirect links. Asynchronous bounces that arrive later as bounce emails are not parsed yet.

### Cron
Add a hosting cron job every minute:

```bash
curl -fsS "https://<your-domain>/api/cron?key=<CRON_SECRET>" > /dev/null
```

## Project layout

- `lib/` server logic: `auth` (sessions, roles, workspace guard), `billing` (plans, limits, providers, webhooks), `mail` (sending, suppression), `jobs` (queue), `domain` (leads, offers, enrollments, workflows, campaigns), `schema` (tables), `boot` (migrate and seed)
- `app/(site)` public website and account pages
- `app/w/[slug]` institute workspace
- `app/admin` Super Admin
- `app/p/[ws]/[page]` published landing pages
- `app/actions` server actions

Operational details: [docs/OPERATIONS.md](docs/OPERATIONS.md).
