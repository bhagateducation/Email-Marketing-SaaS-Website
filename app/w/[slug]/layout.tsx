import Link from "next/link";
import { cookies } from "next/headers";
import { ToggleRight, BarChart3, BookOpen, ChartPie, Megaphone, Plug, CreditCard, GraduationCap, LayoutDashboard, LayoutTemplate, LifeBuoy, KeyRound, LogOut, Mail, Settings, Tag, TriangleAlert, Users, UsersRound, Workflow, Contact, Rocket } from "lucide-react";
import { myWorkspaces, wsCtx } from "@/lib/auth";
import { ROLES, type Perm } from "@/lib/perm";
import { fmtDate } from "@/lib/pure";
import { Logo, LogoMark } from "@/components/ui";
import { JumpSelect, Shell, type NavItem } from "@/components/client";
import { logout } from "@/app/actions/auth";
import { endSupport } from "@/app/actions/admin";

// [href, label, icon, permission, colour, section, new]
const NAV: [string, string, typeof Users, Perm | null, string, string, boolean?][] = [
  ["", "Dashboard", LayoutDashboard, null, "indigo", "Overview"],
  ["/appx-analytics", "Analytics", ChartPie, "reports.view", "violet", "Overview", true],
  ["/growth", "Growth plan", Rocket, "reports.view", "pink", "Overview", true],
  ["/reports", "Email reports", BarChart3, "reports.view", "sky", "Overview"],
  ["/leads", "Leads", Users, "leads.view", "sky", "Students"],
  ["/customers", "Customers & emails", Contact, "leads.view", "emerald", "Students", true],
  ["/enrollments", "Enrollments", GraduationCap, "enrollments.manage", "teal", "Students"],
  ["/courses", "Courses & Batches", BookOpen, "courses.manage", "amber", "Students"],
  ["/campaigns", "Campaigns", Mail, "campaigns.manage", "rose", "Marketing"],
  ["/appx-marketing", "App marketing", Megaphone, "campaigns.manage", "orange", "Marketing"],
  ["/automations", "Automations", Workflow, "automations.manage", "violet", "Marketing"],
  ["/email-automation", "Email automation", ToggleRight, "automations.manage", "emerald", "Marketing"],
  ["/offers", "Offers", Tag, "offers.manage", "pink", "Marketing"],
  ["/pages", "Landing Pages", LayoutTemplate, "pages.manage", "indigo", "Marketing"],
  ["/team", "Team", UsersRound, "team.manage", "slate", "Workspace"],
  ["/integrations", "Appx integration", Plug, "settings.manage", "teal", "Workspace"],
  ["/billing", "Billing", CreditCard, "billing.manage", "amber", "Workspace"],
  ["/settings", "Settings", Settings, "settings.manage", "slate", "Workspace"],
];

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsCtx(slug);
  const { ws, user } = ctx;
  const base = `/w/${slug}`;
  const others = await myWorkspaces(user.id);
  const tz = ws.timezone;
  // Scholarship reviewers without offers.manage still need the Offers page.
  const visible = NAV.filter(([href, , , perm]) => !perm || ctx.can(perm) || (href === "/offers" && ctx.can("scholarships.review")));
  const nav: NavItem[] = visible.map(([href, label, Icon, , tone, group, isNew]) => ({ href: base + href, label, icon: <Icon />, tone, group, isNew, exact: !href }));
  const jar = await cookies();
  const order = (jar.get("nav_order_ws")?.value ?? "").split(",").filter(Boolean).map((h) => h.replace(/^\/w\/[^/]+/, base));

  const billingNote =
    ws.status === "pending" ? "Choose a plan to activate this workspace."
    : ws.status === "trialing" && ctx.access === "full" ? `Free trial ends ${fmtDate(ws.trial_ends_at, tz)}.`
    : ws.status === "past_due" && ctx.access === "full" ? `Your last payment failed. Update your payment method before ${fmtDate(ws.grace_ends_at, tz)} to avoid interruption.`
    : ws.cancel_at_period_end && ctx.access === "full" ? `Your subscription ends on ${fmtDate(ws.current_period_end, tz)}.`
    : ctx.access !== "full" ? "This workspace is read-only and email sending is paused. Your data is safe." : "";

  return (
    <Shell
      scope="ws" nav={nav} initialPinned={jar.get("nav_pin")?.value === "1"} initialOrder={order}
      brand={<Link href={base} className="block min-w-0"><Logo name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      mark={<Link href={base} aria-label={ws.name}><LogoMark name={ws.name} color={ctx.brand.color} logo={ctx.brand.logo} /></Link>}
      footer={
        <>
          <div className="nav-label flex items-center gap-2 rounded-xl bg-white/70 px-2 py-1.5 ring-1 ring-line">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-pink-500 text-[11px] font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0"><div className="truncate text-[12px] font-semibold text-ink">{user.name}</div><div className="truncate text-[11px] text-mute">{ctx.support ? "Platform support" : ROLES[ctx.role]?.label ?? ctx.role}</div></div>
          </div>
          <Link href="/account" title="My account" className="nav-link mt-1 flex h-8 items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-white"><KeyRound className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">My account</span></Link>
          <form action={logout}><button title="Sign out" className="nav-link flex h-8 w-full items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-white"><LogOut className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">Sign out</span></button></form>
        </>
      }
      top={
        <>
          <span className="truncate text-[12.5px] font-semibold text-ink lg:hidden">{ws.name}</span>
          <div className="ml-auto flex items-center gap-2">
            {others.length > 1 && <JumpSelect label="Switch workspace" value={base} options={others.map((o) => [`/w/${o.slug}`, o.name] as [string, string])} />}
            {user.is_platform ? <Link href="/admin" className="btn btn-sm">Super Admin</Link> : null}
          </div>
        </>
      }
      banner={
        <>
          {ctx.support && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-amber-400 px-3 py-1.5 text-[12.5px] font-medium text-amber-950" role="status">
              <LifeBuoy className="h-4 w-4 shrink-0" />
              <span><b>Support view</b> by {user.name} ({user.email}). Reason: {ctx.support.reason}. Every action here is logged. Ends {fmtDate(ctx.support.expires_at, tz, true)}.</span>
              <form action={endSupport.bind(null, ws.id)} className="ml-auto"><button className="btn btn-sm">End support view</button></form>
            </div>
          )}
          {billingNote && (
            <div className={`flex flex-wrap items-center gap-2 px-3 py-1.5 text-[12.5px] ${ctx.access === "full" && ws.status !== "past_due" ? "bg-indigo-50 text-indigo-900" : "bg-red-50 text-red-800"}`} role="status">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" /><span>{billingNote}</span>
              {ctx.can("billing.manage") && <Link href={`${base}/billing`} className="font-semibold underline">Go to billing</Link>}
            </div>
          )}
        </>
      }
    >
      {children}
    </Shell>
  );
}
