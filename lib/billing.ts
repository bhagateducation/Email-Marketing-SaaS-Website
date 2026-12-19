import type { PoolConnection } from "mysql2/promise";
import { one, q, run, tx, pj, isDup, getSetting, type Row } from "./db";
import { Fail, audit, bumpAuth } from "./auth";
import { accessFor, discounted, hmac, randomToken, sha256, verifyHmac } from "./pure";
import { fmtMb, storageOf, storageOverride, usedMb } from "./storage";

import { FREE_LIMITS, type Limits } from "./plan-limits";
export { FREE_LIMITS, type Limits };
export const LIMIT_LABELS: Record<keyof Limits, string> = { contacts: "Contacts", seats: "Team seats", sends: "Emails this month", pages: "Published pages", workflows: "Active workflows", storage: "Storage" };
const ZERO: Limits = { contacts: 0, seats: 0, sends: 0, pages: 0, workflows: 0, storage: 0 };
/** Storage for a plan saved before storage existed: 1 GB. */
export const DEFAULT_STORAGE_MB = 1024;
/** A plan with "unlimited" set gets this for every limit: high enough never to be reached, and still a plain number for SQL. */
export const UNLIMITED = 1_000_000_000;
/** A Lifetime plan is valid this long from activation, and has this much storage (MB). */
export const LIFETIME_YEARS = 3;
export const LIFETIME_STORAGE_MB = 3072;
/** A plan's limits as numbers, with "unlimited" plans expanded. */
export function planLimits(raw: unknown): Limits {
  const l = pj<Partial<Limits> & { unlimited?: boolean }>(raw, {});
  if (l.unlimited) return { contacts: UNLIMITED, seats: UNLIMITED, sends: UNLIMITED, pages: UNLIMITED, workflows: UNLIMITED, storage: Number(l.storage) || UNLIMITED };
  return { ...ZERO, storage: DEFAULT_STORAGE_MB, ...l, sends: UNLIMITED };
}
export const isUnlimited = (v: number) => v >= UNLIMITED;
/** "1,000" or "Unlimited". */
export const fmtLimit = (v: number, k?: keyof Limits) => (isUnlimited(v) ? "Unlimited" : k === "storage" ? fmtMb(v) : Number(v ?? 0).toLocaleString("en-IN"));
export const APP_URL = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
export const period = (d = new Date()) => d.toISOString().slice(0, 7);
const currencyFormats = new Map<string, Intl.NumberFormat>();
export function money(amount: number, currency = "INR") {
  let fmt = currencyFormats.get(currency);
  if (!fmt) {
    fmt = new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 });
    if (currencyFormats.size < 32) currencyFormats.set(currency, fmt);
  }
  return fmt.format(amount);
}

export async function limitsFor(wsId: number, c?: PoolConnection): Promise<Limits> {
  const r = await one("SELECT p.limits, w.status, w.override_until, w.billing_interval, w.cancel_at_period_end, w.current_period_end, w.trial_ends_at, w.grace_ends_at FROM workspaces w LEFT JOIN plans p ON p.id = w.plan_id WHERE w.id=?", [wsId], c);
  const lim = r && accessFor(r as never) === "free" ? { ...FREE_LIMITS } : planLimits(r?.limits);
  // A size the owner set for this client wins over the plan.
  const own = await storageOverride(wsId);
  if (own != null && own > 0) lim.storage = own;
  return lim;
}
export async function usageFor(wsId: number, c?: PoolConnection): Promise<Limits> {
  const r = await one(
    `SELECT (SELECT COUNT(*) FROM leads WHERE workspace_id=?) contacts,
            (SELECT COUNT(*) FROM memberships WHERE workspace_id=? AND status IN ('active','invited')) seats,
            (SELECT COALESCE(SUM(sends),0) FROM usage_counters WHERE workspace_id=? AND period=?) sends,
            (SELECT COUNT(*) FROM pages WHERE workspace_id=? AND status='published') pages,
            (SELECT COUNT(*) FROM workflows WHERE workspace_id=? AND status='active') workflows`,
    [wsId, wsId, wsId, period(), wsId, wsId], c,
  );
  return { contacts: +r!.contacts, seats: +r!.seats, sends: +r!.sends, pages: +r!.pages, workflows: +r!.workflows, storage: usedMb(await storageOf(wsId)) };
}
export const resetDate = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); };

// Runs `fn` while holding the workspace row lock, so two concurrent requests cannot both pass the same limit.
export async function withLimit<T>(wsId: number, kind: Exclude<keyof Limits, "sends">, add: number, fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  return tx(async (c) => {
    await c.query("SELECT id FROM workspaces WHERE id=? FOR UPDATE", [wsId]);
    const [lim, use] = [await limitsFor(wsId, c), await usageFor(wsId, c)];
    if (use[kind] + add > lim[kind]) throw new Fail(`${LIMIT_LABELS[kind]} limit reached (${fmtLimit(use[kind], kind)} of ${fmtLimit(lim[kind], kind)}). Upgrade your plan to add more.`);
    if (use.storage >= lim.storage) throw new Fail(`Storage is full (${fmtMb(use.storage)} of ${fmtMb(lim.storage)}). Free some space or upgrade your plan.`);
    return fn(c);
  });
}
// Atomic send-quota reservation; safe from many job workers at once.
/** Monthly reporting only. Sending policy, not subscription plans, controls delivery. */
export async function takeSend(wsId: number): Promise<boolean> {
  await run("INSERT IGNORE INTO usage_counters (workspace_id, period, sends) VALUES (?, ?, 0)", [wsId, period()]);
  const r = await run("UPDATE usage_counters SET sends = sends + 1 WHERE workspace_id=? AND period=?", [wsId, period()]);
  return r.affectedRows === 1;
}

// ---------------------------------------------------------------- providers
type SubState = { status: string; currentEnd: Date | null; cancelAtCycleEnd: boolean; planId: number | null; interval: string | null };
type Provider = {
  name: "razorpay" | "sandbox";
  createSubscription(a: { ws: Row; plan: Row; interval: string; token: string; firstAmount: number; offerId?: string | null }): Promise<{ ref: string; url: string }>;
  getSubscription(ref: string): Promise<SubState | null>;
  cancel(ref: string): Promise<void>;
  resume(ref: string): Promise<void>;
  changePlan(ref: string, plan: Row, interval: string, when: "now" | "cycle_end"): Promise<void>;
  createPayment(a: { token: string; amount: number; currency: string; description: string; wsId: number }): Promise<{ ref: string; url: string }>;
  manageUrl(ref: string, token: string): Promise<string>;
};

const rzpKey = () => process.env.RAZORPAY_KEY_ID || "";
export const webhookSecret = () => process.env.RAZORPAY_WEBHOOK_SECRET || process.env.APP_SECRET || "";
// The sandbox grants paid access without money, so production only gets it when explicitly allowed.
const sandboxAllowed = () => process.env.ALLOW_SANDBOX === "1";
export const providerName = () => (rzpKey() ? "razorpay" : sandboxAllowed() ? "sandbox" : "none");

async function rzp(method: string, path: string, body?: unknown) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(`${rzpKey()}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64") },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Fail(`Payment provider error: ${json?.error?.description ?? res.status}`);
  return json;
}
async function rzpPlanId(plan: Row, interval: string) {
  const col = interval === "annual" ? "provider_plan_annual" : "provider_plan_monthly";
  if (plan[col]) return plan[col] as string;
  const p = await rzp("POST", "/plans", {
    period: interval === "annual" ? "yearly" : "monthly", interval: 1,
    item: { name: `${plan.name} (${interval})`, amount: (interval === "annual" ? plan.price_annual : plan.price_monthly) * 100, currency: plan.currency },
  });
  await run(`UPDATE plans SET ${col}=? WHERE id=?`, [p.id, plan.id]);
  return p.id as string;
}

const razorpay: Provider = {
  name: "razorpay",
  async createSubscription({ ws, plan, interval, token, offerId }) {
    const sub = await rzp("POST", "/subscriptions", {
      plan_id: await rzpPlanId(plan, interval), total_count: interval === "annual" ? 10 : 120, customer_notify: 1,
      notes: { workspace_id: String(ws.id), session: token }, ...(offerId ? { offer_id: offerId } : {}),
    });
    return { ref: sub.id, url: sub.short_url };
  },
  async getSubscription(ref) {
    const s = await rzp("GET", `/subscriptions/${ref}`);
    const p = await one("SELECT id, IF(provider_plan_annual=?, 'annual', 'monthly') iv FROM plans WHERE provider_plan_monthly=? OR provider_plan_annual=?", [s.plan_id, s.plan_id, s.plan_id]);
    return { status: s.status, currentEnd: s.current_end ? new Date(s.current_end * 1000) : null, cancelAtCycleEnd: !!s.has_scheduled_changes && s.remaining_count === 0, planId: p?.id ?? null, interval: p?.iv ?? null };
  },
  async cancel(ref) { await rzp("POST", `/subscriptions/${ref}/cancel`, { cancel_at_cycle_end: 1 }); },
  async resume() { throw new Fail("Razorpay cannot undo a scheduled cancellation. Resubscribe from this page when the current period ends."); },
  async changePlan(ref, plan, interval, when) { await rzp("PATCH", `/subscriptions/${ref}`, { plan_id: await rzpPlanId(plan, interval), schedule_change_at: when }); },
  async createPayment({ token, amount, currency, description, wsId }) {
    const l = await rzp("POST", "/payment_links", {
      amount: amount * 100, currency, description, reference_id: token, notes: { workspace_id: String(wsId), session: token },
      callback_url: `${APP_URL()}/checkout/return?session=${token}`, callback_method: "get",
    });
    return { ref: l.id, url: l.short_url };
  },
  async manageUrl(ref) { return (await rzp("GET", `/subscriptions/${ref}`)).short_url; },
};

// Built-in stand-in for the hosted checkout, used until Razorpay keys are configured. It keeps its own
// "provider side" state and talks to the app only through signed webhooks, exactly like the real thing.
const sandbox: Provider = {
  name: "sandbox",
  async createSubscription({ ws, plan, interval, token }) {
    const ref = "sub_sbx_" + randomToken(8);
    await run("INSERT INTO sandbox_subscriptions (id, workspace_id, plan_id, billing_interval, status) VALUES (?,?,?,?, 'created')", [ref, ws.id, plan.id, interval]);
    return { ref, url: `${APP_URL()}/sandbox/checkout/${token}` };
  },
  async getSubscription(ref) {
    const s = await one("SELECT * FROM sandbox_subscriptions WHERE id=?", [ref]);
    return s && { status: s.status, currentEnd: s.current_end, cancelAtCycleEnd: !!s.cancel_at_cycle_end, planId: s.plan_id, interval: s.billing_interval };
  },
  async cancel(ref) { await run("UPDATE sandbox_subscriptions SET cancel_at_cycle_end=1 WHERE id=?", [ref]); },
  async resume(ref) { await run("UPDATE sandbox_subscriptions SET cancel_at_cycle_end=0 WHERE id=? AND status='active'", [ref]); },
  async changePlan(ref, plan, interval, when) {
    if (when === "now") await run("UPDATE sandbox_subscriptions SET plan_id=?, billing_interval=? WHERE id=?", [plan.id, interval, ref]);
  },
  async createPayment({ token }) { return { ref: "plink_sbx_" + randomToken(8), url: `${APP_URL()}/sandbox/checkout/${token}` }; },
  async manageUrl(_ref, token) { return `${APP_URL()}/sandbox/checkout/${token}?manage=1`; },
};
export const provider = (): Provider => {
  if (rzpKey()) return razorpay;
  if (sandboxAllowed()) return sandbox;
  throw new Fail("Online payments are not switched on yet. Please contact us to activate your plan.");
};

// ---------------------------------------------------------------- checkout
export async function findCoupon(code: string) {
  if (!code) return null;
  const c = await one("SELECT * FROM saas_coupons WHERE code=? AND active=1 AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()) AND (max_redemptions IS NULL OR redeemed < max_redemptions)", [code.toUpperCase()]);
  if (!c) throw new Fail("That coupon is not valid or has expired.");
  return c;
}

export async function startSubscriptionCheckout(ws: Row, planId: number, interval: string, couponCode = "") {
  const plan = await one("SELECT * FROM plans WHERE id=? AND active=1", [planId]);
  if (!plan) throw new Fail("That plan is not available.");
  interval = interval === "annual" ? "annual" : "monthly";
  const coupon = await findCoupon(couponCode);
  if (coupon && providerName() === "razorpay" && !coupon.provider_offer_id) throw new Fail("This coupon is not connected to the payment provider yet. Contact support before checkout.");
  const base = interval === "annual" ? plan.price_annual : plan.price_monthly;
  const token = randomToken(24);
  const sub = await provider().createSubscription({ ws, plan, interval, token, firstAmount: discounted(base, coupon), offerId: coupon?.provider_offer_id });
  await run("UPDATE checkout_sessions SET status='cancelled' WHERE workspace_id=? AND kind='saas' AND status='pending'", [ws.id]);
  await run("INSERT INTO checkout_sessions (token, kind, workspace_id, plan_id, billing_interval, coupon_id, amount, currency, provider_ref, url) VALUES (?, 'saas', ?,?,?,?,?,?,?,?)", [
    token, ws.id, plan.id, interval, coupon?.id ?? null, discounted(base, coupon), plan.currency, sub.ref, sub.url,
  ]);
  return sub.url;
}

/** One-time payment for the Unlimited Use plan (3 years), through a hosted payment link. The price is final, no tax added on top. */
export async function startLifetimeCheckout(ws: Row, planId: number, couponCode = "") {
  // Lifetime is activated by the owner only, after talking to the client (Owner panel → client → Upgrade to Lifetime).
  if (process.env.LIFETIME_ONLINE !== "1") throw new Fail("The Unlimited Use plan is activated by our team. Contact us and we will set it up for you.");
  const plan = await one("SELECT * FROM plans WHERE id=? AND active=1 AND price_lifetime > 0", [planId]);
  if (!plan) throw new Fail("That plan is not available.");
  if (ws.billing_interval === "lifetime" && ws.plan_id === plan.id && ws.status === "active") throw new Fail("This workspace already has the Unlimited Use plan.");
  const coupon = await findCoupon(couponCode);
  const amount = discounted(plan.price_lifetime, coupon);
  const token = randomToken(24);
  const pay = await provider().createPayment({ token, amount, currency: plan.currency, wsId: ws.id, description: `${plan.name}: 3 years of unlimited use for ${ws.name}` });
  await run("UPDATE checkout_sessions SET status='cancelled' WHERE workspace_id=? AND kind IN ('saas','lifetime') AND status='pending'", [ws.id]);
  await run("INSERT INTO checkout_sessions (token, kind, workspace_id, plan_id, billing_interval, coupon_id, amount, currency, provider_ref, url) VALUES (?, 'lifetime', ?,?, 'lifetime', ?,?,?,?,?)", [
    token, ws.id, plan.id, coupon?.id ?? null, amount, plan.currency, pay.ref, pay.url,
  ]);
  return pay.url;
}

/** Paid lifetime checkout: the workspace moves to the plan for good, and any running subscription is stopped. */
async function activateLifetime(cs: Row, paymentId: string) {
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [cs.workspace_id]);
  if (!ws) return;
  const oldSub = ws.provider_subscription_id as string | null;
  await run(`UPDATE workspaces SET status=IF(status='suspended','suspended','active'), plan_id=?, billing_interval='lifetime', provider_subscription_id=NULL,
    override_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LIFETIME_YEARS} YEAR), override_reason='Unlimited Use (paid online)', current_period_end=NULL, cancel_at_period_end=0, grace_ends_at=NULL, trial_ends_at=NULL, pending_plan_id=NULL WHERE id=?`, [cs.plan_id, ws.id]);
  bumpAuth(ws.id);
  await run("INSERT IGNORE INTO invoices (workspace_id, provider_invoice_id, amount, currency, status, description, paid_at) VALUES (?,?,?,?, 'paid', ?, UTC_TIMESTAMP())", [
    ws.id, paymentId, cs.amount, cs.currency ?? "INR", `Unlimited Use plan (3 years)`,
  ]);
  await logSub(ws.id, "lifetime.activated", { from: ws.status, plan: cs.plan_id, amount: cs.amount });
  // Stop renewals of the old subscription; access no longer depends on it.
  if (oldSub) await (await import("./jobs")).enqueue("billing.cancel", { ref: oldSub }, { wsId: ws.id, dedupe: `billing.cancel:${oldSub}` });
}

export async function startTrial(ws: Row, planId: number) {
  const plan = await one("SELECT * FROM plans WHERE id=? AND active=1 AND trial_days > 0", [planId]);
  if (!plan) throw new Fail("This plan has no trial.");
  const used = await one("SELECT id FROM subscription_events WHERE workspace_id=? AND type='trial.started'", [ws.id]);
  if (used) throw new Fail("This workspace has already used its trial.");
  await run("UPDATE workspaces SET status='trialing', plan_id=?, trial_ends_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY) WHERE id=?", [plan.id, plan.trial_days, ws.id]);
  bumpAuth(ws.id);
  await logSub(ws.id, "trial.started", { plan: plan.code, days: plan.trial_days });
}

export const logSub = (wsId: number, type: string, detail: unknown = {}) =>
  run("INSERT INTO subscription_events (workspace_id, type, detail) VALUES (?,?,?)", [wsId, type, JSON.stringify(detail)]);

// Pulls the provider's current state and makes the workspace match it. Events only ever trigger this,
// so a late or repeated event cannot move a workspace backwards.
export async function reconcile(wsId: number, subRef?: string) {
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [wsId]);
  const ref = subRef ?? ws?.provider_subscription_id;
  if (!ws || !ref || ws.billing_interval === "lifetime") return;
  const s = await provider().getSubscription(ref);
  if (!s) return;
  // A superseded subscription must not overwrite the one the workspace is bound to.
  if (ws.provider_subscription_id && ws.provider_subscription_id !== ref && !["active", "authenticated"].includes(s.status)) return;
  const graceDays = await getSetting("grace_days", 5);
  let status = ws.status as string;
  const set: Record<string, unknown> = {};
  if (s.status === "active") {
    status = "active";
    Object.assign(set, { provider_subscription_id: ref, plan_id: s.planId ?? ws.plan_id, billing_interval: s.interval ?? ws.billing_interval, current_period_end: s.currentEnd, cancel_at_period_end: s.cancelAtCycleEnd ? 1 : 0, grace_ends_at: null });
    if (ws.pending_plan_id && ws.pending_plan_id === s.planId) set.pending_plan_id = null;
  } else if (s.status === "pending" || s.status === "halted") {
    status = "past_due";
    set.grace_ends_at = ws.grace_ends_at ?? new Date(Date.now() + graceDays * 864e5);
    if (ws.grace_ends_at && ws.grace_ends_at < new Date()) status = "expired";
  } else if (["cancelled", "completed", "expired"].includes(s.status) && ws.provider_subscription_id === ref) {
    status = "cancelled";
    set.cancel_at_period_end = 0;
  } else return;
  // A staff suspension is never lifted by a billing event; billing fields still update underneath it.
  if (ws.status === "suspended") status = "suspended";
  set.status = status;
  const keys = Object.keys(set);
  await run(`UPDATE workspaces SET ${keys.map((k) => `${k}=?`).join(", ")} WHERE id=?`, [...keys.map((k) => set[k]), wsId]);
  bumpAuth(wsId); // subscription status decides access
  if (status !== ws.status) await logSub(wsId, `status.${status}`, { from: ws.status, provider: s.status });
}

// ---------------------------------------------------------------- webhooks
export type HookResult = { code: number; note: string };
export async function handleWebhook(raw: string, signature: string | null, eventIdHeader: string | null): Promise<HookResult> {
  if (!verifyHmac(webhookSecret(), raw, signature)) return { code: 400, note: "bad signature" };
  return tx(() => processWebhook(raw, eventIdHeader));
}

async function processWebhook(raw: string, eventIdHeader: string | null): Promise<HookResult> {
  const ev = pj<Row>(raw, {});
  const type = String(ev.event ?? "");
  const eventId = eventIdHeader || sha256(raw);
  let replaying = false;
  try {
    await run("INSERT INTO webhook_events (provider, event_id, type, payload) VALUES (?,?,?,?)", [providerName(), eventId, type, raw.slice(0, 60000)]);
  } catch (e) {
    if (!isDup(e)) throw e;
    const previous = await one("SELECT status FROM webhook_events WHERE provider=? AND event_id=? FOR UPDATE", [providerName(), eventId]);
    if (previous && ["processed", "rejected", "ignored"].includes(previous.status)) return { code: 200, note: "duplicate" };
    replaying = true;
  }
  const done = (status: string, note: string, wsId: number | null = null) =>
    run("UPDATE webhook_events SET status=?, note=?, workspace_id=? WHERE provider=? AND event_id=?", [status, note, wsId, providerName(), eventId]).then(() => ({ code: 200, note }));

  const sub = ev.payload?.subscription?.entity, pay = ev.payload?.payment?.entity, link = ev.payload?.payment_link?.entity;
  if (type.startsWith("subscription.") && sub?.id) {
    // Bind by our own records, never by what the payload claims.
    const ws = (await one("SELECT id FROM workspaces WHERE provider_subscription_id=?", [sub.id])) ??
      (await one("SELECT workspace_id id, id sid, coupon_id FROM checkout_sessions WHERE provider_ref=? AND kind='saas'", [sub.id]));
    if (!ws) return done("rejected", "unknown subscription");
    if (sub.notes?.workspace_id && String(sub.notes.workspace_id) !== String(ws.id)) return done("rejected", "workspace mismatch", ws.id);
    if (ws.sid && ["subscription.activated", "subscription.charged", "subscription.authenticated"].includes(type)) {
      const r = await run("UPDATE checkout_sessions SET status='paid' WHERE id=? AND status IN ('pending','failed')", [ws.sid]);
      if (r.affectedRows && ws.coupon_id) await run("UPDATE saas_coupons SET redeemed = redeemed + 1 WHERE id=?", [ws.coupon_id]);
    }
    if (type === "subscription.charged" && pay?.id) {
      await run("INSERT IGNORE INTO invoices (workspace_id, provider_invoice_id, amount, currency, status, description, paid_at) VALUES (?,?,?,?, 'paid', ?, UTC_TIMESTAMP())", [
        ws.id, pay.id, Math.round((pay.amount ?? 0) / 100), pay.currency ?? "INR", pay.description ?? "Subscription",
      ]);
    }
    await reconcile(ws.id, sub.id);
    return done("processed", type, ws.id);
  }
  if (type === "payment.failed" && pay?.notes?.session) {
    const cs = await one("SELECT * FROM checkout_sessions WHERE token=?", [pay.notes.session]);
    if (!cs) return done("rejected", "unknown session");
    await run("UPDATE checkout_sessions SET status='failed' WHERE id=? AND status='pending'", [cs.id]);
    return done("processed", type, cs.workspace_id);
  }
  if (type === "payment_link.paid" && link?.id) {
    const cs = await one("SELECT * FROM checkout_sessions WHERE provider_ref=? AND kind IN ('student','lifetime') FOR UPDATE", [link.id]);
    if (!cs) return done("rejected", "unknown payment link");
    const r = await run("UPDATE checkout_sessions SET status='paid' WHERE id=? AND status IN ('pending','failed')", [cs.id]);
    const paymentId = pay?.id ?? link.id;
    const legacyUnfulfilled = replaying && cs.status === "paid" && !(cs.kind === "lifetime"
      ? await one("SELECT id FROM invoices WHERE workspace_id=? AND provider_invoice_id=?", [cs.workspace_id,paymentId])
      : await one("SELECT id FROM enrollments WHERE workspace_id=? AND payment_ref=?", [cs.workspace_id,paymentId]));
    if ((r.affectedRows || legacyUnfulfilled) && cs.kind === "lifetime") {
      if (r.affectedRows && cs.coupon_id) await run("UPDATE saas_coupons SET redeemed = redeemed + 1 WHERE id=?", [cs.coupon_id]);
      await activateLifetime(cs, pay?.id ?? link.id);
    } else if (r.affectedRows || legacyUnfulfilled) {
      const { enrollFromCheckout } = await import("./domain");
      await enrollFromCheckout(cs, pay?.id ?? link.id);
    }
    return done("processed", type, cs.workspace_id);
  }
  return done("ignored", type);
}

// Sandbox only: the fake provider changes its own state, then notifies the app with a signed event.
export async function sandboxEmit(type: string, payload: Row) {
  const raw = JSON.stringify({ event: type, payload, created_at: Date.now(), nonce: randomToken(6) });
  return handleWebhook(raw, hmac(webhookSecret(), raw), "evt_sbx_" + randomToken(8));
}
export async function sandboxCharge(subRef: string, ok: boolean, sessionToken?: string) {
  const s = await one("SELECT s.*, p.price_monthly, p.price_annual, p.currency FROM sandbox_subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.id=?", [subRef]);
  if (!s) throw new Fail("Unknown sandbox subscription.");
  const cs = sessionToken ? await one("SELECT amount FROM checkout_sessions WHERE token=?", [sessionToken]) : null;
  const entity = { id: subRef, notes: { workspace_id: String(s.workspace_id) } };
  if (!ok) {
    if (s.status === "created") return sandboxEmit("payment.failed", { payment: { entity: { id: "pay_sbx_" + randomToken(6), notes: { session: sessionToken } } } });
    await run("UPDATE sandbox_subscriptions SET status='pending' WHERE id=?", [subRef]);
    return sandboxEmit("subscription.pending", { subscription: { entity } });
  }
  const days = s.billing_interval === "annual" ? 365 : 30;
  const from = s.current_end && s.current_end > new Date() ? s.current_end : new Date();
  const first = s.status === "created";
  if (s.cancel_at_cycle_end && !first) {
    await run("UPDATE sandbox_subscriptions SET status='cancelled' WHERE id=?", [subRef]);
    return sandboxEmit("subscription.cancelled", { subscription: { entity } });
  }
  await run("UPDATE sandbox_subscriptions SET status='active', current_end=? WHERE id=?", [new Date(+from + days * 864e5), subRef]);
  const amount = cs?.amount ?? (s.billing_interval === "annual" ? s.price_annual : s.price_monthly);
  const payment = { entity: { id: "pay_sbx_" + randomToken(6), amount: amount * 100, currency: s.currency, description: first ? "Subscription started" : "Subscription renewal" } };
  if (first) await sandboxEmit("subscription.activated", { subscription: { entity } });
  return sandboxEmit("subscription.charged", { subscription: { entity }, payment });
}

// Daily housekeeping: trials and grace periods that ran out, scheduled cancellations that reached period end.
export async function billingSweep() {
  const expired = await q(
    `SELECT id, status FROM workspaces WHERE (status='trialing' AND trial_ends_at < UTC_TIMESTAMP())
       OR (status='past_due' AND grace_ends_at < UTC_TIMESTAMP())`,
  );
  for (const w of expired) {
    await run("UPDATE workspaces SET status='expired' WHERE id=? AND status=?", [w.id, w.status]);
    bumpAuth(w.id);
    await logSub(w.id, "status.expired", { from: w.status });
    await audit({ type: "system", ws: w.id, action: "billing.expired", meta: { from: w.status } });
  }
  for (const w of await q("SELECT id FROM workspaces WHERE provider_subscription_id IS NOT NULL AND status IN ('active','past_due') AND current_period_end < UTC_TIMESTAMP()")) {
    // One client's check failing must not stop the others, but it is recorded (client history, Admin → System) and tried again next sweep.
    await reconcile(w.id).catch(async (e) => {
      console.error("[billing] reconcile", w.id, e);
      await logSub(w.id, "reconcile.failed", { error: String((e as Error)?.message ?? e).slice(0, 300) });
    });
  }
}
