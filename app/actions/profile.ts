"use server";
// Your own account: name and mobile, email change with a code sent to the new address, set or change password.
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { one, run } from "@/lib/db";
import { act, audit, currentOwner, Fail, rateLimit, requireUser, s, type Result, type User } from "@/lib/auth";
import { escapeHtml, hashPassword, isEmail, sha256, verifyPassword } from "@/lib/pure";
import { sendSystem } from "@/lib/mail";
import { passwordProblem, platformFlag, tokenKinds } from "@/lib/auth-rules";

// A session that passed the password but not the two-step code may not change the account.
const me = requireUser;
const meOwner = async () => {
  const u = await currentOwner();
  if (!u?.mfa_ok) throw new Fail("Not allowed.");
  return u;
};
const checkPassword = (pw: string) => {
  const e = passwordProblem(pw);
  if (e) throw new Fail(e);
};
/** Indian or international mobile: digits with an optional +, 8 to 15 digits. Empty clears it. */
async function cleanPhone(v: string) {
  const p = v.replace(/[\s()-]/g, "");
  if (p && !/^\+?\d{8,15}$/.test(p)) throw new Fail("Enter a valid mobile number, for example +91 98765 43210.");
  return p;
}
const codeKey = (uid: number, code: string) => sha256(`email-change:${uid}:${code.replace(/\s/g, "")}`);

export const saveProfile = act(async (_p: Result, fd: FormData) => {
  const u = await me();
  const name = s(fd, "name").slice(0, 120);
  if (!name) throw new Fail("Enter your name.");
  await run("UPDATE users SET name=?, phone=? WHERE id=?", [name, await cleanPhone(s(fd, "phone")), u.id]);
  await audit({ actor: u.id, action: "account.profile_saved" });
  revalidatePath("/", "layout"); // the header shows the new name at once
  return { ok: "Profile saved." };
});

/** First password for an account that has none (created by the team or by invite link). */
export const setPassword = act(async (_p: Result, fd: FormData) => {
  const u = await me();
  const row = await one("SELECT password_hash FROM users WHERE id=?", [u.id]);
  if (row?.password_hash) throw new Fail("You already have a password. Use Change password.");
  const pw = s(fd, "password");
  checkPassword(pw);
  if (pw !== s(fd, "confirm")) throw new Fail("The two passwords do not match.");
  await run("UPDATE users SET password_hash=? WHERE id=?", [hashPassword(pw), u.id]);
  await audit({ actor: u.id, action: "auth.password_set" });
  return { ok: "Password set. Use it with your email to sign in." };
});

/** Step 1: checks the password and sends a 6-digit code to the NEW address. The email only changes once that code is entered. */
async function startEmailChange(u: User, fd: FormData, owner: boolean) {
  await rateLimit(`email-change:${u.id}`, 4, 900);
  const to = s(fd, "email").toLowerCase();
  if (!isEmail(to)) throw new Fail("Enter a valid email address.");
  if (to === u.email) throw new Fail("That is already your email.");
  const row = await one("SELECT password_hash FROM users WHERE id=?", [u.id]);
  if (row?.password_hash && !verifyPassword(s(fd, "current"), row.password_hash)) throw new Fail("Your current password is not correct.");
  if (await one("SELECT id FROM users WHERE email=? AND is_platform=?", [to, platformFlag(owner)])) throw new Fail("Another account already uses that email.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await dropEmailChange(u, owner);
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))", [tokenKinds(owner).email, codeKey(u.id, code), u.email, JSON.stringify({ to })]);
  await sendSystem(to, `Your code: ${code}`, `<p>Enter this code in your panel to make this your sign-in email:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in 15 minutes. If you did not ask for this, ignore this email.</p>`);
  revalidatePath(owner ? "/admin/account" : "/account");
  return { ok: `Code sent to ${to}. Enter it below.` };
}

async function finishEmailChange(u: User, fd: FormData, owner: boolean) {
  await rateLimit(`email-change-code:${u.id}`, 6, 900);
  const t = await one("SELECT id, data FROM tokens WHERE kind=? AND token_hash=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [tokenKinds(owner).email, codeKey(u.id, s(fd, "code")), u.email]);
  if (!t) throw new Fail("That code is not correct or has expired.");
  const to = String(JSON.parse(t.data || "{}").to ?? "");
  if (!isEmail(to) || (await one("SELECT id FROM users WHERE email=? AND is_platform=?", [to, platformFlag(owner)]))) throw new Fail("That email cannot be used any more. Start again.");
  await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE id=?", [t.id]);
  await run("UPDATE users SET email=?, email_verified_at=UTC_TIMESTAMP() WHERE id=?", [to, u.id]);
  if (owner) await run("DELETE FROM sessions WHERE user_id=? AND id<>?", [u.id, u.sid]); // other devices sign in again with the new email
  await audit({ actor: u.id, ...(owner ? { type: "platform" as const } : {}), action: "account.email_changed", meta: { from: u.email, to } });
  await sendSystem(u.email, "Your sign-in email was changed", `<p>Hi ${escapeHtml(u.name || "there")},</p><p>Your account now signs in with <b>${escapeHtml(to)}</b> instead of this address. If this was not you, contact support right away.</p>`).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: `Email changed. Sign in with ${to} from now on.` };
}

const dropEmailChange = (u: User, owner: boolean) => run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind=? AND email=? AND used_at IS NULL", [tokenKinds(owner).email, u.email]);
async function cancelEmailChange(u: User, owner: boolean) {
  await dropEmailChange(u, owner);
  revalidatePath(owner ? "/admin/account" : "/account");
  return { ok: "Email change cancelled." };
}

export const emailChangeStart = act(async (_p: Result, fd: FormData) => startEmailChange(await me(), fd, false));
export const emailChangeVerify = act(async (_p: Result, fd: FormData) => finishEmailChange(await me(), fd, false));
export const emailChangeCancel = act(async () => cancelEmailChange(await me(), false));
// The same steps for the owner panel account, which is a separate account even when a client login has the same email.
export const ownerEmailStart = act(async (_p: Result, fd: FormData) => startEmailChange(await meOwner(), fd, true));
export const ownerEmailVerify = act(async (_p: Result, fd: FormData) => finishEmailChange(await meOwner(), fd, true));
export const ownerEmailCancel = act(async () => cancelEmailChange(await meOwner(), true));
