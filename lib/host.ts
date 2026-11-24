// Custom domains: an institute can open its panel on its own domain (e.g. panel.myinstitute.com).
import { resolve4, resolveCname } from "node:dns/promises";
import { headers } from "next/headers";
import { one, type Row } from "./db";
import { APP_URL } from "./billing";

export const mainHost = () => new URL(APP_URL()).hostname.toLowerCase();

/** "https://Panel.MyInstitute.com/x" -> "panel.myinstitute.com"; "" when it is not a usable public hostname. */
export function cleanDomain(v: string) {
  const d = v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  return /^(?=.{4,190}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) ? d : "";
}

const cache = new Map<string, { at: number; ws: Row | null }>();
/** The workspace whose verified custom domain this request came in on, or null on the main domain. Cached 60 s. */
export async function hostWorkspace(): Promise<Row | null> {
  const host = ((await headers()).get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!host || host === mainHost() || host === "localhost" || host === "127.0.0.1") return null;
  const hit = cache.get(host);
  if (hit && Date.now() - hit.at < 60_000) return hit.ws;
  const ws = (await one("SELECT id, slug, name, brand FROM workspaces WHERE custom_domain=? AND domain_verified_at IS NOT NULL AND status <> 'suspended'", [host]).catch(() => null)) ?? null;
  cache.set(host, { at: Date.now(), ws });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return ws;
}
export const forgetHost = (domain: string) => cache.delete(domain);

/** Server addresses your business should point its domain at. */
export async function targetIps() {
  return resolve4(mainHost()).catch(() => [] as string[]);
}

/** DNS check: a CNAME to the main domain, or A records that match the main domain's. */
export async function domainPointsHere(domain: string) {
  const main = mainHost();
  const cname = (await resolveCname(domain).catch(() => [] as string[])).map((c) => c.toLowerCase().replace(/\.$/, ""));
  if (cname.includes(main)) return { ok: true, how: `CNAME → ${main}` };
  const [mine, ours] = await Promise.all([resolve4(domain).catch(() => [] as string[]), targetIps()]);
  if (mine.length && mine.every((ip) => ours.includes(ip))) return { ok: true, how: `A → ${mine.join(", ")}` };
  return { ok: false, how: cname.length ? `CNAME → ${cname.join(", ")}` : mine.length ? `A → ${mine.join(", ")}` : "no record found" };
}

/** True once the domain serves this app over HTTPS (DNS, server connection and SSL all done). */
export async function domainLive(domain: string) {
  try {
    const r = await fetch(`https://${domain}/api/domain-check`, { signal: AbortSignal.timeout(8000), cache: "no-store", redirect: "manual" });
    return r.ok && ((await r.json()) as { app?: string }).app === "panel";
  } catch { return false; }
}
