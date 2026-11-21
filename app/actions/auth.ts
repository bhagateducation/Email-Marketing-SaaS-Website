"use server";
import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, run, tx } from "@/lib/db";
import { act, audit, clientIp, createSession, currentUser, destroySession, Fail, rateLimit, s, type Result } from "@/lib/auth";
import { escapeHtml, hashPassword, isEmail, randomToken, sha256, slugify, verifyPassword, verifyTotp, RESERVED_SLUGS } from "@/lib/pure";
import { button, sendSystem } from "@/lib/mail";
import { consumeToken, issueToken } from "@/lib/tokens";
import { APP_URL } from "@/lib/billing";

const checkPassword = (pw: string) => {
  if (pw.length < 10 || !/[a-z]/i.test(pw) || !/\d/.test(pw)) throw new Fail("Use at least 10 characters with letters and numbers.");
};

const rememberEmail = async (email: string) => (await cookies()).set("pending_email", email, { httpOnly: true, sameSite: "lax", maxAge: 900, path: "/" });

export const signup = act(async (_p: Result, fd: FormData) => {
  await rateLimit(`signup:${await clientIp()}`, 8, 3600);
  const name = s(fd, "name"), email = s(fd, "email").toLowerCase(), institute = s(fd, "institute"), pw = s(fd, "password");
  if (!name || !institute) throw new Fail("Enter your name and institute name.");
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  checkPassword(pw);
  if (fd.get("terms") !== "on") throw new Fail("Please accept the terms to continue.");
  if (await one("SELECT id FROM users WHERE email=?", [email])) throw new Fail("An account with this email already exists. Sign in instead.");
  let slug = slugify(institute) || "institute";
  if (RESERVED_SLUGS.has(slug)) slug = `${slug}-institute`;
  if (await one("SELECT id FROM workspaces WHERE slug=?", [slug])) slug = `${slug.slice(0, 50)}-${randomToken(2)}`;
  await tx(async (c) => {
    const [u] = (await c.query("INSERT INTO users (email, name, password_hash) VALUES (?,?,?)", [email, name, hashPassword(pw)])) as unknown as [{ insertId: number }];
    const [w] = (await c.query("INSERT INTO workspaces (name, slug, sender) VALUES (?,?,?)", [institute, slug, JSON.stringify({ from_name: institute })])) as unknown as [{ insertId: number }];
    await c.query("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?,?, 'owner')", [w.insertId, u.insertId]);
  });
  const token = await issueToken("verify", email, { slug, plan: s(fd, "plan"), interval: s(fd, "interval") }, 48);
  await sendSystem(email, "Confirm your email", `<p>Hi ${name.replace(/[<>&]/g, "")},</p><p>Confirm your email address to finish setting up ${institute.replace(/[<>&]/g, "")}.</p>${button(`${APP_URL()}/verify/${token}`, "Confirm email")}<p>This link works once and expires in 48 hours.</p>`);
  await rememberEmail(email);
  redirect("/check-email");
});

export const resendVerification = act(async () => {
  const email = (await cookies()).get("pending_email")?.value;
  if (!email) throw new Fail("Sign in again to request a new link.");
  await rateLimit(`resend:${email}`, 3, 900);
  const u = await one("SELECT id, email_verified_at FROM users WHERE email=?", [email]);
  if (u && !u.email_verified_at) {
    const w = await one("SELECT w.slug FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=? LIMIT 1", [u.id]);
    const token = await issueToken("verify", email, { slug: w?.slug }, 48);
    await sendSystem(email, "Confirm your email", `<p>Here is your new confirmation link.</p>${button(`${APP_URL()}/verify/${token}`, "Confirm email")}`);
  }
  return { ok: "If that account needs confirming, a new link is on its way." };
});

export const login = act(async (_p: Result, fd: FormData) => {
  const email = s(fd, "email").toLowerCase(), pw = s(fd, "password");
  await rateLimit(`login:${await clientIp()}`, 20, 900);
  await rateLimit(`login:${email}`, 8, 900);
  const u = await one("SELECT * FROM users WHERE email=?", [email]);
  // Owner (platform) accounts sign in only at /cmsone; here they get the same answer as a wrong password.
  if (!u || u.disabled || !verifyPassword(pw, u.password_hash) || u.is_platform) throw new Fail("Email or password is incorrect.");
  if (!u.email_verified_at) {
    await rememberEmail(email);
    redirect("/check-email");
  }
  await createSession(u.id, false);
  redirect(u.totp_enabled ? "/login/verify" : "/app");
});

/** Owner sign-in at /cmsone: platform accounts only, tight limits, every failure logged. A second step (email or app code) follows. */
export const ownerLogin = act(async (_p: Result, fd: FormData) => {
  const ip = await clientIp(), email = s(fd, "email").toLowerCase(), pw = s(fd, "password");
  await rateLimit(`owner-login:${ip}`, 6, 1800);
  await rateLimit(`owner-login:${email}`, 5, 1800);
  const u = await one("SELECT * FROM users WHERE email=?", [email]);
  if (!u || u.disabled || !u.is_platform || !verifyPassword(pw, u.password_hash)) {
    await audit({ type: "system", action: "auth.owner_login_failed", target: email.slice(0, 190) }).catch(() => {});
    throw new Fail("Email or password is incorrect.");
  }
  await run("DELETE FROM sessions WHERE user_id=? AND mfa_ok=0", [u.id]); // half-finished sign-ins elsewhere
  await createSession(u.id, true);
  await audit({ actor: u.id, type: "platform", action: "auth.owner_password_ok" });
  redirect("/admin/mfa");
});

export async function logout() {
  const u = await currentUser();
  await destroySession();
  redirect(u?.is_platform ? "/cmsone" : "/login");
}

export const forgot = act(async (_p: Result, fd: FormData) => {
  const email = s(fd, "email").toLowerCase();
  await rateLimit(`forgot:${await clientIp()}`, 6, 900);
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  await rateLimit(`forgot:${email}`, 4, 900);
  const u = await one("SELECT id FROM users WHERE email=? AND disabled=0", [email]);
  if (u) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='reset_code' AND email=? AND used_at IS NULL", [email]); // one live code at a time
    await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES ('reset_code', ?, ?, '{}', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))", [resetKey(email, code), email]);
    const token = await issueToken("reset", email, {}, 1);
    await sendSystem(email, `Your password reset code: ${code}`, `<p>Enter this code on the reset page to choose a new password:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 15 minutes. Or use the button (valid 1 hour):</p>${button(`${APP_URL()}/reset/${token}`, "Choose a new password")}<p>If you did not ask for this, you can ignore this email.</p>`);
  }
  // Same next step whether or not the account exists.
  await rememberEmail(email);
  redirect("/forgot/code");
});

const resetKey = (email: string, code: string) => sha256(`reset-code:${email}:${code.replace(/\s/g, "")}`);

/** Forgot password, step 2: the 6-digit code from the email plus a new password. */
export const resetWithCode = act(async (_p: Result, fd: FormData) => {
  const email = (s(fd, "email") || (await cookies()).get("pending_email")?.value || "").toLowerCase();
  if (!isEmail(email)) throw new Fail("Start again from Forgot password.");
  await rateLimit(`reset-code:${email}`, 6, 900);
  await rateLimit(`reset-code-ip:${await clientIp()}`, 15, 900);
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two passwords do not match.");
  const r = await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='reset_code' AND token_hash=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [resetKey(email, s(fd, "code")), email]);
  if (r.affectedRows !== 1) throw new Fail("That code is not correct or has expired. Request a new one.");
  const u = await one("SELECT id, is_platform FROM users WHERE email=?", [email]);
  if (!u) throw new Fail("Account not found.");
  await run("UPDATE users SET password_hash=?, email_verified_at=COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id=?", [hashPassword(pw), u.id]);
  await run("DELETE FROM sessions WHERE user_id=?", [u.id]);
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='reset' AND email=? AND used_at IS NULL", [email]);
  await audit({ actor: u.id, action: "auth.password_reset_code" });
  redirect(u.is_platform ? "/cmsone?reset=1" : "/login?reset=1");
});

export const resetPassword = act(async (token: string, _p: Result, fd: FormData) => {
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two passwords do not match.");
  const t = await consumeToken("reset", token);
  if (!t) throw new Fail("This reset link has expired or was already used. Request a new one.");
  const u = await one("SELECT id FROM users WHERE email=?", [t.email]);
  if (!u) throw new Fail("Account not found.");
  await run("UPDATE users SET password_hash=?, email_verified_at=COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id=?", [hashPassword(pw), u.id]);
  await run("DELETE FROM sessions WHERE user_id=?", [u.id]); // sign out everywhere
  await audit({ actor: u.id, action: "auth.password_reset" });
  const p = await one("SELECT is_platform FROM users WHERE id=?", [u.id]);
  redirect(p?.is_platform ? "/cmsone?reset=1" : "/login?reset=1");
});

export const acceptInvite = act(async (token: string, _p: Result, fd: FormData) => {
  const t = await one("SELECT * FROM tokens WHERE token_hash=? AND kind='invite' AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [sha256(token)]);
  if (!t) throw new Fail("This invitation has expired or was withdrawn. Ask for a new one.");
  const data = JSON.parse(t.data || "{}");
  let u = await one("SELECT id, is_platform FROM users WHERE email=?", [t.email]);
  if (!u) {
    const name = s(fd, "name"), pw = s(fd, "password");
    if (!name) throw new Fail("Enter your name.");
    checkPassword(pw);
    const r = await run("INSERT INTO users (email, name, password_hash, email_verified_at) VALUES (?,?,?, UTC_TIMESTAMP())", [t.email, name, hashPassword(pw)]);
    u = { id: r.insertId, is_platform: 0 };
  } else {
    const me = await currentUser();
    if (!me || me.id !== u.id) throw new Fail("Sign in as " + t.email + " first, then open this invitation again.");
  }
  if (!(await consumeToken("invite", token))) throw new Fail("This invitation was already used.");
  const r = await run("UPDATE memberships SET status='active', user_id=? WHERE id=? AND status='invited'", [u.id, data.membershipId]);
  if (!r.affectedRows) throw new Fail("This invitation was withdrawn.");
  await createSession(u.id, false);
  redirect(`/${data.slug}`);
});

// ---- platform MFA: the authenticator app code, or a one-time code sent to the account's email.
// An email code is bound to this session (hashed with the session id), lasts 10 minutes and works once.
const mfaKey = (sid: string, code: string) => sha256(`mfa-email:${sid}:${code.replace(/\s/g, "")}`);

/** "Email me a code" on the first two-step screen: sends the code, then shows the code box. */
export const mfaEmailStart = act(async () => {
  const r = await mfaSendEmail();
  if (r?.error) return r;
  redirect("/admin/mfa?via=email");
});

export const mfaSendEmail = act(async () => {
  const me = await currentUser();
  if (!me?.is_platform) throw new Fail("Not allowed.");
  await rateLimit(`mfa-mail:${me.id}`, 3, 600);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='mfa_email' AND email=? AND used_at IS NULL", [me.email]); // one live code at a time
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES ('mfa_email', ?, ?, '{}', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))", [mfaKey(me.sid, code), me.email]);
  await sendSystem(me.email, `Your sign-in code: ${code}`,
    `<p>Your code to finish signing in to the admin panel:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 10 minutes. If you did not just sign in, change your password now: someone knows it.</p>`);
  await audit({ actor: me.id, type: "platform", action: "auth.mfa_email_sent" });
  return { ok: `Code sent to ${me.email.replace(/^(.).*(@.*)$/, "$1•••$2")}. It expires in 10 minutes.` };
});

export const mfaVerify = act(async (_p: Result, fd: FormData) => {
  const me = await currentUser();
  if (!me?.is_platform) throw new Fail("Not allowed.");
  await rateLimit(`mfa:${me.id}`, 8, 600);
  const code = s(fd, "code");
  const u = await one("SELECT totp_secret, totp_enabled FROM users WHERE id=?", [me.id]);
  const byApp = !!u?.totp_secret && verifyTotp(u.totp_secret, code);
  let byEmail = false;
  if (!byApp && /^\d{6}$/.test(code.replace(/\s/g, ""))) {
    const r = await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='mfa_email' AND token_hash=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [mfaKey(me.sid, code), me.email]);
    byEmail = r.affectedRows === 1;
  }
  if (!byApp && !byEmail) throw new Fail("That code is not correct. Use the newest code from your authenticator app or your email.");
  if (byApp && !u!.totp_enabled) await run("UPDATE users SET totp_enabled=1 WHERE id=?", [me.id]);
  await run("UPDATE sessions SET mfa_ok=1 WHERE id=?", [me.sid]);
  await audit({ actor: me.id, type: "platform", action: byEmail ? "auth.mfa_email_passed" : u!.totp_enabled ? "auth.mfa_passed" : "auth.mfa_enrolled" });
  redirect("/admin");
});

/** Signed-in password change: needs the current password, signs out every other device and emails a notice. */
export const changePassword = act(async (_p: Result, fd: FormData) => {
  const u = await currentUser();
  if (!u) redirect("/login");
  await rateLimit(`pwchange:${u.id}`, 5, 900);
  const row = await one("SELECT password_hash FROM users WHERE id=?", [u.id]);
  if (!row?.password_hash || !verifyPassword(s(fd, "current"), row.password_hash)) throw new Fail("Your current password is not correct.");
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two new passwords do not match.");
  if (verifyPassword(pw, row.password_hash)) throw new Fail("Choose a password different from your current one.");
  await run("UPDATE users SET password_hash=? WHERE id=?", [hashPassword(pw), u.id]);
  await run("DELETE FROM sessions WHERE user_id=? AND id<>?", [u.id, u.sid]); // this device stays signed in
  await audit({ actor: u.id, action: "auth.password_changed" });
  await sendSystem(u.email, "Your password was changed",
    `<p>Hi ${escapeHtml(u.name ? u.name.split(" ")[0] : "there")},</p><p>The password for your account was just changed and every other device was signed out.</p><p>If this was not you, reset your password now:</p>${button(`${APP_URL()}/forgot`, "Reset password")}`,
  ).catch(() => {}); // the change itself succeeded; a mail hiccup must not undo it
  return { ok: "Password changed. Other devices have been signed out." };
});

// ---- optional two-step sign-in for institute members (authenticator app, with an email code as the way back in).
/** Sends a one-time sign-in code to the member's email (when the phone with the authenticator app is lost). */
export const twoFactorSendEmail = act(async () => {
  const me = await currentUser();
  if (!me || me.is_platform || !me.totp_enabled) throw new Fail("Not allowed.");
  await rateLimit(`mfa-mail:${me.id}`, 3, 600);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='mfa_email' AND email=? AND used_at IS NULL", [me.email]);
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES ('mfa_email', ?, ?, '{}', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))", [mfaKey(me.sid, code), me.email]);
  await sendSystem(me.email, `Your sign-in code: ${code}`,
    `<p>Your code to finish signing in:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 10 minutes. If you did not just sign in, change your password now: someone knows it.</p>`);
  await audit({ actor: me.id, action: "auth.2fa_email_sent" });
  return { ok: `Code sent to ${me.email.replace(/^(.).*(@.*)$/, "$1•••$2")}. It expires in 10 minutes.` };
});

/** Second step of sign-in: the authenticator code, or the emailed code. */
export const twoFactorLogin = act(async (_p: Result, fd: FormData) => {
  const me = await currentUser();
  if (!me || me.is_platform || !me.totp_enabled) throw new Fail("Not allowed.");
  await rateLimit(`mfa:${me.id}`, 8, 600);
  const code = s(fd, "code"), u = await one("SELECT totp_secret FROM users WHERE id=?", [me.id]);
  let ok = !!u?.totp_secret && verifyTotp(u.totp_secret, code);
  if (!ok && /^\d{6}$/.test(code.replace(/\s/g, ""))) ok = (await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='mfa_email' AND token_hash=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [mfaKey(me.sid, code), me.email])).affectedRows === 1;
  if (!ok) throw new Fail("That code is not correct. Use the newest code from your authenticator app or your email.");
  await run("UPDATE sessions SET mfa_ok=1 WHERE id=?", [me.sid]);
  await audit({ actor: me.id, action: "auth.2fa_passed" });
  redirect("/app");
});

/** Turns two-step sign-in on after the member proves the app works by typing a current code. */
export const twoFactorEnable = act(async (_p: Result, fd: FormData) => {
  const me = await currentUser();
  if (!me || me.is_platform) throw new Fail("Not allowed.");
  await rateLimit(`mfa:${me.id}`, 8, 600);
  const u = await one("SELECT totp_secret FROM users WHERE id=?", [me.id]);
  if (!u?.totp_secret || !verifyTotp(u.totp_secret, s(fd, "code"))) throw new Fail("That code is not correct. Check the 6-digit code in your authenticator app and try again.");
  await run("UPDATE users SET totp_enabled=1 WHERE id=?", [me.id]);
  await run("UPDATE sessions SET mfa_ok=1 WHERE id=?", [me.sid]);
  await audit({ actor: me.id, action: "auth.2fa_enabled" });
  redirect("/account");
});

/** Turns it off again; needs a current code so a stolen session cannot remove it. */
export const twoFactorDisable = act(async (_p: Result, fd: FormData) => {
  const me = await currentUser();
  if (!me || me.is_platform) throw new Fail("Not allowed.");
  await rateLimit(`mfa:${me.id}`, 8, 600);
  const u = await one("SELECT totp_secret FROM users WHERE id=?", [me.id]);
  if (!u?.totp_secret || !verifyTotp(u.totp_secret, s(fd, "code"))) throw new Fail("That code is not correct.");
  await run("UPDATE users SET totp_enabled=0, totp_secret=NULL WHERE id=?", [me.id]);
  await audit({ actor: me.id, action: "auth.2fa_disabled" });
  redirect("/account");
});
