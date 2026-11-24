"use server";
import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, run, tx, type Row } from "@/lib/db";
import { act, audit, clientIp, createSession, currentOwner, currentUser, destroySession, Fail, rateLimit, requireUser, s, type Result, type User } from "@/lib/auth";
import { hashPassword, isEmail, randomToken, sha256, slugify, verifyPassword, verifyTotp, RESERVED_SLUGS } from "@/lib/pure";
import { button, sendSystem } from "@/lib/mail";
import { burnToken, consumeToken, issueToken, peekToken, savePassword } from "@/lib/tokens";
import { APP_URL } from "@/lib/billing";

const checkPassword = (pw: string) => {
  if (pw.length < 10 || !/[a-z]/i.test(pw) || !/\d/.test(pw)) throw new Fail("Use at least 10 characters with letters and numbers.");
};
const SAME_PW = "This is already your password. Choose a different one.";
// Unknown emails still pay for one scrypt check, so a failed sign-in takes as long whether or not the account exists.
let dummy = "";
const checkLogin = (pw: string, hash: string | null | undefined) => verifyPassword(pw, hash || (dummy ||= hashPassword(randomToken(16))));

// The owner flow keeps its own cookie so a client's pending email never shows on /cmsone and the other way round.
const pendingCookie = (owner = false) => (owner ? "owner_pending_email" : "pending_email");
const rememberEmail = async (email: string, owner = false) => (await cookies()).set(pendingCookie(owner), email, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 900, path: "/" });

export const signup = act(async (_p: Result, fd: FormData) => {
  await rateLimit(`signup:${await clientIp()}`, 8, 3600);
  const name = s(fd, "name"), email = s(fd, "email").toLowerCase(), institute = s(fd, "institute"), pw = s(fd, "password");
  if (!name || !institute) throw new Fail("Enter your name and institute name.");
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  checkPassword(pw);
  if (fd.get("terms") !== "on") throw new Fail("Please accept the terms to continue.");
  if (await one("SELECT id FROM users WHERE email=? AND is_platform=0", [email])) throw new Fail("An account with this email already exists. Sign in instead.");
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
  const u = await one("SELECT id, email_verified_at FROM users WHERE email=? AND is_platform=0", [email]);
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
  // Only client accounts are looked up here; an owner account with the same email is a different row and never matches.
  const u = await one("SELECT * FROM users WHERE email=? AND is_platform=0", [email]);
  if (!checkLogin(pw, u?.password_hash) || !u || u.disabled) throw new Fail("Email or password is incorrect.");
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
  const u = await one("SELECT * FROM users WHERE email=? AND is_platform=1", [email]);
  if (!checkLogin(pw, u?.password_hash) || !u || u.disabled) {
    await audit({ type: "system", action: "auth.owner_login_failed", target: email.slice(0, 190) }).catch(() => {});
    throw new Fail("Email or password is incorrect.");
  }
  await run("DELETE FROM sessions WHERE user_id=? AND mfa_ok=0", [u.id]); // half-finished sign-ins elsewhere
  await createSession(u.id, true);
  await audit({ actor: u.id, type: "platform", action: "auth.owner_password_ok" });
  redirect("/admin/mfa");
});

/** Client sign-out: only the client cookie. An owner session in the same browser stays. */
export async function logout() {
  await destroySession(false);
  redirect("/login");
}
/** Owner sign-out: only the owner cookie. */
export async function ownerLogout() {
  await destroySession(true);
  redirect("/cmsone");
}

// ---- password reset. Client and owner resets are separate flows with separate token kinds, so a code or link
// issued for one account can never reset the other account that shares its email.
const KIND = { client: { link: "reset", code: "reset_code" }, owner: { link: "owner_reset", code: "owner_reset_code" } };
const kindOf = (owner: boolean) => KIND[owner ? "owner" : "client"];
const resetKey = (owner: boolean, email: string, code: string) => sha256(`${owner ? "owner-" : ""}reset-code:${email}:${code.replace(/\s/g, "")}`);
const BAD_CODE = "That code is not correct or has expired. Request a new one.";
const BAD_LINK = "This reset link has expired or was already used. Request a new one.";

/** Step 1: emails a 6-digit code and a link. The same next step whether or not the account exists. */
async function sendReset(fd: FormData, owner: boolean) {
  const email = s(fd, "email").toLowerCase(), k = kindOf(owner), p = owner ? "owner-forgot" : "forgot";
  await rateLimit(`${p}:${await clientIp()}`, 6, 900);
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  await rateLimit(`${p}:${email}`, 4, 900);
  const u = await one("SELECT id FROM users WHERE email=? AND is_platform=? AND disabled=0", [email, owner ? 1 : 0]);
  if (u) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind=? AND email=? AND used_at IS NULL", [k.code, email]); // one live code at a time
    await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES (?, ?, ?, '{}', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))", [k.code, resetKey(owner, email, code), email]);
    const token = await issueToken(k.link, email, {}, 1);
    // Not awaited: the SMTP round trip would otherwise show by response time that the account exists.
    void sendSystem(email, `Your password reset code: ${code}`, `<p>Enter this code on the reset page to choose a new password:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 15 minutes. Or use the button (valid 1 hour):</p>${button(`${APP_URL()}${owner ? "/cmsone/reset/" : "/reset/"}${token}`, "Choose a new password")}<p>If you did not ask for this, you can ignore this email.</p>`).catch(() => {});
  }
  if (owner) await audit({ type: "system", action: "auth.owner_reset_requested", target: email.slice(0, 190) });
  await rememberEmail(email, owner);
}

const newPassword = (fd: FormData) => {
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two passwords do not match.");
  return pw;
};

/** Last step of every reset: the live token is checked, then the same-password rule, and only then is the token used up. */
async function finishReset(t: Row | null, pw: string, owner: boolean, bad: string) {
  if (!t) {
    if (owner) await audit({ type: "system", action: "auth.owner_reset_failed" });
    throw new Fail(bad);
  }
  const u = await one("SELECT id, email, password_hash FROM users WHERE email=? AND is_platform=?", [t.email, owner ? 1 : 0]);
  if (!u) throw new Fail(bad);
  if (verifyPassword(pw, u.password_hash)) throw new Fail(SAME_PW);
  if (!(await burnToken(t.id))) throw new Fail(bad);
  // A staff invite sets the first password: no "your password was changed" alert for that.
  await savePassword({ id: u.id, email: String(u.email) }, pw, owner, "", null, !JSON.parse(t.data || "{}").invite);
  const k = kindOf(owner);
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind IN (?,?) AND email=? AND used_at IS NULL", [k.link, k.code, u.email]); // other live codes and links die too
  await audit({ actor: u.id, type: owner ? "platform" : "user", action: owner ? "auth.owner_password_reset" : "auth.password_reset" });
  redirect(owner ? "/cmsone?reset=1" : "/login?reset=1");
}

/** Step 2 with the emailed code. */
async function codeReset(fd: FormData, owner: boolean) {
  const email = (s(fd, "email") || (await cookies()).get(pendingCookie(owner))?.value || "").toLowerCase(), p = owner ? "owner-reset-code" : "reset-code";
  if (!isEmail(email)) throw new Fail("Start again from Forgot password.");
  await rateLimit(`${p}:${email}`, 6, 900);
  await rateLimit(`${p}-ip:${await clientIp()}`, 15, 900);
  const pw = newPassword(fd);
  const t = await peekToken(kindOf(owner).code, resetKey(owner, email, s(fd, "code")));
  await finishReset(t && t.email === email ? t : null, pw, owner, BAD_CODE);
}

/** Step 2 with the emailed link. */
async function linkReset(token: string, fd: FormData, owner: boolean) {
  await rateLimit(`${owner ? "owner-reset-link" : "reset-link"}:${await clientIp()}`, 15, 900);
  const pw = newPassword(fd);
  await finishReset(await peekToken(kindOf(owner).link, sha256(token)), pw, owner, BAD_LINK);
}

export const forgot = act(async (_p: Result, fd: FormData) => {
  await sendReset(fd, false);
  redirect("/forgot/code");
});
export const resetWithCode = act(async (_p: Result, fd: FormData) => codeReset(fd, false));
export const resetPassword = act(async (token: string, _p: Result, fd: FormData) => linkReset(token, fd, false));

/** Owner reset, reachable only from /cmsone. Resets only the owner account and returns to /cmsone. */
export const ownerForgot = act(async (_p: Result, fd: FormData) => {
  await sendReset(fd, true);
  redirect("/cmsone?forgot=code");
});
export const ownerResetWithCode = act(async (_p: Result, fd: FormData) => codeReset(fd, true));
export const ownerResetPassword = act(async (token: string, _p: Result, fd: FormData) => linkReset(token, fd, true));

export const acceptInvite = act(async (token: string, _p: Result, fd: FormData) => {
  const t = await one("SELECT * FROM tokens WHERE token_hash=? AND kind='invite' AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [sha256(token)]);
  if (!t) throw new Fail("This invitation has expired or was withdrawn. Ask for a new one.");
  const data = JSON.parse(t.data || "{}");
  // Invitations are always for the client account of that email, never an owner/staff account.
  let u = await one("SELECT id, is_platform FROM users WHERE email=? AND is_platform=0", [t.email]);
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
  const me = await currentOwner();
  if (!me) throw new Fail("Not allowed.");
  await rateLimit(`mfa-mail:${me.id}`, 3, 600);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='owner_mfa' AND email=? AND used_at IS NULL", [me.email]); // one live code at a time
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES ('owner_mfa', ?, ?, '{}', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))", [mfaKey(me.sid, code), me.email]);
  await sendSystem(me.email, `Your sign-in code: ${code}`,
    `<p>Your code to finish signing in to the admin panel:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 10 minutes. If you did not just sign in, change your password now: someone knows it.</p>`);
  await audit({ actor: me.id, type: "platform", action: "auth.mfa_email_sent" });
  return { ok: `Code sent to ${me.email.replace(/^(.).*(@.*)$/, "$1•••$2")}. It expires in 10 minutes.` };
});

export const mfaVerify = act(async (_p: Result, fd: FormData) => {
  const me = await currentOwner();
  if (!me) throw new Fail("Not allowed.");
  await rateLimit(`mfa:${me.id}`, 8, 600);
  const code = s(fd, "code");
  const u = await one("SELECT totp_secret, totp_enabled FROM users WHERE id=?", [me.id]);
  const byApp = !!u?.totp_secret && verifyTotp(u.totp_secret, code);
  let byEmail = false;
  if (!byApp && /^\d{6}$/.test(code.replace(/\s/g, ""))) {
    const r = await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind='owner_mfa' AND token_hash=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [mfaKey(me.sid, code), me.email]);
    byEmail = r.affectedRows === 1;
  }
  if (!byApp && !byEmail) throw new Fail("That code is not correct. Use the newest code from your authenticator app or your email.");
  if (byApp && !u!.totp_enabled) await run("UPDATE users SET totp_enabled=1 WHERE id=?", [me.id]);
  await run("UPDATE sessions SET mfa_ok=1 WHERE id=?", [me.sid]);
  await audit({ actor: me.id, type: "platform", action: byEmail ? "auth.mfa_email_passed" : u!.totp_enabled ? "auth.mfa_passed" : "auth.mfa_enrolled" });
  redirect("/admin");
});

/** Signed-in password change: needs the current password, signs out every other device and emails a security alert. */
async function changeOwn(u: User, fd: FormData, owner: boolean) {
  await rateLimit(`pwchange:${u.id}`, 5, 900);
  const row = await one("SELECT password_hash FROM users WHERE id=?", [u.id]);
  if (!row?.password_hash || !verifyPassword(s(fd, "current"), row.password_hash)) throw new Fail("Your current password is not correct.");
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two new passwords do not match.");
  if (verifyPassword(pw, row.password_hash)) throw new Fail(SAME_PW);
  await savePassword(u, pw, owner, u.sid); // this device stays signed in
  await audit({ actor: u.id, type: owner ? "platform" : "user", action: "auth.password_changed" });
  return { ok: "Password changed. Other devices have been signed out." };
}
export const changePassword = act(async (_p: Result, fd: FormData) => {
  return changeOwn(await requireUser(), fd, false); // fully signed in, two-step code included
});
export const ownerChangePassword = act(async (_p: Result, fd: FormData) => {
  const u = await currentOwner();
  if (!u?.mfa_ok) throw new Fail("Not allowed.");
  return changeOwn(u, fd, true);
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
