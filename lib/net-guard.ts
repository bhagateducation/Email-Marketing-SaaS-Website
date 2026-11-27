import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Ports a mail server answers on. Anything else would let a business probe other services through the panel. */
export const SMTP_PORTS = [25, 465, 587, 2525];

/** True for addresses inside a private, loopback, link-local or otherwise non-public network. */
export function isPrivateIp(ip: string) {
  const v = ip.toLowerCase().replace(/^::ffff:/, ""); // IPv4 written as IPv6
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
}

/**
 * Refuses a mail server name the business typed if it points into a private network (our own server, the database, the hosting LAN).
 * Checked when the address is saved and again before each connection, since the name could later be pointed elsewhere.
 */
const seen = new Map<string, { at: number; err: string | null }>(); // shortcut: per server process; enough since a check is cheap to redo
export async function assertPublicMailHost(host: string) {
  const h = host.trim().toLowerCase(), hit = seen.get(h);
  // A good answer is reused for 5 minutes, a bad one for 1, so sending a batch does not look the name up for every email.
  if (hit && Date.now() - hit.at < (hit.err ? 60_000 : 300_000)) { if (hit.err) throw new Error(hit.err); return; }
  try { await checkHost(h); seen.set(h, { at: Date.now(), err: null }); } catch (e) { seen.set(h, { at: Date.now(), err: (e as Error).message }); throw e; }
  if (seen.size > 500) seen.clear();
}
async function checkHost(h: string) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || h.endsWith(".local") || h.endsWith(".internal") || h === "localhost") throw new Error(`"${h}" is not a public mail server name, for example smtp.hostinger.com.`);
  const addrs = await lookup(h, { all: true }).catch(() => { throw new Error(`The mail server ${h} was not found.`); });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error(`The mail server ${h} points to a private network address and cannot be used.`);
}
