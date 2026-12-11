import Link from "next/link";
import { cookies } from "next/headers";
import { ToggleRight, BarChart3, BookOpen, ChartPie, Megaphone, Plug, GraduationCap, LayoutDashboard, LayoutTemplate, LifeBuoy, KeyRound, LogOut, Mail, Settings, Tag, TriangleAlert, Users, Workflow, Contact, Rocket, Smartphone, BadgeIndianRupee, Infinity as MetaIcon, Target } from "lucide-react";
import { myWorkspaces, wsCtx } from "@/lib/auth";
import { one, pj, run } from "@/lib/db";
import { canSend } from "@/lib/mail";
import { ROLES, type Perm } from "@/lib/perm";
import { fmtDate, KINDS, PREMIUM_PAGES } from "@/lib/pure";
import { Logo, LogoMark , ThemeScript } from "@/components/ui";
import { ScopeBanner } from "@/components/scope-picker";
import { readScope } from "@/lib/scope";
import { JumpSelect, Shell, type NavItem } from "@/components/client";
import { logout, ownerLogout } from "@/app/actions/auth";
import { endSupport } from "@/app/actions/admin";
import { SendProgress } from "@/components/send-progress";
import { EMAIL_SECTIONS } from "@/components/email-nav";
import { GoogleAdsLogo, MetaMono } from "@/components/brand-icons";
import { FREE_LIMITS } from "@/lib/plan-limits";

// [href, label, icon, permission, colour, section, sub-pages]. A sub-page path starting with "~" is its own page
// (for example ~/leads under Student database); otherwise it is a tab of the item's page. The optional third value is the
// permission a sub-page needs; the item shows when its own permission or any sub-page's permission is held.
type Sub = [string, string, Perm?][];
const NAV: [string, string, typeof Users, Perm | null, string, string, Sub?][] = [
  ["", "Dashboard", LayoutDashboard, null, "indigo", "Overview"],
  ["/appx-analytics", "Analytics", ChartPie, "reports.view", "sky", "Overview", [["", "Overview"], ["?tab=metrics", "All metrics"], ["?tab=revenue", "Revenue"], ["?tab=products", "Products & categories"], ["?tab=students", "Students & funnel"], ["?tab=tests", "Tests"], ["?tab=ads", "Ads & ROI"]]],
  ["/growth", "Growth plan", Rocket, "reports.view", "pink", "Overview"],
  ["/customers", "Student database", Contact, "leads.view", "emerald", "Students", [["", "All students"], ["~/leads", "Leads & follow-up"], ["?tab=customers", "Paid customers"], ["?tab=emails", "Email database"], ["~/leads/import", "Import students"]]],
  ["/enrollments", "Enrollments", GraduationCap, "enrollments.manage", "teal", "Students"],
  ["/courses", "Courses", BookOpen, "courses.manage", "amber", "Students"],
  ["/emails", "Email Marketing", Mail, null, "rose", "Email"],
  ["/offers", "Offers", Tag, "offers.manage", "pink", "Marketing", [["", "Offers"], ["?tab=scholarships", "Scholarship review"]]],
  ["/pages", "Landing pages", LayoutTemplate, "pages.manage", "indigo", "Marketing"],
  ["/meta-ads", "Meta Ads", MetaMono as unknown as typeof Users, "settings.manage", "meta", "Ads", [["", "Overview"], ["?tab=campaigns", "Campaigns"], ["?tab=adsets", "Ad sets"], ["?tab=ads", "Ads"], ["?tab=creatives", "Creatives"], ["?tab=audience", "Audience & placements"], ["?tab=sales", "Sales from ads"]]],
  ["/google-ads", "Google Ads", GoogleAdsLogo as unknown as typeof Users, "settings.manage", "gads", "Ads", [["", "Overview"], ["?tab=campaigns", "Campaigns"], ["?tab=adgroups", "Ad groups"], ["?tab=ads", "Ads"], ["?tab=keywords", "Keywords & searches"], ["?tab=assets", "Images, videos & text"], ["?tab=audience", "Networks, devices & places"], ["?tab=conversions", "Conversions"]]],
  ["/ads", "Ad spend & ROI", BadgeIndianRupee, "settings.manage", "amber", "Ads"],
  ["/integrations", "Integrations", Plug, "settings.manage", "teal", "Workspace", [["", "All integrations"], ["/appx", "Appx app"], ["/webhooks", "Webhooks"], ["/razorpay", "Razorpay"], ["/email", "Email sending"], ["/meta", "Meta Ads"], ["/google", "Google Ads"]]],
  ["/settings", "Settings", Settings, "settings.manage", "slate", "Workspace", [["", "Business & branding", "settings.manage"], ["~/team", "Team & roles", "team.manage"], ["~/billing", "Plan & billing", "billing.manage"], ["~/storage", "Storage & data", "settings.manage"]]],
];

// Email Marketing has five places. [path, label, permission, pages it also covers]. Every other email page is a tab inside one of them (components/email-nav.tsx).
const EMAIL_SUB: [string, string, Perm, string[]][] = [
  ["/emails", "Live dashboard", "campaigns.manage", []],
  ["/reports", "Email reports", "reports.view", ["/emails?tab=overview"]],
  ["/campaigns", "Email campaigns", "campaigns.manage", ["/emails?tab=target", "/automations", "/email-automation", "/appx-marketing"]],
  ["/emails?tab=log", "Email logs", "campaigns.manage", []],
  ["/emails?tab=settings", "Email settings", "campaigns.manage", ["/emails?tab=design"]],
];
const EMAIL_PAGES = ["/campaigns", "/automations", "/email-automation", "/reports", "/appx-marketing"];

/** Your business's own icon in the browser tab, when it uploaded one. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const w = await one("SELECT brand FROM workspaces WHERE slug=?", [(await params).slug]).catch(() => null);
  const icon = pj<{ icon?: string }>(w?.brand, {}).icon;
  return icon ? { icons: { icon } } : {};
}

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsCtx(slug);
  const { ws, user } = ctx;
  const base = `/${slug}`;
  const others = await myWorkspaces(user.id);
  // One-time alert after the platform owner reset this person's password: shown once, then cleared.
  const pwNotice = ctx.support ? null : (await one("SELECT password_notice FROM users WHERE id=? AND password_notice IS NOT NULL", [user.id]).catch((e) => { console.error("[layout] password notice", e); return null; }))?.password_notice as string | undefined; // a one-time notice; its check failing must not close the panel
  if (pwNotice) await run("UPDATE users SET password_notice=NULL WHERE id=?", [user.id]);
  const tz = ws.timezone;
  // Scholarship reviewers without offers.manage still need the Offers page.
  const canSub = (x: Sub[number]) => !x[2] || ctx.can(x[2]);
  const visible = NAV.filter(([href, , , perm, , , sub]) => (href === "/emails" ? EMAIL_SUB.some(([, , p]) => ctx.can(p)) || ctx.can("automations.manage") : !perm || ctx.can(perm) || !!sub?.some((x) => x[2] && ctx.can(x[2]))) || (href === "/offers" && ctx.can("scholarships.review")));
  const subHref = (href: string, h: string) => base + (h.startsWith("~") ? h.slice(1) : href + h);
  const nav: NavItem[] = visible.map(([href, label, Icon, perm, tone, group, sub]) => ({ href: perm && !ctx.can(perm) && sub ? subHref(href, sub.find(canSub)?.[0] ?? "") : base + href, label, icon: <Icon />, tone, group, exact: !href, locked: ctx.access === "free" && href in PREMIUM_PAGES, also: href === "/emails" ? EMAIL_PAGES.map((h) => base + h) : sub?.some(([h]) => h.startsWith("~")) ? sub.filter(([h]) => h.startsWith("~")).map(([h]) => subHref(href, h)) : undefined, find: href === "/emails" ? Object.values(EMAIL_SECTIONS).flat().filter(([, , , , p]) => ctx.can(p)).map(([, h, l]) => ({ href: base + h, label: l })) : undefined, children: href === "/emails" ? EMAIL_SUB.filter(([h, , p]) => ctx.can(p) || (h === "/campaigns" && ctx.can("automations.manage"))).map(([h, l, p, also]) => ({ href: base + (ctx.can(p) ? h : "/automations"), label: l, also: also.map((x) => base + x) })) : ctx.access === "free" && href in PREMIUM_PAGES ? undefined : sub?.filter(canSub).map(([h, l]) => ({ href: subHref(href, h), label: l })) }));
  const jar = await cookies();
  // Items the person dragged into another section: { "/slug/leads": "Marketing" }
  const moved: Record<string, string> = {};
  try { for (const [k, v] of Object.entries(JSON.parse(jar.get("nav_group_ws")?.value || "{}"))) if (typeof v === "string") moved[k.replace(/^\/(?:w\/)?[^/]+/, base)] = v; } catch { /* bad cookie: ignore */ }
  const order = (jar.get("nav_order_ws")?.value ?? "").split(",").filter(Boolean).map((h) => h.replace(/^\/(?:w\/)?[^/]+/, base));

  // Alert when the mail account starts rejecting emails, so a stopped sender is noticed within the hour, not days later.
  const scope = await readScope(), scopeLabel = KINDS.find(([k]) => k === scope)?.[1];
  // The banner must never take the whole panel down, but a failed check is shown (and logged), not read as "no failures": -1 = could not check.
  const failedNow = ctx.can("campaigns.manage") ? await one("SELECT COUNT(*) n FROM messages WHERE workspace_id=? AND status='failed' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)", [ws.id])
    .then((r) => Number(r?.n ?? 0), (e) => { console.error("[layout] failed-email check", e); return -1; }) : 0;
  const billingNote =
    ws.status === "pending" ? "Choose a plan to activate this workspace."
    : ws.status === "trialing" && ctx.access === "full" ? `Free trial ends ${fmtDate(ws.trial_ends_at, tz)}.`
    : ws.status === "past_due" && ctx.access === "full" ? `Your last payment failed. Update your payment method before ${fmtDate(ws.grace_ends_at, tz)} to avoid interruption.`
    : ws.cancel_at_period_end && ctx.access === "full" ? `Your subscription ends on ${fmtDate(ws.current_period_end, tz)}.`
    : ctx.access === "free" ? `Free plan: ${FREE_LIMITS.contacts.toLocaleString("en-IN")} students, email sending without a plan cap, ${FREE_LIMITS.pages} landing page${FREE_LIMITS.pages === 1 ? "" : "s"}. Ads reports, automations and growth tools unlock with a paid plan.` : "";

  return (
    <><ThemeScript />
    <Shell
      scope="ws" live={slug} nav={nav} initialPinned={jar.get("nav_pin")?.value === "1"} initialOrder={order} initialGroups={moved}
      brand={<Link href={base} className="block min-w-0"><Logo name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      mark={<Link href={base} aria-label={ws.name}><LogoMark name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      footer={
        <>
          <div className="nav-label flex items-center gap-2 rounded-xl bg-indigo-50 px-2 py-1.5 ring-1 ring-line">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full ico ico-royal text-[11px] font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0"><div className="truncate text-[12px] font-semibold text-ink">{user.name}</div><div className="truncate text-[11px] text-mute">{ctx.support ? "Platform support" : ROLES[ctx.role]?.label ?? ctx.role}</div></div>
          </div>
          {/* In a support view the person is an owner: no client account page, and Sign out ends the owner session. */}
          {!ctx.support && <Link href="/account" title="My account" className="nav-link mt-1 flex h-8 items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-indigo-50 hover:text-brand"><KeyRound className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">My account</span></Link>}
          <form action={ctx.support ? ownerLogout : logout}><button title="Sign out" className="nav-link flex h-8 w-full items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-indigo-50 hover:text-brand"><LogOut className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">Sign out</span></button></form>
        </>
      }
      top={
        <>
          <span className="truncate text-[12.5px] font-semibold text-ink lg:hidden">{ws.name}</span>
          {ctx.can("leads.view") && (
            <form action={`${base}/leads`} role="search" aria-label="Find a student anywhere in the workspace" className="hidden min-w-0 max-w-xs grow sm:block">
              <label><span className="sr-only">Find a student</span><input name="q" type="search" placeholder="Find a student: name, email or phone" className="input h-8 w-full text-[12.5px]" /></label>
            </form>
          )}
          <div className="ml-auto flex items-center gap-2">
            {others.length > 1 && <JumpSelect label="Switch workspace" value={base} options={others.map((o) => [`/${o.slug}`, o.name] as [string, string])} />}
          </div>
        </>
      }
      banner={
        <>
          {ctx.support && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-amber-400 px-3 py-1.5 text-[12.5px] font-medium text-[#451a03]" role="status">
              <LifeBuoy className="h-4 w-4 shrink-0" />
              <span><b>Support view</b> by {user.name} ({user.email}). Reason: {ctx.support.reason}. Every action here is logged. Ends {fmtDate(ctx.support.expires_at, tz, true)}.</span>
              <form action={endSupport.bind(null, ws.id)} className="ml-auto"><button className="btn btn-sm">End support view</button></form>
            </div>
          )}
          {pwNotice && (
            <div className="flex flex-wrap items-center gap-2 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900" role="alert">
              <KeyRound className="h-3.5 w-3.5 shrink-0" /><span><b>Password reset.</b> {pwNotice}</span>
              <Link href="/account" className="btn btn-sm ml-auto">Change password</Link>
            </div>
          )}
          {scopeLabel && <ScopeBanner label={scopeLabel} />}
          {ctx.can("campaigns.manage") && <SendProgress slug={slug} compact tz={ws.timezone} />}
          {failedNow === -1 && (
            <div className="flex items-center gap-2 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-800" role="status"><TriangleAlert className="h-3.5 w-3.5 shrink-0" />Could not check for failed emails just now. Reload the page in a minute.</div>
          )}
          {failedNow >= 10 && (
            <div className="flex flex-wrap items-center gap-2 bg-red-50 px-3 py-1.5 text-[12.5px] text-red-800" role="alert">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" /><span><b>{failedNow} emails failed in the last hour.</b> Your email account may be blocked or out of limit. Check the reason, then retarget the students who missed out.</span>
              <Link href={`${base}/reports?range=today`} className="btn-primary btn-sm ml-auto">See why</Link>
            </div>
          )}
          {!canSend(ws) && (
            <div className="flex flex-wrap items-center gap-2 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900" role="status">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" /><span><b>Emails are off</b> until you connect your own email account (for example admissions@yourinstitute.in). It takes 2 minutes.</span>
              {ctx.can("settings.manage") && <Link href={`${base}/integrations/email`} className="btn-primary btn-sm ml-auto">Connect email</Link>}
            </div>
          )}
          {billingNote && (
            <div className={`flex flex-wrap items-center gap-2 px-3 py-1.5 text-[12.5px] ${ctx.access !== "blocked" && ws.status !== "past_due" ? "bg-sky-50 text-sky-900" : "bg-red-50 text-red-800"}`} role="status">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" /><span>{billingNote}</span>
              {ctx.can("billing.manage") && <Link href={`${base}/billing`} className={ctx.access === "free" ? "btn-primary btn-sm ml-auto" : "font-semibold underline"}>{ctx.access === "free" ? "Upgrade now" : "Go to billing"}</Link>}
            </div>
          )}
        </>
      }
    >
      {children}
    </Shell></>
  );
}
