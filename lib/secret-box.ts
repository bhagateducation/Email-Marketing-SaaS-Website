import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

// Never encrypt or sign with a guessable key in production: stop instead of falling back.
export const appSecret = () => {
  const v = process.env.APP_SECRET;
  if (v) return v;
  if (process.env.NODE_ENV === "production") throw new Error("APP_SECRET is not set");
  return "dev";
};
// Stored secrets (mailbox passwords, API keys) use their own key, derived for this one purpose, so it is never the key behind link signatures.
// Values saved before "v2." used the plain hash of APP_SECRET; they still open, and are rewritten with the new key the next time they are saved.
// Key rotation: put the new value in APP_SECRET and the old one(s) in APP_SECRET_OLD (comma separated). Old secrets still open stored values
// and still accept links in emails already sent; at the next start every stored secret is rewritten with the new key (lib/rotate.ts).
export const secrets = () => [appSecret(), ...(process.env.APP_SECRET_OLD ?? "").split(",").map((x) => x.trim()).filter(Boolean)];
const keyOf = (secret: string) => createHmac("sha256", secret).update("stored-secrets:v2").digest();
const legacyKeyOf = (secret: string) => createHash("sha256").update(secret).digest();
function open(body: string, k: Buffer) {
  const [iv, tag, enc] = body.split(".").map((b) => Buffer.from(b, "base64url"));
  const d = createDecipheriv("aes-256-gcm", k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
export function encrypt(text: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(appSecret()), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return "v2." + [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function decrypt(blob: string) {
  const v2 = blob.startsWith("v2."), body = v2 ? blob.slice(3) : blob;
  let last: unknown;
  for (const s of secrets()) { try { return open(body, v2 ? keyOf(s) : legacyKeyOf(s)); } catch (e) { last = e; } } // the wrong key fails its auth tag
  throw last;
}
/** True when a stored secret is already locked with the current key, so there is nothing to rewrite. */
export function onCurrentKey(blob: string) {
  if (!blob.startsWith("v2.")) return false;
  try { open(blob.slice(3), keyOf(appSecret())); return true; } catch { return false; }
}


/**
 * Webhook secrets (Appx, generic webhook, Razorpay) are stored encrypted with the app key, like mailbox passwords, so a copy of
 * the database alone cannot be used to forge payments or students. Every read goes through openSecret and every write through
 * sealSecret; values saved before this change are plain text, still accepted, and sealed at the next start (lib/rotate.ts).
 */
export const sealSecret = (v: string | undefined) => (v ? encrypt(v) : "");
export function openSecret(v: unknown): string {
  if (typeof v !== "string" || !v) return "";
  if (!v.startsWith("v2.")) return v; // saved before secrets were sealed
  try { return decrypt(v); } catch { return ""; } // no key opens it: callers must reject rather than treat it as "no secret"
}
