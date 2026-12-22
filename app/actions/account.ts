"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { resolveTxt } from "node:dns/promises";
import { one, pj, run, updateWsJson, type Row } from "@/lib/db";
import { act, audit, bumpAuth, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { APP_URL, logSub, provider, reconcile, startLifetimeCheckout, startSubscriptionCheckout, startTrial, withLimit } from "@/lib/billing";
import { button, canSend, decrypt, encrypt, mailConnection, sendSystem } from "@/lib/mail";
import { issueToken } from "@/lib/tokens";
import { PERMS, ROLES } from "@/lib/perm";
import { escapeHtml, isEmail, randomToken } from "@/lib/pure";
import { HALF_LIFE_MAX, parseWeights, SIGNAL_KINDS, WEIGHT_MAX } from "@/lib/intent";
import { defaultPage, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { cleanDomain, domainLive, domainPointsHere, forgetHost, mainHost } from "@/lib/host";
import { platformBrand } from "@/lib/db";

// ---------------------------------------------------------------- team
async function assertRole(ctx: { role: string; ws: Row }, role: string, groupId: number | null) {
  if (!ROLES[role]) throw new Fail("Choose a role.");
  if (role === "owner" && ctx.role !== "owner") throw new Fail("Only an owner can make someone else an owner.");
  if (role === "custom" && !(await one("SELECT id FROM permission_groups WHERE id=? AND workspace_id=?", [groupId, ctx.ws.id]))) throw new Fail("Choose a permission group for the custom role.");
}
const lastOwner = async (wsId: number, membershipId: number) =>
  !(await one("SELECT id FROM memberships WHERE workspace_id=? AND role='owner' AND status='active' AND id<>?", [wsId, membershipId]));

export const inviteMember = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "team.manage", "team.invite");
  const email = s(fd, "email").toLowerCase(), role = s(fd, "role"), groupId = role === "custom" ? n(fd, "group_id") : null;
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  await assertRole(ctx, role, groupId);
  const user = await one("SELECT id FROM users WHERE email=? AND is_platform=0", [email]); // members are always client accounts
  const existing = await one("SELECT id, status FROM memberships WHERE workspace_id=? AND status IN ('active','invited') AND (invited_email=? OR user_id=?)", [ctx.ws.id, email, user?.id ?? 0]);
  if (existing?.status === "active") throw new Fail("This person is already a member.");
  // A failed email leaves the seat reserved. Reuse it so the owner can retry the invitation.
  const id = existing ? Number(existing.id) : await withLimit(ctx.ws.id, "seats", 1, async (c) => {
    // A revoked membership for the same user is reused, because (workspace, user) is unique.
    await c.query("DELETE FROM memberships WHERE workspace_id=? AND status='revoked' AND (invited_email=? OR user_id=?)", [ctx.ws.id, email, user?.id ?? 0]);
    return (await run("INSERT INTO memberships (workspace_id, user_id, invited_email, role, group_id, status) VALUES (?,?,?,?,?, 'invited')", [ctx.ws.id, user?.id ?? null, email, role, groupId], c)).insertId;
  });
  if (existing) {
    await run("UPDATE memberships SET role=?, group_id=? WHERE id=? AND workspace_id=? AND status='invited'", [role, groupId, id, ctx.ws.id]);
    if (!(await one("SELECT id FROM memberships WHERE id=? AND workspace_id=? AND status='invited'", [id, ctx.ws.id]))) throw new Fail("This invitation is no longer pending.");
  }
  const token = await issueToken("invite", email, { membershipId: id, slug, wsName: ctx.ws.name, role }, 24 * 7);
  await sendSystem(email, `You are invited to ${ctx.ws.name}`, `<p>${escapeHtml(ctx.user.name)} invited you to join <b>${escapeHtml(ctx.ws.name)}</b> as ${ROLES[role].label}.</p>${button(`${APP_URL()}/invite/${token}`, "Accept invitation")}<p>This invitation expires in 7 days.</p>`);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "team.invited", target: email, meta: { role } });
  revalidatePath(`/w/${slug}/team`);
  return { ok: `Invitation sent to ${email}. It expires in 7 days.` };
});

export const updateMember = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "team.manage", "team.update");
  const id = n(fd, "id")!, intent = s(fd, "intent");
  const m = await one("SELECT * FROM memberships WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  if (!m) throw new Fail("Member not found.");
  if (m.role === "owner" && ctx.role !== "owner") throw new Fail("Only an owner can change another owner.");
  if (intent === "remove") {
    if (m.role === "owner" && m.status === "active" && (await lastOwner(ctx.ws.id, id))) throw new Fail("A workspace needs at least one owner.");
    // Access is checked against this row on every request, so the change is immediate. Pending invites die with it.
    await run("UPDATE memberships SET status='revoked' WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
    bumpAuth(ctx.ws.id); // the removed member's cached access goes now, not in 15 s
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: m.status === "invited" ? "team.invite_revoked" : "team.removed", target: m.invited_email ?? `user:${m.user_id}` });
    revalidatePath(`/w/${slug}/team`);
    return { ok: m.status === "invited" ? "Invitation withdrawn" : "Access removed immediately" };
  }
  const role = s(fd, "role"), groupId = role === "custom" ? n(fd, "group_id") : null;
  await assertRole(ctx, role, groupId);
  if (m.role === "owner" && role !== "owner" && (await lastOwner(ctx.ws.id, id))) throw new Fail("A workspace needs at least one owner.");
  await run("UPDATE memberships SET role=?, group_id=? WHERE id=? AND workspace_id=?", [role, groupId, id, ctx.ws.id]);
  bumpAuth(ctx.ws.id); // new role applies on the member's next click
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "team.role_changed", target: m.invited_email ?? `user:${m.user_id}`, meta: { from: m.role, to: role } });
  revalidatePath(`/w/${slug}/team`);
  return { ok: "Role updated" };
});

export const saveGroup = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "team.manage", "team.group");
  const id = n(fd, "id"), name = s(fd, "name").slice(0, 80);
  if (s(fd, "intent") === "delete") {
    if (await one("SELECT id FROM memberships WHERE group_id=? AND workspace_id=? AND status<>'revoked'", [id, ctx.ws.id])) throw new Fail("Move members out of this group before deleting it.");
    await run("DELETE FROM permission_groups WHERE id=? AND workspace_id=?", [id, ctx.ws.id]);
  } else {
    if (!name) throw new Fail("Name the group.");
    const perms = Object.keys(PERMS).filter((p) => fd.get(`perm:${p}`) === "on" && (p !== "billing.manage" || ctx.role === "owner"));
    if (id) await run("UPDATE permission_groups SET name=?, permissions=? WHERE id=? AND workspace_id=?", [name, JSON.stringify(perms), id, ctx.ws.id]);
    else await run("INSERT INTO permission_groups (workspace_id, name, permissions) VALUES (?,?,?)", [ctx.ws.id, name, JSON.stringify(perms)]);
  }
  bumpAuth(ctx.ws.id); // group permissions are part of the cached access
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "team.group_saved", target: name || `group:${id}` });
  revalidatePath(`/w/${slug}/team`);
});

// ---------------------------------------------------------------- billing (allowed while read-only: this is how a workspace recovers)
const RO = { allowReadonly: true };
export const choosePlan = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "billing.manage", "billing.checkout", RO);
  const planId = n(fd, "plan_id")!, interval = s(fd, "interval"), intent = s(fd, "intent");
  if (intent === "trial") {
    await startTrial(ctx.ws, planId);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "billing.trial_started" });
    redirect(`/${slug}/onboarding`);
  }
  if (interval === "lifetime") redirect(await startLifetimeCheckout(ctx.ws, planId, s(fd, "coupon")));
  if (ctx.ws.billing_interval === "lifetime" && ctx.ws.status === "active") throw new Fail("This workspace has the Unlimited Use plan, so it does not need a subscription.");
  const live = ctx.ws.provider_subscription_id && ["active", "past_due"].includes(ctx.ws.status);
  if (live) {
    // Existing subscription: change it at the provider instead of opening a second one.
    const [cur, next] = [await one("SELECT * FROM plans WHERE id=?", [ctx.ws.plan_id]), await one("SELECT * FROM plans WHERE id=? AND active=1", [planId])];
    if (!next) throw new Fail("That plan is not available.");
    const price = (p: Row, iv: string) => (iv === "annual" ? p.price_annual / 12 : p.price_monthly);
    const upgrade = price(next, interval) >= price(cur!, ctx.ws.billing_interval);
    await provider().changePlan(ctx.ws.provider_subscription_id, next, interval === "annual" ? "annual" : "monthly", upgrade ? "now" : "cycle_end");
    if (upgrade) await reconcile(ctx.ws.id);
    else await run("UPDATE workspaces SET pending_plan_id=? WHERE id=?", [next.id, ctx.ws.id]);
    await logSub(ctx.ws.id, upgrade ? "plan.upgraded" : "plan.downgrade_scheduled", { from: cur?.code, to: next.code, interval });
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "billing.plan_changed", meta: { to: next.code, when: upgrade ? "now" : "period_end" } });
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: upgrade ? `You are now on ${next.name}.` : `Your plan changes to ${next.name} at the end of the current period. Nothing is deleted; limits apply to new items only.` };
  }
  redirect(await startSubscriptionCheckout(ctx.ws, planId, interval, s(fd, "coupon")));
});

export const subscriptionAction = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "billing.manage", "billing.subscription", RO);
  const ref = ctx.ws.provider_subscription_id, intent = s(fd, "intent");
  if (!ref) throw new Fail("There is no active subscription.");
  if (intent === "cancel") {
    await provider().cancel(ref);
    await run("UPDATE workspaces SET cancel_at_period_end=1, pending_plan_id=NULL WHERE id=?", [ctx.ws.id]);
    await logSub(ctx.ws.id, "cancel.scheduled", { at: ctx.ws.current_period_end });
  } else if (intent === "resume") {
    await provider().resume(ref);
    await run("UPDATE workspaces SET cancel_at_period_end=0 WHERE id=?", [ctx.ws.id]);
    await logSub(ctx.ws.id, "cancel.reversed");
  } else if (intent === "payment") {
    const token = randomToken(24);
    const plan = await one("SELECT * FROM plans WHERE id=?", [ctx.ws.plan_id]);
    const url = await provider().manageUrl(ref, token);
    // The recovery page is a checkout session too, so the return page and resume link work the same way.
    await run("INSERT INTO checkout_sessions (token, kind, workspace_id, plan_id, billing_interval, amount, currency, provider_ref, url) VALUES (?, 'saas', ?,?,?,?,?,?,?)", [token, ctx.ws.id, ctx.ws.plan_id, ctx.ws.billing_interval, ctx.ws.billing_interval === "annual" ? plan?.price_annual : plan?.price_monthly, plan?.currency ?? "INR", ref, url]);
    redirect(url);
  }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `billing.${intent}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: intent === "cancel" ? "Cancellation scheduled. You keep full access until the period ends." : "Your subscription will continue." };
});

// ---------------------------------------------------------------- settings
/** Points of the lead score. Every student's score is worked out again in the background. */
export const saveScoring = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.scoring");
  if (s(fd, "intent") === "reset") {
    await run("UPDATE workspaces SET scoring=NULL WHERE id=?", [ctx.ws.id]);
  } else {
    const raw: Record<string, number> = {};
    for (const k of SIGNAL_KINDS) {
      const v = n(fd, k);
      if (v === null || v < 0 || v > WEIGHT_MAX) throw new Fail(`Each weight must be from 0 to ${WEIGHT_MAX} (decimals are rounded).`);
      raw[k] = v;
    }
    const hl = n(fd, "halfLifeDays");
    if (hl === null || hl < 1 || hl > HALF_LIFE_MAX) throw new Fail(`Half-life must be from 1 to ${HALF_LIFE_MAX} days.`);
    raw.halfLifeDays = hl;
    await run("UPDATE workspaces SET scoring=? WHERE id=?", [JSON.stringify(parseWeights(raw)), ctx.ws.id]);
  }
  await (await import("@/lib/scores")).queueRebuild(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "settings.scoring_saved" });
  revalidatePath(`/w/${slug}/settings`);
  return { ok: "Saved. Scores are being updated; this takes a minute or two." };
});

export const saveSettings = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.save");
  const name = s(fd, "name").slice(0, 120), tz = s(fd, "timezone"), color = s(fd, "color");
  if (!name) throw new Fail("Enter your business name.");
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new Fail("Choose a valid timezone."); }
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Fail("Choose a brand colour.");
  const { saveImage, imageRef } = await import("@/lib/assets");
  const logo = (await saveImage(fd.get("logo_file"), ctx.ws.id)) ?? (fd.get("logo_clear") ? "" : imageRef(s(fd, "logo")));
  const icon = (await saveImage(fd.get("icon_file"), ctx.ws.id)) ?? (fd.get("icon_clear") ? "" : imageRef(s(fd, "icon")));
  if (logo === null || icon === null) throw new Fail("Logo and icon must be uploaded images or https:// links.");
  const email = s(fd, "email").toLowerCase(), website = s(fd, "website");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Fail("Enter a valid support email.");
  if (website && !/^https?:\/\/\S+$/.test(website)) throw new Fail("Website must start with https://");
  const brand = { color, logo, icon, tagline: s(fd, "tagline").slice(0, 120), phone: s(fd, "phone").slice(0, 30), email: email.slice(0, 190), website: website.slice(0, 200), address: s(fd, "address").slice(0, 300), about: s(fd, "about").slice(0, 600) };
  await updateWsJson(ctx.ws.id, "brand", (cur) => ({ ...cur, ...brand })); // the email design and footer saved beside it stay
  await run("UPDATE workspaces SET name=?, timezone=?, onboarding_step=GREATEST(onboarding_step, 1) WHERE id=?", [name, tz, ctx.ws.id]);
  await (await import("@/lib/sending-engine")).refreshSendingEngine(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "settings.branding_saved" });
  revalidatePath(`/w/${slug}`, "layout");
});

export const saveSender = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.sender");
  const prev = ctx.sender, fromEmail = s(fd, "from_email").toLowerCase(), replyTo = s(fd, "reply_to").toLowerCase();
  if (fromEmail && !isEmail(fromEmail)) throw new Fail("Sender email is not valid.");
  if (replyTo && !isEmail(replyTo)) throw new Fail("Reply-to email is not valid.");
  const pass = s(fd, "smtp_pass");
  const next: Row = {
    from_name: s(fd, "from_name").slice(0, 80) || ctx.ws.name, from_email: fromEmail, reply_to: replyTo,
    smtp_host: s(fd, "smtp_host").slice(0, 120), smtp_port: n(fd, "smtp_port") ?? 465, smtp_user: s(fd, "smtp_user").slice(0, 190),
    smtp_pass: pass ? encrypt(pass) : prev.smtp_pass ?? "", // stored encrypted, never shown again
    ...(prev.platform_ok ? { platform_ok: true } : {}), // set by the platform owner, not editable here
    verified: prev.from_email === fromEmail ? prev.verified : false, checks: prev.from_email === fromEmail ? prev.checks : undefined,
  };
  if (fd.get("clear_smtp") === "on") Object.assign(next, { smtp_host: "", smtp_user: "", smtp_pass: "" });
  // The saved password is only ever sent to the server it was typed for: a new host, username or port needs it typed again.
  if (next.smtp_host && !pass && prev.smtp_pass && (next.smtp_host !== prev.smtp_host || next.smtp_user !== prev.smtp_user || Number(next.smtp_port) !== Number(prev.smtp_port))) throw new Fail("You changed the mail server, username or port: type the mailbox password again.");
  // Log in to the mailbox once before saving, so a wrong host, port or password shows now instead of as failed emails later.
  if (next.smtp_host && next.smtp_user && next.smtp_pass && (pass || next.smtp_host !== prev.smtp_host || next.smtp_user !== prev.smtp_user || next.smtp_port !== prev.smtp_port)) {
    const port = Number(next.smtp_port) || 465;
    const { assertPublicMailHost, SMTP_PORTS } = await import("@/lib/net-guard");
    if (!SMTP_PORTS.includes(port)) throw new Fail(`Use a mail port: ${SMTP_PORTS.join(", ")}. Hostinger uses 465.`);
    await assertPublicMailHost(String(next.smtp_host)).catch((e: Error) => { throw new Fail(e.message); });
    const t = (await import("nodemailer")).default.createTransport({ host: next.smtp_host, port, secure: port === 465, auth: { user: next.smtp_user, pass: pass || decrypt(String(prev.smtp_pass)) }, connectionTimeout: 15_000, greetingTimeout: 15_000 });
    try { await t.verify(); } catch (e) {
      const m = String((e as Error)?.message ?? e);
      throw new Fail(/auth|535|credentials|password/i.test(m) ? `The mailbox refused the username or password. Use the full email address as username and that mailbox's password. (${m.slice(0, 120)})` : `Could not reach ${next.smtp_host} on port ${port}. Check the host and port. (${m.slice(0, 120)})`);
    } finally { t.close(); }
  }
  // Only the form's keys change; platform_ok (set by the platform owner) and anything else saved since stay as they are.
  await updateWsJson(ctx.ws.id, "sender", (cur) => ({ ...cur, ...next, platform_ok: cur.platform_ok }));
  await run("UPDATE workspaces SET onboarding_step=GREATEST(onboarding_step, 3) WHERE id=?", [ctx.ws.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "settings.sender_saved", meta: { from: fromEmail, ownSmtp: !!next.smtp_host } });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Sender saved" };
});

/**
 * Bounce reader (Integrations → Email sending): reads "could not be delivered" notices from the business's own mailbox, marks those emails
 * as not delivered in the panel and moves the notices to Trash. on/off saves the switch; test reads the mailbox once now.
 */
export const saveBounce = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.bounce");
  const { bounceCfg, readBusinessBounces } = await import("@/lib/bounce");
  const { setIntegrationKey } = await import("@/lib/appx");
  if (!ctx.sender.smtp_host || !ctx.sender.smtp_user || !ctx.sender.smtp_pass) throw new Fail("Connect your own mailbox first. The bounce reader logs in with the same email and password.");
  const intent = s(fd, "intent"), host = s(fd, "imap_host").trim().toLowerCase().slice(0, 120);
  if (host && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) throw new Fail("The mail server name looks wrong, for example imap.hostinger.com.");
  const cfg = { ...bounceCfg(ctx.ws), ...(intent === "off" ? { on: false } : { on: true }), ...(fd.has("imap_host") ? { host } : {}) };
  if (intent !== "off") await (await import("@/lib/net-guard")).assertPublicMailHost((await import("@/lib/bounce")).imapHostFor(cfg, String(ctx.sender.smtp_host))).catch((e: Error) => { throw new Fail(e.message); });
  await setIntegrationKey(ctx.ws.id, "bounce", cfg);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `settings.bounce_${intent || "save"}` });
  revalidatePath(`/w/${slug}`, "layout");
  if (intent === "off") return { ok: "Bounce reader is off. Bounce notices stay in your inbox." };
  const ws = await one("SELECT * FROM workspaces WHERE id=?", [ctx.ws.id]);
  const r = await readBusinessBounces(ws!);
  if (r.error) throw new Fail(`Saved, but the mailbox could not be read: ${r.error}`);
  return { ok: `Bounce reader is on. Found ${r.found} returned emails now${r.moved ? ` and moved ${r.moved} notices to Trash` : ""}. It checks again every 10 minutes.` };
});

/** Looks up the sender domain's public DNS: SPF must authorise the mail service and DMARC must exist. */
export const verifyDomain = act(async (slug: string) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.verify_domain");
  const domain = String(ctx.sender.from_email ?? "").split("@")[1];
  if (!domain) throw new Fail("Save a sender email first.");
  const txt = async (host: string) => (await resolveTxt(host).catch(() => [])).map((r) => r.join(""));
  const spf = (await txt(domain)).find((r) => r.toLowerCase().startsWith("v=spf1")) ?? "";
  const dmarc = (await txt(`_dmarc.${domain}`)).find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? "";
  const host = String(ctx.sender.smtp_host || process.env.SMTP_HOST || "");
  const spfOk = !!spf && (!host.includes("hostinger") || spf.includes("hostinger"));
  const checks = { spf: spfOk, dmarc: !!dmarc, checkedAt: new Date().toISOString(), domain };
  await updateWsJson(ctx.ws.id, "sender", (cur) => ({ ...cur, verified: spfOk && !!dmarc, checks }));
  revalidatePath(`/w/${slug}`, "layout");
  if (!spfOk) throw new Fail(spf ? `SPF for ${domain} does not include your mail service yet.` : `No SPF record found for ${domain}. Add the TXT record shown below.`);
  if (!dmarc) throw new Fail(`SPF is fine, but ${domain} has no DMARC record. Add the _dmarc TXT record shown below.`);
  return { ok: `${domain} is verified: SPF and DMARC are in place.` };
});

// ---------------------------------------------------------------- own domain for the panel
export const customDomain = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.custom_domain");
  const intent = s(fd, "intent"), old = String(ctx.ws.custom_domain ?? "");
  if (intent === "remove") {
    await run("UPDATE workspaces SET custom_domain=NULL, domain_verified_at=NULL WHERE id=?", [ctx.ws.id]);
    if (old) forgetHost(old);
    revalidatePath(`/w/${slug}/settings`);
    return { ok: "Custom domain removed. Your panel stays on the main address." };
  }
  if (intent === "save") {
    const d = cleanDomain(s(fd, "domain"));
    if (!d) throw new Fail("Enter a domain like panel.yourinstitute.com (no https:// or slashes).");
    const main = mainHost();
    if (d === main || d.endsWith(`.${main}`)) throw new Fail("Use a domain you own, not the platform's address.");
    if (await one("SELECT id FROM workspaces WHERE custom_domain=? AND id<>?", [d, ctx.ws.id])) throw new Fail("That domain is already used by another institute.");
    await run("UPDATE workspaces SET custom_domain=?, domain_verified_at=NULL WHERE id=?", [d, ctx.ws.id]);
    if (old) forgetHost(old);
    revalidatePath(`/w/${slug}/settings`);
    return { ok: `Saved ${d}. Add the DNS record shown, then press Check now.` };
  }
  // check
  const d = old;
  if (!d) throw new Fail("Save a domain first.");
  const dns = await domainPointsHere(d);
  if (!dns.ok) {
    await run("UPDATE workspaces SET domain_verified_at=NULL WHERE id=?", [ctx.ws.id]);
    forgetHost(d);
    revalidatePath(`/w/${slug}/settings`);
    throw new Fail(`${d} does not point here yet (${dns.how}). DNS changes can take up to a few hours.`);
  }
  const first = !ctx.ws.domain_verified_at;
  await run("UPDATE workspaces SET domain_verified_at=COALESCE(domain_verified_at, UTC_TIMESTAMP()) WHERE id=?", [ctx.ws.id]);
  forgetHost(d);
  const live = await domainLive(d);
  if (first && !live) {
    // The hosting side (domain + SSL) is connected by the platform team, so tell them a new domain is waiting.
    const b = await platformBrand();
    if (b.email) await sendSystem(b.email, `Connect custom domain ${d}`, `<p>${escapeHtml(String(ctx.ws.name))} pointed <b>${escapeHtml(d)}</b> at the panel (${escapeHtml(dns.how)}).</p><p>Add it to the website in hosting as an alias / parked domain and issue SSL, then it goes live on its own.</p>`).catch(() => {});
  }
  revalidatePath(`/w/${slug}/settings`);
  return { ok: live ? `${d} is live. Open https://${d} to use your panel there.` : `DNS is correct (${dns.how}). The secure connection (SSL) is being set up; it usually takes under an hour.` };
});

// ---------------------------------------------------------------- onboarding shortcuts
export const onboardingStep = act(async (slug: string, _p: Result, fd: FormData) => {
  const intent = s(fd, "intent");
  if (intent === "page") {
    const ctx = await wsAction(slug, "pages.manage", "onboarding.page");
    const courseName = s(fd, "course").slice(0, 160);
    if (!courseName) throw new Fail("Enter the name of a course you offer.");
    const course = (await one("SELECT id FROM courses WHERE workspace_id=? AND name=?", [ctx.ws.id, courseName])) ?? { id: (await run("INSERT INTO courses (workspace_id, name, fee) VALUES (?,?,?)", [ctx.ws.id, courseName, Math.max(0, n(fd, "fee") ?? 0)])).insertId };
    const r = await run("INSERT INTO pages (workspace_id, slug, type, title, draft, course_id, preview_token) VALUES (?,?, 'course', ?,?,?,?)", [ctx.ws.id, `course-${randomToken(3)}`, courseName, JSON.stringify(defaultPage("course", courseName)), course.id, randomToken(16)]);
    await run("UPDATE workspaces SET onboarding_step=GREATEST(onboarding_step, 4) WHERE id=?", [ctx.ws.id]);
    redirect(`/${slug}/onboarding?page=${r.insertId}`);
  }
  if (intent === "workflow") {
    const ctx = await wsAction(slug, "automations.manage", "onboarding.workflow");
    const t = WORKFLOW_TEMPLATES.find((x) => x.key === "enquiry")!;
    if (!(await one("SELECT id FROM workflows WHERE workspace_id=? AND trigger_type='lead.created'", [ctx.ws.id]))) {
      await withLimit(ctx.ws.id, "workflows", 1, (c) => run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,?, '{}', ?,?, 'active')", [ctx.ws.id, t.name, t.category, t.trigger_type, JSON.stringify(t.steps), JSON.stringify(t.steps)], c));
    }
    await run("UPDATE workspaces SET onboarding_step=6 WHERE id=?", [ctx.ws.id]);
    redirect(`/${slug}`);
  }
  if (intent === "enquiry") { // turn on the enquiry follow-up from the setup guide, and stay in the guide
    const ctx = await wsAction(slug, "automations.manage", "onboarding.workflow");
    const t = WORKFLOW_TEMPLATES.find((x) => x.key === "enquiry")!;
    if (await one("SELECT id FROM workflows WHERE workspace_id=? AND trigger_type='lead.created'", [ctx.ws.id])) return { ok: "Enquiry follow-up already exists." };
    await withLimit(ctx.ws.id, "workflows", 1, (c) => run("INSERT INTO workflows (workspace_id, name, category, trigger_type, trigger_config, steps, draft_steps, status) VALUES (?,?,?,?, '{}', ?,?, 'active')", [ctx.ws.id, t.name, t.category, t.trigger_type, JSON.stringify(t.steps), JSON.stringify(t.steps)], c));
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: "Enquiry follow-up is on. Remember to switch automatic emails on under Auto emails." };
  }
  const ctx = await wsAction(slug, "settings.manage", "onboarding.skip");
  const to = Math.min(6, Math.max(0, n(fd, "to") ?? 0));
  await run("UPDATE workspaces SET onboarding_step=GREATEST(onboarding_step, ?) WHERE id=?", [to, ctx.ws.id]);
  redirect(to >= 6 ? `/${slug}` : `/${slug}/onboarding`);
});

// ---------------------------------------------------------------- Appx integration
export const saveIntegration = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.save", { allowReadonly: true });
  const { integrationFor } = await import("@/lib/appx");
  const cur = await integrationFor(ctx.ws);
  const intent = s(fd, "intent");
  // Only the Appx keys change; the webhook and Razorpay settings stored beside them stay as they are now in the database.
  const consent = fd.get("consent") === "on", token = randomToken(16), secret = (await import("@/lib/appx")).sealSecret(randomToken(16));
  const sealedCur = (await import("@/lib/appx")).sealSecret(cur.secret);
  await updateWsJson(ctx.ws.id, "integration", (next) => {
    Object.assign(next, { token: next.token ?? cur.token, secret: next.secret ?? sealedCur, consent: next.consent ?? cur.consent });
    if (intent === "rotate_url") next.token = token;
    else if (intent === "rotate_secret") next.secret = secret;
    else if (intent === "no_secret") next.secret = "";
    else next.consent = consent;
  });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.${intent || "settings"}` });
  revalidatePath(`/w/${slug}/integrations`);
  revalidatePath(`/w/${slug}/integrations/appx`);
  return { ok: intent === "rotate_url" ? "New URLs created. Update every webhook in Appx: the old URLs stop working now." : intent === "rotate_secret" ? "New secret created. Update the header in every Appx webhook." : "Saved" };
});

/**
 * Switches one Appx event off or on. Off: calls for it are acknowledged and dropped (nothing stored, no student created or updated),
 * and its row disappears from Health, the Appx webhook list and the Live monitor. What it already stored stays.
 */
export const switchEvent = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.event_switch", { allowReadonly: true });
  const { integrationFor, sealSecret } = await import("@/lib/appx"), { APPX_EVENTS, isAppxEvent } = await import("@/lib/appx-map");
  const event = s(fd, "event"), on = s(fd, "on") === "1";
  if (!isAppxEvent(event)) throw new Fail("Unknown event.");
  const cur = await integrationFor(ctx.ws), sealedCur = sealSecret(cur.secret);
  await updateWsJson(ctx.ws.id, "integration", (next: Record<string, unknown>) => {
    Object.assign(next, { token: next.token ?? cur.token, secret: next.secret ?? sealedCur, consent: next.consent ?? cur.consent });
    const off = new Set(Array.isArray(next.off) ? (next.off as unknown[]).filter((e): e is string => typeof e === "string") : []);
    if (on) off.delete(event); else off.add(event);
    next.off = [...off].filter(isAppxEvent);
  });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: on ? "integration.event_on" : "integration.event_off", target: event });
  for (const p of ["integrations", "integrations/appx", "health", "monitor"]) revalidatePath(`/w/${slug}/${p}`);
  return { ok: on ? `${APPX_EVENTS[event].label} is on again. New events are recorded from now.` : `${APPX_EVENTS[event].label} is off. Its calls are ignored and its rows are hidden. Switch it on again at the bottom of Integrations › Appx.` };
});

/** Settings of the generic webhook: URL, secret, consent and the map from the sender's keys to ours. */
export const saveHook = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.hook", { allowReadonly: true });
  const { hookFor } = await import("@/lib/appx");
  const { MAP_FIELDS } = await import("@/lib/appx-map");
  const cur = await hookFor(ctx.ws), intent = s(fd, "intent");
  const next = { ...cur };
  if (intent === "rotate_url") next.token = randomToken(16);
  else if (intent === "rotate_secret") next.secret = randomToken(16);
  else if (intent === "no_secret") next.secret = "";
  else if (intent === "map") next.map = Object.fromEntries(MAP_FIELDS.map(([k]) => [k, s(fd, `map_${k}`).slice(0, 80)]).filter(([, v]) => v));
  else next.consent = fd.get("consent") === "on";
  await (await import("@/lib/appx")).setIntegrationKey(ctx.ws.id, "hook", next);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.hook_${intent || "settings"}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: intent === "rotate_url" ? "New webhook URLs created. Update them in the tool that sends events: the old ones stop working now." : intent === "rotate_secret" ? "New secret created. Update the header in the sending tool." : intent === "no_secret" ? "Secret check is off." : intent === "map" ? "Field map saved." : "Saved." };
});

/** The AI agent link: create, replace, remove, and whether the agent may prepare drafts. */
export const saveAgent = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.agent", { allowReadonly: true });
  const { agentOf } = await import("@/lib/agent-tools"), { setIntegrationKey } = await import("@/lib/appx");
  const cur = agentOf(ctx.ws), intent = s(fd, "intent");
  if (!["create", "rotate", "remove", "drafts_on", "drafts_off"].includes(intent) || (intent !== "create" && !cur)) throw new Fail("Create the link first.");
  if (intent === "create" && cur) throw new Fail("The link already exists. Refresh the page.");
  await setIntegrationKey(ctx.ws.id, "agent", intent === "remove" ? undefined : { token: cur && intent !== "rotate" ? cur.token : randomToken(32), drafts: intent === "drafts_on" ? true : intent === "drafts_off" ? false : cur?.drafts ?? true });
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.agent_${intent}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: intent === "create" ? "Link created. Copy it into your AI agent." : intent === "rotate" ? "New link created. The old one stopped working: add the new one in your AI agent." : intent === "remove" ? "Link removed. The agent can no longer read anything." : intent === "drafts_on" ? "The agent can prepare drafts." : "The agent can only read." };
});

/** The live chat link: create, replace (new URL and secret), remove. Read-only for the chat panel: it can only look up one student at a time. */
export const saveChat = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.chat", { allowReadonly: true });
  const { chatOf, newChatLink } = await import("@/lib/chat-link"), { setIntegrationKey } = await import("@/lib/appx");
  const cur = chatOf(ctx.ws), intent = s(fd, "intent");
  if (!["create", "rotate", "remove"].includes(intent) || (intent !== "create" && !cur)) throw new Fail("Create the link first.");
  if (intent === "create" && cur) throw new Fail("The link already exists. Refresh the page.");
  await setIntegrationKey(ctx.ws.id, "chat", intent === "remove" ? undefined : newChatLink());
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.chat_${intent}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: intent === "create" ? "Link created. Copy the link and secret into your chat panel." : intent === "rotate" ? "New link and secret created. The old ones stopped working: update your chat panel." : "Link removed. The chat panel can no longer see student details." };
});

/** Razorpay: webhook secret, URL, consent, a signed test payment, and Disconnect (removes the receiver; old URLs stop working). */
export const saveRazorpay = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.razorpay", { allowReadonly: true });
  const { razorpayFor, handleRazorpay } = await import("@/lib/appx");
  const intent = s(fd, "intent");
  if (intent === "disconnect") {
    await (await import("@/lib/appx")).setIntegrationKey(ctx.ws.id, "razorpay", undefined);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "integration.razorpay_disconnected" });
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: "Razorpay disconnected. Its webhook URL no longer works. Past payments stay." };
  }
  const cur = await razorpayFor(ctx.ws);
  if (intent === "test") {
    const { hmac } = await import("@/lib/pure");
    const course = await one("SELECT name FROM courses WHERE workspace_id=? ORDER BY id LIMIT 1", [ctx.ws.id]);
    const raw = JSON.stringify({ entity: "event", event: "payment.captured", id: `evt_test_${randomToken(4)}`, payload: { payment: { entity: { id: `pay_TEST${randomToken(5)}`, amount: 499900, currency: "INR", status: "captured", method: "upi", email: `sample.student+${randomToken(3)}@example.test`, contact: "+919000000000", description: course?.name ?? "Sample Course", created_at: Math.floor(Date.now() / 1000), notes: { name: "Sample Student", course: course?.name ?? "Sample Course" } } } } });
    const r = await handleRazorpay(cur.token, raw, hmac(cur.secret, raw));
    revalidatePath(`/w/${slug}`, "layout");
    if (r.status === "rejected") throw new Fail(`Test rejected: ${r.note}`);
    return { ok: `Test payment: ${r.note}. It created a sample student you can delete.` };
  }
  const next = { ...cur };
  if (intent === "rotate_url") next.token = randomToken(16);
  else if (intent === "rotate_secret") next.secret = randomToken(16);
  else next.consent = fd.get("consent") === "on";
  await (await import("@/lib/appx")).setIntegrationKey(ctx.ws.id, "razorpay", next);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.razorpay_${intent || "settings"}` });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: intent === "rotate_url" ? "New webhook URL created. Update it in Razorpay: the old one stops working now." : intent === "rotate_secret" ? "New secret created. Update it in the Razorpay webhook." : "Saved." };
});

/** Removes the business's own mailbox, so emails go through the platform mailbox again (or are held when the platform does not allow it). */
export const disconnectMailbox = act(async (slug: string) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.mailbox_removed");
  await updateWsJson(ctx.ws.id, "sender", (cur) => ({ ...cur, smtp_host: "", smtp_user: "", smtp_pass: "" }));
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "settings.mailbox_removed" });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Mailbox disconnected." };
});

/** "Check connection now": logs in to the mailbox from the server, the same check every email goes through before it is sent. */
export const checkMailConnection = act(async (slug: string) => {
  const ctx = await wsAction(slug, "settings.manage", "settings.mail_check");
  if (!canSend(ctx.ws)) throw new Fail("No mailbox is connected yet. Fill in your mailbox below and save.");
  const bad = await mailConnection(ctx.ws, true);
  if (bad) throw new Fail(`Not working: ${bad}. Emails are held (not lost) and go out once the connection works. Check the host, port, username and password below.`);
  return { ok: "Connection works: the mail server answered and accepted the login. Emails can go out." };
});

/** Exercise the receiver without adding a fake sale or changing the catalogue. */
export const sendSampleEvent = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "integration.test");
  const { integrationFor, previewWebhook } = await import("@/lib/appx");
  const { APPX_EVENTS, isAppxEvent } = await import("@/lib/appx-map");
  const event = s(fd, "event");
  if (!isAppxEvent(event)) throw new Fail("Choose an event.");
  const hookMode = s(fd, "source") === "webhook";
  const integ = hookMode ? await (await import("@/lib/appx")).hookFor(ctx.ws) : await integrationFor(ctx.ws);
  const course = await one("SELECT name FROM courses WHERE workspace_id=? ORDER BY id LIMIT 1", [ctx.ws.id]);
  const sample = {
    name: "Sample Student", email: `sample.student+${randomToken(3)}@example.test`, phone: "+91 90000 00000", district: "Sample City",
    itemName: course?.name ?? "Sample Course", courseName: course?.name ?? "Sample Course", title: course?.name ?? "Sample Course", videoTitle: "Demo class 1",
    transactionId: `TEST-${randomToken(4)}`, paymentAmount: "4999", price: "4999", purchaseLink: "https://example.test/course",
    testTitle: "Weekly Mock Test 1", marksObtained: "62", totalMarks: "100", status: "test",
  };
  const r = await previewWebhook(integ, event, sample, hookMode ? "webhook" : "appx");
  if (r.status === "rejected") throw new Fail(`Sample rejected: ${r.note}`);
  return { ok: `${APPX_EVENTS[event].label} preview · ${r.note}. No sample data saved.` };
});

/**
 * Returns one integration secret on request, so pages never put secrets in their HTML (screen shares, saved pages, browser
 * caches and extensions only ever see dots). Only people who manage settings can read it, and every read is in the audit log.
 */
export async function revealSecret(slug: string, kind: "appx" | "webhook" | "razorpay" | "agent" | "chat" | "chat_secret"): Promise<{ value?: string; error?: string }> {
  try {
    const ctx = await wsAction(slug, "settings.manage", `integration.reveal_${kind}`, { allowReadonly: true });
    const appx = await import("@/lib/appx");
    let value = "";
    if (kind === "appx") value = (await appx.integrationFor(ctx.ws)).secret;
    else if (kind === "webhook") value = (await appx.hookFor(ctx.ws)).secret;
    else if (kind === "razorpay") value = (await appx.razorpayFor(ctx.ws)).secret;
    else if (kind === "agent") { const { agentOf, agentUrl } = await import("@/lib/agent-tools"), a = agentOf(ctx.ws); value = a ? agentUrl(a) : ""; }
    else if (kind === "chat" || kind === "chat_secret") { const { chatOf, chatUrl } = await import("@/lib/chat-link"), c = chatOf(ctx.ws); value = c ? (kind === "chat" ? chatUrl(c) : c.secret) : ""; }
    else throw new Fail("Unknown secret.");
    if (!value) throw new Fail("There is no secret to show. Create one first.");
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `integration.secret_viewed`, target: kind });
    return { value };
  } catch (e) {
    if (e instanceof Fail) return { error: e.message };
    throw e;
  }
}
