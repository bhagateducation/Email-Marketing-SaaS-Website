import Link from "next/link";
import { ToggleRight, BarChart3, BookOpen, ChartPie, Megaphone, Plug, CreditCard, GraduationCap, LayoutDashboard, LayoutTemplate, LifeBuoy, KeyRound, LogOut, Mail, Settings, Tag, TriangleAlert, Users, UsersRound, Workflow } from "lucide-react";
import { myWorkspaces, wsCtx } from "@/lib/auth";
import { ROLES, type Perm } from "@/lib/perm";
import { fmtDate } from "@/lib/pure";
import { Logo } from "@/components/ui";
import { JumpSelect, NavLink, Shell } from "@/components/client";
import { logout } from "@/app/actions/auth";
import { endSupport } from "@/app/actions/admin";

const NAV: [string, string, typeof Users, Perm | null][] = [
  ["", "Dashboard", LayoutDashboard, null], ["/leads", "Leads", Users, "leads.view"], ["/courses", "Courses & Batches", BookOpen, "courses.manage"],
  ["/pages", "Landing Pages", LayoutTemplate, "pages.manage"], ["/campaigns", "Campaigns", Mail, "campaigns.manage"], ["/automations", "Automations", Workflow, "automations.manage"], ["/email-automation", "Email automation", ToggleRight, "automations.manage"],
  ["/offers", "Offers", Tag, "offers.manage"], ["/enrollments", "Enrollments", GraduationCap, "enrollments.manage"], ["/reports", "Reports", BarChart3, "reports.view"],
  ["/appx-analytics", "Appx analytics", ChartPie, "reports.view"], ["/appx-marketing", "App marketing", Megaphone, "campaigns.manage"],
  ["/team", "Team", UsersRound, "team.manage"], ["/integrations", "Appx integration", Plug, "settings.manage"], ["/billing", "Billing", CreditCard, "billing.manage"], ["/settings", "Settings", Settings, "settings.manage"],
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

  const billingNote =
    ws.status === "pending" ? "Choose a plan to activate this workspace."
    : ws.status === "trialing" && ctx.access === "full" ? `Free trial ends ${fmtDate(ws.trial_ends_at, tz)}.`
    : ws.status === "past_due" && ctx.access === "full" ? `Your last payment failed. Update your payment method before ${fmtDate(ws.grace_ends_at, tz)} to avoid interruption.`
    : ws.cancel_at_period_end && ctx.access === "full" ? `Your subscription ends on ${fmtDate(ws.current_period_end, tz)}.`
    : ctx.access !== "full" ? "This workspace is read-only and email sending is paused. Your data is safe." : "";

  return (
    <Shell
      sidebar={
        <>
          <div className="flex h-11 items-center border-b border-line px-3"><Link href={base} className="min-w-0"><Logo name={ws.name} color={ctx.brand.color} /></Link></div>
          <nav className="flex-1 space-y-px overflow-y-auto p-2" aria-label="Workspace">
            {visible.map(([href, label, Icon]) => <NavLink key={href} href={base + href} exact={!href}><Icon />{label}</NavLink>)}
          </nav>
          <div className="border-t border-line p-2">
            <div className="truncate px-2 text-[12px] font-semibold text-ink">{user.name}</div>
            <div className="truncate px-2 text-[11px] text-mute">{ctx.support ? "Platform support" : ROLES[ctx.role]?.label ?? ctx.role}</div>
            <Link href="/account" className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-[5px] text-[12.5px] font-medium text-copy hover:bg-gray-50"><KeyRound className="h-[15px] w-[15px]" />My account</Link>
            <form action={logout}><button className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-[5px] text-[12.5px] font-medium text-copy hover:bg-gray-50"><LogOut className="h-[15px] w-[15px]" />Sign out</button></form>
          </div>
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
