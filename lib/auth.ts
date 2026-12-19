import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { one, q, run, pj, type Row } from "./db";
import { accessFor, ipFrom, randomToken, sha256, type Access } from "./pure";
import { ROLES, supportPerms, type Perm, type PlatformPerm } from "./perm";
import { platformFlag, sessionCookie } from "./auth-rules";

export class Fail extends Error {}
export type Result = { ok?: string; error?: string } | undefined;

// Wraps a server action: expected failures become a message, everything else (including redirects) propagates.
export function act<A extends unknown[]>(fn: (...a: A) => Promise<Result | void>) {
  return async (...a: A): Promise<Result> => {
    try {
      return (await fn(...a)) ?? { ok: "Saved" };
    } catch (e) {
      if (e instanceof Fail) return { error: e.message };
      throw e;
    }
  };
}

/**
 * The visitor's IP, used by login and form rate limits. Which header can be trusted depends on the host's proxy, so IP_FROM picks it:
 * "real" (default): X-Real-IP, which Hostinger's proxy overwrites (checked 28 Nov 2026: a faked header was replaced) · "first": first X-Forwarded-For entry (a visitor can fake it) · "last": the entry our proxy appended · "cf": CF-Connecting-IP.
 * Admin → System shows what this server receives, to choose the right one.
 */
export async function clientIp() {
  return ipFrom(await headers(), process.env.IP_FROM);
}
export { ipFrom };

export async function rateLimit(key: string, max: number, windowSec: number) {
  await run(
    `INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))
     ON DUPLICATE KEY UPDATE n = IF(reset_at < UTC_TIMESTAMP(), 1, n + 1), reset_at = IF(reset_at < UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND), reset_at)`,
    [key, windowSec, windowSec],
  );
  const r = await one("SELECT n FROM rate_limits WHERE k=?", [key]);
  if (r && r.n > max) throw new Fail("Too many attempts. Please wait a few minutes and try again.");
}

export async function audit(a: { actor?: number | null; type?: "user" | "platform" | "system"; ws?: number | null; action: string; target?: string; reason?: string; meta?: unknown }) {
  let ip = "system";
  try { ip = await clientIp(); } catch { /* outside a request (jobs) */ }
  await run("INSERT INTO audit_logs (actor_id, actor_type, workspace_id, action, target, reason, meta, ip) VALUES (?,?,?,?,?,?,?,?)", [
    a.actor ?? null, a.type ?? "user", a.ws ?? null, a.action, a.target ?? null, a.reason ?? null, a.meta ? JSON.stringify(a.meta) : null, ip,
  ]);
}

// Client and owner accounts are separate rows with separate cookies: signing in or out of one never touches the other.
const cookieOf = sessionCookie;

export async function createSession(userId: number, platform: boolean) {
  const token = randomToken(32);
  const hours = platform ? 12 : 24 * 30;
  await run("INSERT INTO sessions (id, user_id, expires_at, ip) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR), ?)", [sha256(token), userId, hours, await clientIp()]);
  (await cookies()).set(cookieOf(platform), token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: hours * 3600 });
}
export async function destroySession(platform: boolean) {
  const jar = await cookies();
  const t = jar.get(cookieOf(platform))?.value;
  if (t) await run("DELETE FROM sessions WHERE id=?", [sha256(t)]);
  jar.delete(cookieOf(platform));
}

export type User = { id: number; email: string; name: string; is_platform: number; platform_perms: string[]; totp_enabled: number; mfa_ok: number; sid: string };

// A cookie only counts for its own kind of account, so an owner session can never act as a client and the other way round.
async function readSession(platform: boolean): Promise<User | null> {
  const t = (await cookies()).get(cookieOf(platform))?.value;
  if (!t) return null;
  const r = await one(
    `SELECT u.id, u.email, u.name, u.is_platform, u.platform_perms, u.totp_enabled, s.mfa_ok, s.id sid
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id=? AND s.expires_at > UTC_TIMESTAMP() AND u.disabled = 0 AND u.is_platform = ?`,
    [sha256(t), platformFlag(platform)],
  );
  return r ? ({ ...r, platform_perms: pj<string[]>(r.platform_perms, []) } as User) : null;
}
/** The signed-in client (institute) account, from the client cookie. */
export const currentUser = cache(() => readSession(false));
/** The signed-in owner/staff account, from the owner cookie. */
export const currentOwner = cache(() => readSession(true));

/** Auth context is request-scoped via React cache, so permission writes are visible on the next request. */
export function bumpAuth(_wsId: number) { /* request cache expires at the end of this request */ }

export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  // Optional two-step sign-in: a member who turned it on must pass the code in each new session.
  if (u.totp_enabled && !u.mfa_ok) redirect("/login/verify");
  return u;
}

// Platform staff must have completed TOTP in this session before any Super Admin access.
export async function adminCtx(perm?: PlatformPerm) {
  const user = await currentOwner();
  if (!user?.is_platform) notFound(); // never point strangers to a sign-in page
  if (!user.mfa_ok) redirect("/admin/mfa");
  const can = (p: PlatformPerm) => user.platform_perms.includes(p);
  if (perm && !can(perm)) redirect("/admin/restricted");
  return { user, can };
}

export type Ws = Row & { id: number; slug: string; name: string; timezone: string; status: string };
export type WsCtx = {
  user: User; ws: Ws; role: string; access: Access; support: Row | null;
  can: (p: Perm) => boolean; brand: { color?: string; logo?: string; icon?: string; tagline?: string; phone?: string; email?: string; website?: string; address?: string; about?: string; mail?: { header?: string; accent?: string; bg?: string; signature?: string; footer?: string; foot?: import("./kinds").Foot } }; sender: Row;
};

// Every workspace page and action goes through here: membership (or an open support session) is re-read on each
// request, so revoking a member or ending support takes effect immediately.
export const wsCtx = cache(async (slug: string): Promise<WsCtx> => {
  // The client cookie comes first. Owner/staff are never members: they get in only through an open, audited support session.
  // A client cookie that is not a member here falls through to the owner cookie, so support still opens in a browser
  // that is also signed in to some other client account.
  const [client, owner] = await Promise.all([currentUser(), currentOwner()]);
  if (!client && !owner) redirect("/login");
  // Resolve membership and custom grants in the same snapshot as the workspace.
  // LEFT JOIN keeps the workspace available to the audited support path below.
  const row = await one<Ws & { memberRole: string | null; grantsJson: string | null }>(
    `SELECT w.*, m.role memberRole, pg.permissions grantsJson FROM workspaces w
     LEFT JOIN memberships m ON m.workspace_id=w.id AND m.user_id=? AND m.status='active'
     LEFT JOIN permission_groups pg ON pg.workspace_id=w.id AND pg.id=m.group_id AND m.role='custom'
     WHERE w.slug=?`,
    [client?.id ?? null, slug],
  );
  if (!row) notFound();
  const { memberRole, grantsJson, ...ws } = row;
  const user = memberRole !== null ? await requireUser() : (owner ?? client)!;
  let perms: Perm[] = [], role = "", support: Row | null = null;
  if (memberRole !== null) {
    role = memberRole;
    perms = role === "custom" ? pj<Perm[]>(grantsJson, []) : ROLES[role]?.perms ?? [];
  } else if (owner?.mfa_ok) {
    support = await one("SELECT * FROM support_sessions WHERE staff_id=? AND workspace_id=? AND ended_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1", [user.id, ws.id]);
    if (!support) notFound();
    role = "support";
    perms = supportPerms(user.platform_perms);
  } else notFound();
  const access = accessFor(ws as never);
  if (access === "blocked" && !support) redirect("/suspended");
  return { user, ws, role, access, support, can: (p) => perms.includes(p), brand: pj(ws.brand, {}), sender: pj(ws.sender, {}) };
});

/** Page guard. */
export async function wsPage(slug: string, perm?: Perm) {
  const ctx = await wsCtx(slug);
  if (perm && !ctx.can(perm)) redirect(`/${slug}/restricted`);
  if (ctx.support) await audit({ actor: ctx.user.id, type: "platform", ws: ctx.ws.id, action: "support.view", target: perm ?? "workspace", reason: ctx.support.reason });
  return ctx;
}

const PREMIUM_PERMS: Perm[] = ["automations.manage", "offers.manage", "scholarships.review"];
/** Action guard: permission, plus write access unless the action is part of billing recovery. */
export async function wsAction(slug: string, perm: Perm, action: string, opts: { allowReadonly?: boolean; premium?: boolean; target?: string } = {}) {
  const ctx = await wsCtx(slug);
  if (!ctx.can(perm)) throw new Fail("You do not have permission to do this.");
  // Free workspaces keep the basics (within the free limits); premium tools need a paid plan.
  if (ctx.access === "free" && !opts.allowReadonly && (opts.premium || PREMIUM_PERMS.includes(perm))) throw new Fail("This feature is part of the paid plans. Choose a plan on Billing to unlock it.");
  if (ctx.support) await audit({ actor: ctx.user.id, type: "platform", ws: ctx.ws.id, action: `support.${action}`, target: opts.target, reason: ctx.support.reason });
  return ctx;
}

export async function myWorkspaces(userId: number) {
  return q("SELECT w.id, w.slug, w.name, w.status, m.role FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=? AND m.status='active' ORDER BY w.name", [userId]);
}

// Form helpers
export const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const n = (fd: FormData, k: string) => { const v = s(fd, k); return v === "" ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null; };
export const d = (fd: FormData, k: string) => { const v = s(fd, k); const t = v ? new Date(v) : null; return t && !isNaN(+t) ? t : null; };
