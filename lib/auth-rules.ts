// Pure owner/client sign-in rules (no db or next imports), so `npm test` can check them directly.
import { sha256 } from "./pure.ts";

export const WEAK_PASSWORD = "Use at least 10 characters with letters and numbers.";
/** The message for a too-weak password, or null when it is strong enough. */
export const passwordProblem = (pw: string) => (pw.length < 10 || !/[a-z]/i.test(pw) || !/\d/.test(pw) ? WEAK_PASSWORD : null);

// Client and owner flows use separate token kinds, so a code or link issued for one account never resets the other.
const KINDS = { client: { link: "reset", code: "reset_code", mfa: "mfa_email", email: "email_change" }, owner: { link: "owner_reset", code: "owner_reset_code", mfa: "owner_mfa", email: "owner_email_change" } } as const;
export const tokenKinds = (owner: boolean) => KINDS[owner ? "owner" : "client"];
/** Stored hash of an emailed reset code: bound to the account kind and email. */
export const resetKey = (owner: boolean, email: string, code: string) => sha256(`${owner ? "owner-" : ""}reset-code:${email}:${code.replace(/\s/g, "")}`);
/** users.is_platform value each flow looks up. */
export const platformFlag = (owner: boolean) => (owner ? 1 : 0);
export const sessionCookie = (owner: boolean) => (owner ? "osid" : "sid");
export const afterResetUrl = (owner: boolean) => (owner ? "/cmsone?reset=1" : "/login?reset=1");
export const resetLinkPath = (owner: boolean) => (owner ? "/cmsone/reset/" : "/reset/");
