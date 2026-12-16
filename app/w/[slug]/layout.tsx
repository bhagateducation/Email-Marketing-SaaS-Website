import Link from "next/link";
import { cookies } from "next/headers";
import { KeyRound, LifeBuoy, LogOut, TriangleAlert } from "lucide-react";
import { myWorkspaces, wsCtx } from "@/lib/auth";
import { one, run } from "@/lib/db";
import { canSend } from "@/lib/mail";
import { ROLES } from "@/lib/perm";
import { fmtDate, KINDS, PREMIUM_PAGES } from "@/lib/pure";
import { landingHref, navFor } from "@/lib/nav";
import { Logo, LogoMark, ThemeScript } from "@/components/ui";
import { ScopeBanner } from "@/components/scope-picker";
import { readScope } from "@/lib/scope";
import { JumpSelect, Shell } from "@/components/client";
import { Notices } from "@/components/shell/notices";
import type { ShellGroup } from "@/components/shell/nav-list";
import { logout, ownerLogout } from "@/app/actions/auth";
import { endSupport } from "@/app/actions/admin";
import { SendProgress } from "@/components/send-progress";
import { FREE_LIMITS } from "@/lib/plan-limits";

/** Your business's own icon in the browser tab, when it uploaded one. Uses the request's wsCtx (no extra read); if that
 * fails (signed out, not found) the layout below raises the same redirect or 404. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await wsCtx((await params).slug).catch(() => null);
  const icon = ctx?.brand.icon;
  return icon ? { icons: { icon } } : {};
}

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsCtx(slug);
  const { ws, user } = ctx;
  const base = `/${slug}`;
  // The layout's own reads run side by side.
  const [others, pwNotice, scope, failedNow] = await Promise.all([
    myWorkspaces(user.id),
    // One-time alert after the platform owner reset this person's password: shown once, then cleared.
    ctx.support ? null : one("SELECT password_notice FROM users WHERE id=? AND password_notice IS NOT NULL", [user.id]).catch((e) => { console.error("[layout] password notice", e); return null; }).then((r) => r?.password_notice as string | undefined), // a one-time notice; its check failing must not close the panel
    readScope(),
    // Alert when the mail account starts rejecting emails, so a stopped sender is noticed within the hour, not days later.
    // The banner must never take the whole panel down, but a failed check is shown (and logged), not read as "no failures": -1 = could not check.
    ctx.can("campaigns.manage") ? one("SELECT COUNT(*) n FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)", [ws.id])
      .then((r) => Number(r?.n ?? 0), (e) => { console.error("[layout] failed-email check", e); return -1; }) : 0,
  ]);
  if (pwNotice) await run("UPDATE users SET password_notice=NULL WHERE id=?", [user.id]);
  const tz = ws.timezone;
  // Menu from lib/nav.ts. A section the person can open only part of links to that part (landingHref); the section's own
  // path stays in `match` so it is still highlighted there.
  const groups: ShellGroup[] = navFor(ctx.can).map(({ group, items }) => ({
    group,
    items: items.map((e) => {
      const href = landingHref(e, ctx.can);
      return { href, label: e.label, icon: e.icon, match: href === e.href ? e.match : [e.href, ...(e.match ?? [])], locked: ctx.access === "free" && e.href in PREMIUM_PAGES };
    }),
  }));
  const jar = await cookies();

  const scopeLabel = KINDS.find(([k]) => k === scope)?.[1];
  const billingNote =
    ws.status === "pending" ? "Choose a plan to activate this workspace."
    : ws.status === "trialing" && ctx.access === "full" ? `Free trial ends ${fmtDate(ws.trial_ends_at, tz)}.`
    : ws.status === "past_due" && ctx.access === "full" ? `Your last payment failed. Update your payment method before ${fmtDate(ws.grace_ends_at, tz)} to avoid interruption.`
    : ws.cancel_at_period_end && ctx.access === "full" ? `Your subscription ends on ${fmtDate(ws.current_period_end, tz)}.`
    : ctx.access === "free" ? `Free plan: ${FREE_LIMITS.contacts.toLocaleString("en-IN")} students, email sending without a plan cap, ${FREE_LIMITS.pages} landing page${FREE_LIMITS.pages === 1 ? "" : "s"}. Ads reports, automations and growth tools unlock with a paid plan.` : "";

  const billingBad = !!billingNote && (ctx.access === "blocked" || ws.status === "past_due");
  const billing = billingNote ? (
    <div className="notice" data-tone={billingBad ? "bad" : "info"} role="status">
      <TriangleAlert /><span>{billingNote}</span>
      {ctx.can("billing.manage") && <Link href={`${base}/billing`} className={ctx.access === "free" ? "btn-primary btn-sm ml-auto" : "ml-auto font-semibold underline"}>{ctx.access === "free" ? "Upgrade now" : "Go to billing"}</Link>}
    </div>
  ) : null;

  return (
    <><ThemeScript />
    <Shell
      groups={groups} base={base} name={ws.name} live={slug} initialRail={jar.get("nav_pin")?.value === "0"}
      brand={<Link href={base} className="block min-w-0"><Logo name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      mark={<Link href={base} aria-label={ws.name}><LogoMark name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      search={ctx.can("leads.view") ? { action: `${base}/leads`, placeholder: "Find a student: name, email or phone" } : undefined}
      switcher={others.length > 1 ? <JumpSelect label="Switch workspace" value={base} options={others.map((o) => [`/${o.slug}`, o.name] as [string, string])} /> : undefined}
      footer={
        <>
          <div className="side-user">
            <span className="side-avatar" aria-hidden>{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="side-label min-w-0 flex-1"><div className="truncate text-sm font-bold text-ink">{user.name}</div><div className="truncate text-xs text-mute">{ctx.support ? "Platform support" : ROLES[ctx.role]?.label ?? ctx.role}</div></div>
            {/* Account and Sign out sit beside the name, so the menu above gets their two rows. In a support view the person is
                an owner: no client account page, and Sign out ends the owner session. */}
            <div className="side-user-acts">
              {!ctx.support && <Link href="/account" title="My account" aria-label="My account" className="icon-btn"><KeyRound aria-hidden /></Link>}
              <form action={ctx.support ? ownerLogout : logout}><button title="Sign out" aria-label="Sign out" className="icon-btn"><LogOut aria-hidden /></button></form>
            </div>
          </div>
        </>
      }
      notices={
        // Most serious first (Notices also sorts by tone and shows two): alerts, support view, warnings, then information.
        <Notices>
          {failedNow >= 10 && (
            <div className="notice" data-tone="bad" role="alert">
              <TriangleAlert /><span><b>{failedNow} emails failed in the last hour.</b> Your email account may be blocked or out of limit. Check the reason, then retarget the students who missed out.</span>
              <Link href={`${base}/reports?range=today`} className="btn-primary btn-sm ml-auto">See why</Link>
            </div>
          )}
          {billingBad && billing}
          {ctx.support && (
            <div className="notice" data-tone="support" role="status">
              <LifeBuoy />
              <span><b>Support view</b> by {user.name} ({user.email}). Reason: {ctx.support.reason}. Every action here is logged. Ends {fmtDate(ctx.support.expires_at, tz, true)}.</span>
              <form action={endSupport.bind(null, ws.id)} className="ml-auto"><button className="btn btn-sm">End support view</button></form>
            </div>
          )}
          {pwNotice && (
            <div className="notice" data-tone="warn" role="alert">
              <KeyRound /><span><b>Password reset.</b> {pwNotice}</span>
              <Link href="/account" className="btn btn-sm ml-auto">Change password</Link>
            </div>
          )}
          {failedNow === -1 && (
            <div className="notice" data-tone="warn" role="status"><TriangleAlert />Could not check for failed emails just now. Reload the page in a minute.</div>
          )}
          {!canSend(ws) && (
            <div className="notice" data-tone="warn" role="status">
              <TriangleAlert /><span><b>Emails are off</b> until you connect your own email account (for example admissions@yourinstitute.in). It takes 2 minutes.</span>
              {ctx.can("settings.manage") && <Link href={`${base}/integrations/email`} className="btn-primary btn-sm ml-auto">Connect email</Link>}
            </div>
          )}
          {ctx.can("campaigns.manage") && <SendProgress slug={slug} compact tz={ws.timezone} />}
          {scopeLabel && <ScopeBanner label={scopeLabel} />}
          {!billingBad && billing}
        </Notices>
      }
    >
      {children}
    </Shell></>
  );
}
