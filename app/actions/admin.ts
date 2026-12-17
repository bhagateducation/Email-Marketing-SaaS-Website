"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSetting, one, pj, q, run, setSetting, isDup, tx, updateWsJson } from "@/lib/db";
import { act, adminCtx, audit, bumpAuth, Fail, n, d, s, type Result } from "@/lib/auth";
import { APP_URL, LIFETIME_YEARS, logSub, provider, providerName, reconcile, sandboxCharge } from "@/lib/billing";
import { button, sendSystem } from "@/lib/mail";
import { issueToken, removeStaff, savePassword } from "@/lib/tokens";
import { ALL_PLATFORM } from "@/lib/perm";
import { passwordProblem, resetLinkPath, tokenKinds } from "@/lib/auth-rules";
import { escapeHtml, fmtDate, hashPassword, isEmail, randomToken, slugify, verifyPassword, RESERVED_SLUGS } from "@/lib/pure";

const reasonOf = (fd: FormData) => {
  const r = s(fd, "reason").slice(0, 250);
  if (r.length < 5) throw new Fail("Enter a reason (at least 5 characters). It is stored in the audit log.");
  return r;
};

// ---------------------------------------------------------------- support view
export const startSupport = act(async (wsId: number, _p: Result, fd: FormData) => {
  const { user } = await adminCtx("support.view");
  const reason = reasonOf(fd);
  const ws = await one("SELECT slug FROM workspaces WHERE id=?", [wsId]);
  if (!ws) throw new Fail("Client not found.");
  const minutes = Math.min(240, Math.max(15, n(fd, "minutes") ?? 60));
  await run("UPDATE support_sessions SET ended_at=UTC_TIMESTAMP() WHERE staff_id=? AND workspace_id=? AND ended_at IS NULL", [user.id, wsId]);
  await run("INSERT INTO support_sessions (staff_id, workspace_id, reason, expires_at) VALUES (?,?,?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))", [user.id, wsId, reason, minutes]);
  bumpAuth(wsId); // support start: no stale access decision for this workspace
  await audit({ actor: user.id, type: "platform", ws: wsId, action: "support.started", reason, meta: { minutes } });
  redirect(`/${ws.slug}`);
});
export async function endSupport(wsId: number) {
  const { user } = await adminCtx();
  const r = await run("UPDATE support_sessions SET ended_at=UTC_TIMESTAMP() WHERE staff_id=? AND workspace_id=? AND ended_at IS NULL", [user.id, wsId]);
  bumpAuth(wsId); // support end: staff access stops at once
  if (r.affectedRows) await audit({ actor: user.id, type: "platform", ws: wsId, action: "support.ended" });
  redirect(`/admin/clients/${wsId}`);
}

// ---------------------------------------------------------------- clients
export const clientAction = act(async (wsId: number, _p: Result, fd: FormData) => {
  const intent = s(fd, "intent");
  const billing = ["extend_trial", "change_plan", "cancel", "sim_fail", "sim_renew", "reconcile", "mark_paid"].includes(intent);
  const { user } = await adminCtx(billing ? "billing.manage" : "clients.manage");
  const reason = reasonOf(fd);
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [wsId]);
  if (!ws) throw new Fail("Client not found.");
  let msg = "Done", target: string | undefined, meta: unknown;
  if (intent === "suspend") {
    await run("UPDATE workspaces SET status='suspended' WHERE id=?", [wsId]);
    await logSub(wsId, "status.suspended", { from: ws.status, by: user.email });
    msg = "Workspace suspended. Members are locked out and sending is stopped.";
  } else if (intent === "reactivate") {
    if (ws.status !== "suspended") throw new Fail("This workspace is not suspended.");
    // Fall back to what billing says: a live subscription, an unexpired trial, or read-only.
    const fallback = ws.trial_ends_at && ws.trial_ends_at > new Date() ? "trialing" : ws.current_period_end && ws.current_period_end > new Date() ? "cancelled" : ws.plan_id ? "expired" : "pending";
    await run("UPDATE workspaces SET status=? WHERE id=?", [fallback, wsId]);
    if (ws.provider_subscription_id) await reconcile(wsId);
    await logSub(wsId, "status.reactivated", { by: user.email });
    msg = "Workspace reactivated.";
  } else if (intent === "override") {
    const until = d(fd, "until");
    if (!until || until <= new Date()) throw new Fail("Pick a future end date for the override.");
    if (+until - Date.now() > 90 * 864e5) throw new Fail("Overrides are limited to 90 days.");
    await run("UPDATE workspaces SET override_until=?, override_reason=? WHERE id=?", [until, reason, wsId]);
    msg = "Temporary full access granted.";
  } else if (intent === "lifetime") {
    const plan = await one("SELECT * FROM plans WHERE id=?", [n(fd, "plan_id")]);
    if (!plan) throw new Fail("Choose a plan.");
    // Stop any recurring charge so a lifetime client is never billed again.
    if (ws.provider_subscription_id && ["active", "past_due", "trialing"].includes(ws.status)) await provider().cancel(ws.provider_subscription_id).catch(() => {});
    await run(`UPDATE workspaces SET status='active', plan_id=?, billing_interval='lifetime', provider_subscription_id=NULL, current_period_end=NULL,
      override_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LIFETIME_YEARS} YEAR), override_reason=?, trial_ends_at=NULL, grace_ends_at=NULL, cancel_at_period_end=0, pending_plan_id=NULL WHERE id=?`, [plan.id, `Unlimited Use: ${reason}`, wsId]);
    await logSub(wsId, "lifetime.granted", { plan: plan.code, by: user.email, years: LIFETIME_YEARS });
    msg = `${plan.name} (Unlimited Use) granted for ${LIFETIME_YEARS} years.`;
  } else if (intent === "clear_override") {
    await run("UPDATE workspaces SET override_until=NULL, override_reason=NULL WHERE id=?", [wsId]);
  } else if (intent === "extend_trial") {
    const days = Math.min(60, Math.max(1, n(fd, "days") ?? 7));
    if (ws.provider_subscription_id && ws.status === "active") throw new Fail("This client already has a paid subscription.");
    const planId = ws.plan_id ?? n(fd, "plan_id");
    if (!planId) throw new Fail("Choose a plan for the trial.");
    await run("UPDATE workspaces SET status='trialing', plan_id=?, trial_ends_at=DATE_ADD(GREATEST(COALESCE(trial_ends_at, UTC_TIMESTAMP()), UTC_TIMESTAMP()), INTERVAL ? DAY) WHERE id=?", [planId, days, wsId]);
    await logSub(wsId, "trial.extended", { days, by: user.email });
    msg = `Trial extended by ${days} days.`;
  } else if (intent === "change_plan") {
    const plan = await one("SELECT * FROM plans WHERE id=?", [n(fd, "plan_id")]);
    if (!plan) throw new Fail("Choose a plan.");
    // With a live subscription the change goes through the payment provider, so billing and access stay in step.
    if (ws.provider_subscription_id && ["active", "past_due"].includes(ws.status)) {
      await provider().changePlan(ws.provider_subscription_id, plan, ws.billing_interval, "now");
      await reconcile(wsId);
    } else await run("UPDATE workspaces SET plan_id=? WHERE id=?", [plan.id, wsId]);
    await logSub(wsId, "plan.changed_by_staff", { to: plan.code, by: user.email });
    msg = `Plan changed to ${plan.name}.`;
  } else if (intent === "cancel") {
    if (!ws.provider_subscription_id) throw new Fail("There is no subscription to cancel.");
    await provider().cancel(ws.provider_subscription_id);
    await run("UPDATE workspaces SET cancel_at_period_end=1 WHERE id=?", [wsId]);
    await logSub(wsId, "cancel.scheduled", { by: user.email });
    msg = "Cancellation scheduled for the end of the period.";
  } else if (intent === "reconcile") {
    await reconcile(wsId);
    msg = "Re-read the subscription from the payment provider.";
  } else if (intent === "sim_fail" || intent === "sim_renew") {
    if (providerName() !== "sandbox" || !ws.provider_subscription_id) throw new Fail("Only available for sandbox subscriptions.");
    await sandboxCharge(ws.provider_subscription_id, intent === "sim_renew");
    msg = intent === "sim_renew" ? "Sandbox: renewal payment succeeded." : "Sandbox: renewal payment failed. Grace period started.";
  } else if (intent === "reset_link" || intent === "set_password" || intent === "block_login" || intent === "unblock_login" || intent === "edit_member") {
    // Only the client accounts of people in this client: owner/staff accounts (even with the same email) are never touched from here.
    const email = s(fd, "email").toLowerCase();
    const u = await one("SELECT u.id, u.email, u.password_hash FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.workspace_id=? AND u.email=? AND u.is_platform=0 AND m.status<>'revoked'", [wsId, email]);
    if (!u) throw new Fail("Choose a member of this client.");
    target = String(u.email);
    if (intent === "edit_member") {
      // Blank fields keep what is there. A new email is marked verified: staff changed it on the client's request.
      const name = s(fd, "name").slice(0, 120), to = s(fd, "new_email").toLowerCase(), phone = s(fd, "phone").replace(/[\s()-]/g, "");
      if (phone && !/^\+?\d{8,15}$/.test(phone)) throw new Fail("Enter a valid mobile number, for example +91 98765 43210.");
      if (to && !isEmail(to)) throw new Fail("Enter a valid new email.");
      if (to && to !== u.email && (await one("SELECT id FROM users WHERE email=? AND is_platform=0", [to]))) throw new Fail("Another account already uses that email.");
      await run("UPDATE users SET name=COALESCE(NULLIF(?, ''), name), phone=COALESCE(NULLIF(?, ''), phone), email=COALESCE(NULLIF(?, ''), email), email_verified_at=IF(NULLIF(?, '') IS NULL, email_verified_at, UTC_TIMESTAMP()) WHERE id=?", [name, phone, to, to, u.id]);
      if (to && to !== u.email) {
        await run("DELETE FROM sessions WHERE user_id=?", [u.id]);
        await sendSystem(u.email, "Your sign-in email was changed", `<p>Our team changed the sign-in email of your panel account to <b>${escapeHtml(to)}</b>. If you did not ask for this, reply to this email right away.</p>`).catch(() => {});
      }
      if (to && to !== u.email) meta = { from: u.email, to };
      msg = `Profile of ${to || u.email} updated.`;
    } else if (intent === "reset_link") {
      const token = await issueToken(tokenKinds(false).link, u.email, {}, 24);
      await sendSystem(u.email, "Reset your password", `<p>Our team sent you a link to choose a new password for your panel.</p>${button(`${APP_URL()}${resetLinkPath(false)}${token}`, "Choose a new password")}<p>The link works once and expires in 24 hours.</p>`);
      msg = `Reset link emailed to ${u.email}.`;
    } else if (intent === "set_password") {
      const pw = s(fd, "password");
      const e = passwordProblem(pw);
      if (e) throw new Fail(e);
      if (verifyPassword(pw, u.password_hash)) throw new Fail("This is already their password. Choose a different one.");
      // Signs out all their client sessions, emails them an alert and shows a one-time notice in their panel at next sign-in.
      await savePassword({ id: u.id, email: String(u.email) }, pw, false, "", `Your password was reset by the platform owner on ${fmtDate(new Date(), "Asia/Kolkata", true)}. If you did not ask for this, contact support.`);
      await run("UPDATE users SET disabled=0 WHERE id=?", [u.id]);
      msg = `New password set for ${u.email}. They were signed out everywhere and emailed an alert; share the password with them privately.`;
    } else {
      await run("UPDATE users SET disabled=? WHERE id=?", [intent === "block_login" ? 1 : 0, u.id]);
      if (intent === "block_login") await run("DELETE FROM sessions WHERE user_id=?", [u.id]);
      msg = intent === "block_login" ? `${u.email} can no longer sign in.` : `${u.email} can sign in again.`;
    }
  } else if (intent === "signout_all") {
    const r = await run("DELETE s FROM sessions s JOIN memberships m ON m.user_id=s.user_id JOIN users u ON u.id=s.user_id WHERE m.workspace_id=? AND u.is_platform=0", [wsId]);
    msg = `Signed out ${r.affectedRows} session${r.affectedRows === 1 ? "" : "s"}.`;
  } else if (intent === "transfer_owner") {
    const email = s(fd, "email").toLowerCase();
    const m = await one("SELECT m.id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND u.email=? AND u.is_platform=0 AND m.status='active'", [wsId, email]);
    if (!m) throw new Fail("That person is not an active member of this client. Invite them first.");
    // Both or neither: a failure between them must not leave the client without an owner.
    await tx(async (c) => {
      await run("UPDATE memberships SET role='admin' WHERE workspace_id=? AND role='owner'", [wsId], c);
      await run("UPDATE memberships SET role='owner', group_id=NULL WHERE id=?", [m.id], c);
    });
    msg = `${email} is now the owner. The previous owner became an admin.`;
  } else if (intent === "rename") {
    const name = s(fd, "name").slice(0, 120), slug = slugify(s(fd, "slug"));
    if (!name) throw new Fail("Enter your business name.");
    if (!slug || slug.length < 3) throw new Fail("The address needs at least 3 letters or numbers.");
    if (RESERVED_SLUGS.has(slug)) throw new Fail("That address is used by the site itself. Pick another.");
    // Business logo: the same upload/link/remove field and storage as the client's own Settings.
    const { saveImage, imageRef } = await import("@/lib/assets");
    const logo = (await saveImage(fd.get("logo_file"), wsId)) ?? (fd.get("logo_clear") ? "" : imageRef(s(fd, "logo")));
    if (logo === null) throw new Fail("The logo must be an uploaded image or an https:// link.");
    try { await run("UPDATE workspaces SET name=?, slug=? WHERE id=?", [name, slug, wsId]); } catch (e) { if (isDup(e)) throw new Fail("Another client already uses that address."); throw e; }
    await updateWsJson(wsId, "brand", (cur) => ({ ...cur, logo })); // only the logo changes; the client's own brand settings stay
    msg = `Saved. The panel is now at /${slug}.`;
  } else if (intent === "mark_paid") {
    // Payment received outside the gateway (UPI, bank transfer, cash): full access for the months paid, and an invoice record.
    const plan = await one("SELECT * FROM plans WHERE id=?", [n(fd, "plan_id")]);
    const months = Math.min(36, Math.max(1, n(fd, "months") ?? 1)), amount = Math.max(0, Math.round(n(fd, "amount") ?? 0));
    if (!plan) throw new Fail("Choose a plan.");
    await run(`UPDATE workspaces SET status='active', plan_id=?, current_period_end=DATE_ADD(GREATEST(COALESCE(current_period_end, UTC_TIMESTAMP()), UTC_TIMESTAMP()), INTERVAL ? MONTH),
      trial_ends_at=NULL, grace_ends_at=NULL, cancel_at_period_end=1 WHERE id=?`, [plan.id, months, wsId]);
    if (amount > 0) await run("INSERT INTO invoices (workspace_id, provider_invoice_id, amount, currency, status, description, paid_at) VALUES (?,?,?,?, 'paid', ?, UTC_TIMESTAMP())",
      [wsId, `manual_${randomToken(8)}`, amount, plan.currency ?? "INR", `${plan.name} · ${months} month${months > 1 ? "s" : ""} (paid offline)`.slice(0, 190)]);
    await logSub(wsId, "manual.payment", { plan: plan.code, months, amount, by: user.email });
    msg = `${plan.name} active for ${months} more month${months > 1 ? "s" : ""}.`;
  } else if (intent === "bonus_emails") {
    throw new Fail("Monthly email credits are no longer used. The client controls daily quota and sending hours in Email settings.");
  } else if (intent === "note") {
    await setSetting(`client_note:${wsId}`, { text: s(fd, "note").slice(0, 4000), by: user.email, at: new Date().toISOString() });
    msg = "Note saved.";
  } else if (intent === "email_owner") {
    const subject = s(fd, "subject").slice(0, 150), body = s(fd, "message").slice(0, 5000);
    if (!subject || !body) throw new Fail("Write a subject and a message.");
    const owners = await q("SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.role IN ('owner','admin') AND m.status='active'", [wsId]);
    if (!owners.length) throw new Fail("This client has no active owner or admin.");
    for (const o of owners) await sendSystem(String(o.email), subject, `<p>${escapeHtml(body).replace(/\n/g, "<br>")}</p>`);
    msg = `Sent to ${owners.length} owner${owners.length > 1 ? "s and admins" : ""}.`;
  } else if (intent === "delete") {
    if (s(fd, "confirm") !== ws.slug) throw new Fail(`Type ${ws.slug} to confirm.`);
    if (ws.provider_subscription_id && ["active", "past_due", "trialing"].includes(ws.status)) await provider().cancel(ws.provider_subscription_id).catch(() => {});
    await audit({ actor: user.id, type: "platform", ws: wsId, action: "client.delete", reason, meta: { name: ws.name, slug: ws.slug } });
    // Everything the client owns goes. Invoices and the audit trail stay as financial and legal records.
    await tx(async (c) => {
      for (const t of ["lead_activities", "offer_claims", "scholarship_applications", "enrollments", "messages", "workflow_runs", "workflows", "campaigns", "templates", "pages", "offers",
        "segments", "imports", "suppressions", "leads", "batches", "courses", "inbound_events", "ad_spend", "assets", "jobs", "usage_counters", "support_sessions", "checkout_sessions",
        "sandbox_subscriptions", "subscription_events", "memberships", "permission_groups", "email_send_days", "email_engine_state", "intent_signals", "call_logs"]) await c.query(`DELETE FROM ${t} WHERE workspace_id=?`, [wsId]);
      await c.query("DELETE FROM settings WHERE k IN (?, ?)", [`gads:${wsId}`, `client_note:${wsId}`]);
      await c.query("DELETE FROM workspaces WHERE id=?", [wsId]);
    });
    bumpAuth(wsId); // deleted: nobody keeps a cached way in
    redirect("/admin/clients?deleted=1");
  } else throw new Fail("Unknown action.");
  // Suspend, reactivate, plan/status changes, owner transfer and rename all change what the cached access decision holds.
  bumpAuth(wsId);
  await audit({ actor: user.id, type: "platform", ws: wsId, action: `client.${intent}`, target, reason, meta });
  revalidatePath(`/admin/clients/${wsId}`);
  return { ok: msg };
});

export const onboardClient = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("clients.manage");
  const name = s(fd, "name").slice(0, 120), email = s(fd, "email").toLowerCase(), planId = n(fd, "plan_id"), days = Math.min(90, Math.max(0, n(fd, "trial_days") ?? 14));
  if (!name) throw new Fail("Enter your business name.");
  if (!isEmail(email)) throw new Fail("Enter the owner's email address.");
  if (!(await one("SELECT id FROM plans WHERE id=?", [planId]))) throw new Fail("Choose a plan.");
  let slug = slugify(name) || "institute";
  if (RESERVED_SLUGS.has(slug)) slug = `${slug}-institute`;
  if (await one("SELECT id FROM workspaces WHERE slug=?", [slug])) slug = `${slug.slice(0, 50)}-${randomToken(2)}`;
  const ws = await run("INSERT INTO workspaces (name, slug, sender, plan_id, status, trial_ends_at) VALUES (?,?,?,?,?, IF(?>0, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY), NULL))", [name, slug, JSON.stringify({ from_name: name }), planId, days > 0 ? "trialing" : "pending", days, days]);
  const owner = await one("SELECT id FROM users WHERE email=? AND is_platform=0", [email]); // the client account, never a staff account
  const m = await run("INSERT INTO memberships (workspace_id, user_id, invited_email, role, status) VALUES (?,?,?, 'owner', 'invited')", [ws.insertId, owner?.id ?? null, email]);
  const token = await issueToken("invite", email, { membershipId: m.insertId, slug, wsName: name, role: "owner" }, 24 * 7);
  await sendSystem(email, `Your ${name} workspace is ready`, `<p>A workspace for <b>${escapeHtml(name)}</b> has been set up for you.</p>${button(`${APP_URL()}/invite/${token}`, "Accept and sign in")}<p>This invitation expires in 7 days.</p>`);
  if (days > 0) await logSub(ws.insertId, "trial.started", { days, by: user.email });
  await audit({ actor: user.id, type: "platform", ws: ws.insertId, action: "client.onboarded", target: email, reason: s(fd, "reason").slice(0, 250) || "Manual onboarding" });
  redirect(`/admin/clients/${ws.insertId}`);
});

// ---------------------------------------------------------------- catalog
export const savePlan = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("plans.manage");
  const id = n(fd, "id"), code = slugify(s(fd, "code")), name = s(fd, "name").slice(0, 80);
  if (!code || !name) throw new Fail("Enter a code and a name.");
  const num = (k: string) => Math.max(0, n(fd, k) ?? 0);
  const limits = JSON.stringify({ unlimited: fd.get("unlimited") === "on", contacts: num("contacts"), seats: num("seats"), sends: 1_000_000_000, pages: num("pages"), workflows: num("workflows"), storage: num("storage") || 1024 });
  const features = JSON.stringify(s(fd, "features").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 12));
  const vals = [name, s(fd, "description").slice(0, 250), s(fd, "currency").toUpperCase().slice(0, 3) || "INR", num("price_monthly"), num("price_annual"), num("trial_days"), limits, features, fd.get("is_public") === "on" ? 1 : 0, fd.get("active") === "on" ? 1 : 0, num("sort"), num("price_lifetime")];
  try {
    if (id) {
      const old = await one("SELECT price_monthly, price_annual, currency FROM plans WHERE id=?", [id]);
      // A price change needs a new provider-side plan; existing subscribers stay on the price they signed up at.
      const repriced = old && (old.price_monthly !== vals[3] || old.price_annual !== vals[4] || old.currency !== vals[2]);
      await run(`UPDATE plans SET name=?, description=?, currency=?, price_monthly=?, price_annual=?, trial_days=?, limits=?, features=?, is_public=?, active=?, sort=?, price_lifetime=?${repriced ? ", provider_plan_monthly=NULL, provider_plan_annual=NULL" : ""} WHERE id=?`, [...vals, id]);
    } else await run("INSERT INTO plans (name, description, currency, price_monthly, price_annual, trial_days, limits, features, is_public, active, sort, price_lifetime, code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", [...vals, code]);
  } catch (e) {
    if (isDup(e)) throw new Fail("A plan with that code already exists.");
    throw e;
  }
  await audit({ actor: user.id, type: "platform", action: "plan.saved", target: code });
  revalidatePath("/admin/plans");
});

export const saveCoupon = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("billing.manage");
  const id = n(fd, "id"), code = s(fd, "code").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
  const pct = Math.min(100, Math.max(0, n(fd, "percent_off") ?? 0)), amt = Math.max(0, n(fd, "amount_off") ?? 0);
  if (!code) throw new Fail("Enter a coupon code.");
  if (!pct && !amt) throw new Fail("Enter a percentage or an amount off.");
  const vals = [pct, amt, n(fd, "max_redemptions"), d(fd, "expires_at"), fd.get("active") === "on" ? 1 : 0, s(fd, "provider_offer_id").slice(0, 80) || null];
  try {
    if (id) await run("UPDATE saas_coupons SET percent_off=?, amount_off=?, max_redemptions=?, expires_at=?, active=?, provider_offer_id=? WHERE id=?", [...vals, id]);
    else await run("INSERT INTO saas_coupons (percent_off, amount_off, max_redemptions, expires_at, active, provider_offer_id, code) VALUES (?,?,?,?,?,?,?)", [...vals, code]);
  } catch (e) {
    if (isDup(e)) throw new Fail("That coupon code already exists.");
    throw e;
  }
  await audit({ actor: user.id, type: "platform", action: "coupon.saved", target: code });
  revalidatePath("/admin/coupons");
});

// ---------------------------------------------------------------- site, demo requests, staff
export const setDemoStatus = act(async (_p: Result, fd: FormData) => {
  await adminCtx("site.manage");
  const status = s(fd, "status");
  if (!["new", "contacted", "closed"].includes(status)) throw new Fail("Unknown status.");
  await run("UPDATE demo_requests SET status=? WHERE id=?", [status, n(fd, "id")]);
  revalidatePath("/admin/demo-requests");
});

export const saveSite = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("site.manage");
  const og = s(fd, "ogImage");
  if (og && !/^https:\/\/\S+$/.test(og)) throw new Fail("Social image must be an https:// link.");
  await setSetting("seo", { title: s(fd, "title").slice(0, 70), description: s(fd, "description").slice(0, 200), ogImage: og });
  await setSetting("grace_days", Math.min(30, Math.max(0, n(fd, "grace_days") ?? 5)));
  await audit({ actor: user.id, type: "platform", action: "site.settings_saved" });
  revalidatePath("/", "layout");
});

/** Platform brand for the owner panel and public site: name, logo, icon and company details. */
export const saveBrand = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("site.manage");
  const { saveImage, imageRef } = await import("@/lib/assets");
  const logo = (await saveImage(fd.get("logo_file"), null)) ?? (fd.get("logo_clear") ? "" : imageRef(s(fd, "logo")));
  const icon = (await saveImage(fd.get("icon_file"), null)) ?? (fd.get("icon_clear") ? "" : imageRef(s(fd, "icon")));
  if (logo === null || icon === null) throw new Fail("Logo and icon must be uploaded images or https:// links.");
  const email = s(fd, "email").toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Fail("Enter a valid support email.");
  await setSetting("brand", { name: s(fd, "name").slice(0, 60), logo, icon, company: s(fd, "company").slice(0, 120), email, phone: s(fd, "phone").slice(0, 30), address: s(fd, "address").slice(0, 300), website: s(fd, "website").slice(0, 200), profiles: s(fd, "profiles").split(/\s+/).filter((u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } }).slice(0, 12).join("\n").slice(0, 1200) });
  await audit({ actor: user.id, type: "platform", action: "site.brand_saved" });
  revalidatePath("/", "layout");
  return { ok: "Brand saved" };
});

export const saveStaff = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("staff.manage");
  const id = n(fd, "id"), intent = s(fd, "intent");
  const perms = ALL_PLATFORM.filter((p) => fd.get(`perm:${p}`) === "on");
  if (id) {
    const target = await one("SELECT id, email FROM users WHERE id=? AND is_platform=1", [id]);
    if (!target) throw new Fail("Staff member not found.");
    if (id === user.id && (intent === "disable" || !perms.includes("staff.manage"))) throw new Fail("You cannot remove your own staff-management access.");
    if (intent === "disable" || intent === "enable") {
      await run("UPDATE users SET disabled=? WHERE id=?", [intent === "disable" ? 1 : 0, id]);
      if (intent === "disable") await run("DELETE FROM sessions WHERE user_id=?", [id]); // immediate
    } else if (intent === "reset_mfa") {
      await run("UPDATE users SET totp_secret=NULL, totp_enabled=0 WHERE id=?", [id]);
      await run("DELETE FROM sessions WHERE user_id=?", [id]);
    } else if (intent === "remove") {
      if (id === user.id) throw new Fail("You cannot remove your own account.");
      await removeStaff({ id, email: String(target.email) });
    } else await run("UPDATE users SET platform_perms=? WHERE id=?", [JSON.stringify(perms), id]);
    await audit({ actor: user.id, type: "platform", action: `staff.${intent || "permissions_changed"}`, target: target.email, meta: { perms } });
  } else {
    const email = s(fd, "email").toLowerCase(), name = s(fd, "name").slice(0, 120);
    if (!isEmail(email) || !name) throw new Fail("Enter a name and a valid email.");
    // Staff accounts are separate from client logins: the same email may also have a client account with its own password.
    if (await one("SELECT id FROM users WHERE email=? AND is_platform=1", [email])) throw new Fail("A staff account with that email already exists.");
    // No usable password is set: the new staff member chooses one through the reset link, then enrols MFA on first sign-in.
    await run("INSERT INTO users (email, name, password_hash, email_verified_at, is_platform, platform_perms) VALUES (?,?,?, UTC_TIMESTAMP(), 1, ?)", [email, name, hashPassword(randomToken(24)), JSON.stringify(perms)]);
    const token = await issueToken(tokenKinds(true).link, email, { invite: true }, 48);
    await sendSystem(email, "Your staff account", `<p>${escapeHtml(user.name)} created a platform staff account for you.</p>${button(`${APP_URL()}${resetLinkPath(true)}${token}`, "Set your password")}<p>Staff sign in at ${APP_URL()}/cmsone (not the client login page). After your password you confirm with a code from your email or an authenticator app.</p>`);
    await audit({ actor: user.id, type: "platform", action: "staff.created", target: email, meta: { perms } });
  }
  revalidatePath("/admin/staff");
  return { ok: intent === "remove" ? "Removed from staff" : id ? "Saved" : "Staff account created. A set-password link was emailed." };
});

/** The owner's Google Ads API login (free): one OAuth client and one developer token, so every business connects with "Continue with Google". */
export const saveGoogleApp = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("site.manage");
  const cur = await getSetting<{ clientId?: string; clientSecret?: string; developerToken?: string }>("google_ads_app", {});
  if (fd.get("clear")) { await setSetting("google_ads_app", {}); await audit({ actor: user.id, type: "platform", action: "site.google_app_removed" }); revalidatePath("/admin/settings"); return { ok: "Google login removed." }; }
  const clientId = s(fd, "clientId"), secret = s(fd, "clientSecret"), dev = s(fd, "developerToken"), login = s(fd, "loginCustomerId").replace(/\D/g, ""), version = s(fd, "version").toLowerCase();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Fail("The Client ID ends with .apps.googleusercontent.com. Copy it from Google Cloud → Credentials.");
  if (!secret && !cur.clientSecret) throw new Fail("Enter the Client secret.");
  if (!dev && !cur.developerToken) throw new Fail("Enter the developer token from Google Ads → Admin → API Center.");
  if (version && !/^v\d{2}$/.test(version)) throw new Fail("The API version looks like v22.");
  const { encrypt } = await import("@/lib/mail");
  await setSetting("google_ads_app", { clientId, clientSecret: secret ? encrypt(secret) : cur.clientSecret, developerToken: dev ? encrypt(dev) : cur.developerToken, loginCustomerId: login, version });
  await audit({ actor: user.id, type: "platform", action: "site.google_app_saved", target: clientId });
  revalidatePath("/admin/settings");
  return { ok: "Saved. Businesses now see Continue with Google on their Google Ads page." };
});

/** The owner's Meta app, so every institute can connect Meta Ads with "Continue with Facebook". */
export const saveMetaApp = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("site.manage");
  const id = s(fd, "id").replace(/\D/g, ""), secret = s(fd, "secret"), config = s(fd, "config").replace(/\D/g, "");
  const cur = await getSetting<{ id?: string; secret?: string; config?: string }>("meta_app", {});
  if (fd.get("clear")) { await setSetting("meta_app", {}); await audit({ actor: user.id, type: "platform", action: "site.meta_app_removed" }); revalidatePath("/admin/settings"); return { ok: "Facebook login removed." }; }
  if (!id) throw new Fail("Enter the App ID from your Meta app's Basic settings.");
  if (!secret && !cur.secret) throw new Fail("Enter the App secret.");
  if (secret && !/^[0-9a-f]{32}$/i.test(secret)) throw new Fail("The App secret is 32 letters and numbers. Press Show next to it in Meta and copy it again.");
  const { encrypt } = await import("@/lib/mail");
  await setSetting("meta_app", { id, secret: secret ? encrypt(secret) : cur.secret, config });
  await audit({ actor: user.id, type: "platform", action: "site.meta_app_saved", target: id });
  revalidatePath("/admin/settings");
  return { ok: "Saved. Institutes now see Continue with Facebook on their Ads page." };
});

/** Admin → Email layouts: replace one Soft Pastel layout's code or the shared CSS for every client's designer, or put the built-in code back. */
export const saveEmailLayouts = act(async (_p: Result, fd: FormData) => {
  const { user } = await adminCtx("site.manage");
  const { LAYOUT_CODE } = await import("@/lib/pastel");
  const cur = await getSetting<{ css?: string; layouts?: Record<string, string> }>("email_layouts", {});
  const n = Math.round(Number(s(fd, "layout")) || 0), intent = s(fd, "intent");
  const clean = (v: string) => v.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+\s*=/gi, " data-x=").slice(0, 60000);
  const layouts = { ...(cur.layouts ?? {}) };
  if (intent === "reset_css") cur.css = "";
  else if (intent === "reset") { if (!LAYOUT_CODE[n - 1]) throw new Fail("Pick a layout."); delete layouts[String(n)]; }
  else if (intent === "css") cur.css = clean(s(fd, "css")).replace(/<\/?style[^>]*>/gi, "");
  else {
    if (!LAYOUT_CODE[n - 1]) throw new Fail("Pick a layout.");
    const code = clean(s(fd, "code"));
    if (!code.trim()) throw new Fail("The layout code is empty. Use Reset to go back to the built-in layout.");
    layouts[String(n)] = code;
  }
  await setSetting("email_layouts", { css: cur.css ?? "", layouts });
  await audit({ actor: user.id, type: "platform", action: "email_layouts.saved", target: intent || `layout ${n}` });
  revalidatePath("/", "layout");
  return { ok: intent?.startsWith("reset") ? "Built-in code is back." : "Saved. New and re-saved designer emails use it." };
});
