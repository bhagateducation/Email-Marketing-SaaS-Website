import { one, run, tx } from "./db";
import { Fail } from "./auth";
import { tokenKinds } from "./auth-rules";
import { hashPassword, newTotpSecret, randomToken, sha256 } from "./pure";
import { passwordAlert } from "./mail";

export async function issueToken(kind: string, email: string, data: unknown, hours: number) {
  const token = randomToken(24);
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES (?,?,?,?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))", [kind, sha256(token), email, JSON.stringify(data ?? {}), hours]);
  return token;
}
/** A live token by its stored hash, without using it up (so a failed check after it does not burn the link or code). */
export const peekToken = (kind: string, hash: string) => one("SELECT * FROM tokens WHERE token_hash=? AND kind=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [hash, kind]);
/** Single use: the UPDATE only succeeds once, even if two requests race. */
export const burnToken = async (id: number) => (await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE id=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [id])).affectedRows === 1;
export async function consumeToken(kind: string, token: string) {
  const t = await peekToken(kind, sha256(token));
  return t && (await burnToken(t.id)) ? t : null;
}

/** Sets a new password on one account (client or owner row), signs out its other sessions and emails a security alert.
 *  `notice` is shown once in the client panel (an owner reset); a self-change clears any old notice. */
export async function savePassword(u: { id: number; email: string }, pw: string, owner: boolean, keepSid = "", notice: string | null = null, alert = true, resetTokenId?: number) {
  await tx(async () => {
    if (resetTokenId && !(await burnToken(resetTokenId))) throw new Fail("This reset link was already used. Request a new one.");
    await run("UPDATE users SET password_hash=?, email_verified_at=COALESCE(email_verified_at, UTC_TIMESTAMP()), password_notice=? WHERE id=?", [hashPassword(pw), notice, u.id]);
    await run("DELETE FROM sessions WHERE user_id=? AND id<>?", [u.id, keepSid]);
    if (resetTokenId) {
      const kinds = tokenKinds(owner);
      await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE kind IN (?,?) AND email=? AND used_at IS NULL", [kinds.link, kinds.code, u.email]);
    }
  });
  if (alert) await passwordAlert(u.email, owner);
}
export async function ensureTotpSecret(userId: number) {
  const u = await one("SELECT totp_secret, totp_enabled FROM users WHERE id=?", [userId]);
  if (u?.totp_secret) return { secret: u.totp_secret as string, enabled: !!u.totp_enabled };
  const secret = newTotpSecret();
  await run("UPDATE users SET totp_secret=? WHERE id=? AND totp_secret IS NULL", [secret, userId]);
  return { secret, enabled: false };
}
