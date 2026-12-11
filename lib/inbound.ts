// Everything that receives calls from outside (webhooks, the Google Ads script, AI agents) goes through these two guards.
//  - readBody (lib/body.ts): reads at most `max` bytes off the stream and stops there.
//  - inboundGate / badToken: a cap per IP across every link, and a lockout for an IP that keeps trying links that do not
//    exist, so nobody can guess endpoint tokens or flood one business's endpoint to slow the others.
import { clientIp, rateLimit } from "./auth";
import { one } from "./db";

export { readBody, TooLarge } from "./body";

const PER_IP = 1200, BAD_MAX = 30, BAD_WINDOW = 600;
/** Throws when this IP is over its overall limit or is locked out for trying unknown links. */
export async function inboundGate(kind: string) {
  const ip = await clientIp();
  const bad = await one("SELECT n FROM rate_limits WHERE k=? AND reset_at > UTC_TIMESTAMP()", [`inbad:${ip}`]);
  if (bad && Number(bad.n) >= BAD_MAX) throw new Error("locked");
  await rateLimit(`in:${ip}`, PER_IP, 60);
  await rateLimit(`in:${kind}:${ip}`, PER_IP, 60);
}
/** Counts one call to a link that does not exist (or a wrong secret) against this IP. */
export async function badToken() {
  await rateLimit(`inbad:${await clientIp()}`, Number.MAX_SAFE_INTEGER, BAD_WINDOW).catch(() => {});
}
export const tooMany = () => Response.json({ status: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
export const tooLarge = () => Response.json({ status: "rejected", message: "payload too large" }, { status: 413 });
