import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { one, q, run, pj, onWatchedWrite, type Row } from "./db";
import { ttlCache } from "./memo";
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
  if (t) { await run("DELETE FROM sessions WHERE id=?", [sha256(t)]); dropAuthSession(sha256(t)); }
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

/*
 * Workspace access cache. What a signed-in session may do in a workspace (the workspace row, its membership, role and
 * permission group, or the open support session) is kept for 15 seconds, keyed by the session ids of both cookies and the
 * slug, so clicking around does not repeat those reads (one JOIN on a miss). Rules:
 * - The session itself is read on every request (currentUser/currentOwner): expiry, sign-out, a disabled account and the
 *   two-step sign-in check (requireUser / owner mfa_ok) are never served from here.
 * - Only a successful result is kept; not found, the sign-in redirect and /suspended are worked out again each time.
 * - Access (paid/free/blocked) is computed per request from the kept row, so a trial or period that ends is seen at once;
 *   a kept support session is re-checked against its expiry on every request.
 * - Any write to workspaces, memberships, permission_groups or support_sessions drops the copy (lib/db.ts reports them), and
 *   team, role, group, suspend and support actions also call bumpAuth(wsId) explicitly. Signing out drops that session's entries.
 * - Per server process: Hostinger runs one Node process. With several processes each one could serve a copy up to 15 s old.
 */
type AuthEntry = { ws: Ws; viaClient: boolean; role: string; perms: Perm[] | null; support: Row | null };
const AUTH_TTL_MS = 15_000;
// On globalThis: Next may load this file more than once in one process (page, route handler and action bundles), and a
// bumpAuth from an action must clear the copy a route handler reads.
const ga = globalThis as unknown as { __authCache?: ReturnType<typeof ttlCache<string, AuthEntry>>; __authGen?: { n: number } };
const authCache = (ga.__authCache ??= ttlCache<string, AuthEntry>(AUTH_TTL_MS));
const authKey = (clientSid: string, ownerSid: string, slug: string) => `${clientSid}|${ownerSid}|${slug}`;
const authGen = (ga.__authGen ??= { n: 0 }); // a drop while a miss is being read: that read must not be kept
const dropAuth = (pred: (k: string, e: AuthEntry | undefined) => boolean) => {
  authGen.n++;
  authCache.drop((k) => pred(k, authCache.get(k)));
};
/** Forget every kept access decision for one workspace: call after any membership, role, group, permission, status or support change. */
export function bumpAuth(wsId: number) { dropAuth((_k, e) => !e || e.ws.id === wsId); }
/** Forget the kept access decisions of one session (by session row id, the sha256 of its cookie), e.g. on sign-out. */
export function dropAuthSession(sid: string) { dropAuth((k) => k.split("|").slice(0, 2).includes(sid)); }
// Safety net: a write from any code path to the tables behind the decision drops everything (it refills with one query).
onWatchedWrite("auth", () => dropAuth(() => true));

/** Reads the workspace, the client's active membership and its permission group in one query. */
async function readWsAccess(slug: string, client: User | null) {
  const r = await one(
    `SELECT w.*, m.role AS __m_role, m.group_id AS __m_group, g.permissions AS __g_perms
     FROM workspaces w
     LEFT JOIN memberships m ON m.workspace_id = w.id AND m.user_id = ? AND m.status = 'active'
     LEFT JOIN permission_groups g ON g.id = m.group_id AND g.workspace_id = w.id
     WHERE w.slug = ?`,
    [client?.id ?? 0, slug],
  );
  if (!r) return null;
  const { __m_role, __m_group, __g_perms, ...ws } = r;
  const m = client && __m_role != null ? { role: String(__m_role), group_id: __m_group as number | null } : null;
  return { ws: ws as Ws, m, groupPerms: __g_perms as unknown };
}

// Every workspace page and action goes through here. The session is re-read on each request; membership (or an open
// support session) comes from the 15-second cache above, which every change to it drops, so revoking a member or ending
// support takes effect at once.
export const wsCtx = cache(async (slug: string): Promise<WsCtx> => {
  // The client cookie comes first. Owner/staff are never members: they get in only through an open, audited support session.
  // A client cookie that is not a member here falls through to the owner cookie, so support still opens in a browser
  // that is also signed in to some other client account.
  const client = await currentUser(), owner = await currentOwner();
  if (!client && !owner) redirect("/login");
  const key = authKey(client?.sid ?? "-", owner?.sid ?? "-", slug);
  let e = authCache.get(key);
  if (e?.support && !(new Date(e.support.expires_at) > new Date())) { authCache.drop((k) => k === key); e = undefined; }
  if (!e) {
    const gen = authGen.n;
    const read = await readWsAccess(slug, client);
    if (!read) notFound();
    const { ws, m } = read;
    if (m) {
      let perms: Perm[] | null = null;
      if (m.role === "custom" && m.group_id) perms = pj<Perm[]>(read.groupPerms, []);
      e = { ws, viaClient: true, role: m.role, perms, support: null };
    } else if (owner?.mfa_ok) {
      const support = await one("SELECT * FROM support_sessions WHERE staff_id=? AND workspace_id=? AND ended_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1", [owner.id, ws.id]);
      if (!support) notFound();
      e = { ws, viaClient: false, role: "support", perms: null, support };
    } else notFound();
    if (gen === authGen.n) authCache.set(key, e);
  }
  // Checked on every request, cached or not.
  if (e.viaClient) await requireUser(); // two-step sign-in check
  else if (!owner?.mfa_ok) notFound();
  const user = (e.viaClient ? client : owner)!;
  const perms: Perm[] = e.support ? supportPerms(user.platform_perms) : e.perms ?? ROLES[e.role]?.perms ?? [];
  const ws = { ...e.ws } as Ws;
  const access = accessFor(ws as never);
  if (access === "blocked" && !e.support) redirect("/suspended");
  return { user, ws, role: e.role, access, support: e.support, can: (p) => perms.includes(p), brand: pj(ws.brand, {}), sender: pj(ws.sender, {}) };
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
