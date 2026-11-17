import { one, run } from "./db";
import { newTotpSecret, randomToken, sha256 } from "./pure";

export async function issueToken(kind: string, email: string, data: unknown, hours: number) {
  const token = randomToken(24);
  await run("INSERT INTO tokens (kind, token_hash, email, data, expires_at) VALUES (?,?,?,?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))", [kind, sha256(token), email, JSON.stringify(data ?? {}), hours]);
  return token;
}
/** Single use: the UPDATE only succeeds once, even if two requests race. */
export async function consumeToken(kind: string, token: string) {
  const t = await one("SELECT * FROM tokens WHERE token_hash=? AND kind=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [sha256(token), kind]);
  if (!t) return null;
  const r = await run("UPDATE tokens SET used_at=UTC_TIMESTAMP() WHERE id=? AND used_at IS NULL", [t.id]);
  return r.affectedRows ? t : null;
}
export async function ensureTotpSecret(userId: number) {
  const u = await one("SELECT totp_secret, totp_enabled FROM users WHERE id=?", [userId]);
  if (u?.totp_secret) return { secret: u.totp_secret as string, enabled: !!u.totp_enabled };
  const secret = newTotpSecret();
  await run("UPDATE users SET totp_secret=? WHERE id=? AND totp_secret IS NULL", [secret, userId]);
  return { secret, enabled: false };
}
