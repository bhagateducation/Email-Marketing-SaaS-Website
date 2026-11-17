import Link from "next/link";
import { Activity, Building2, CreditCard, Inbox, LayoutDashboard, KeyRound, LogOut, ScrollText, Settings, ShieldCheck, Tag, Ticket } from "lucide-react";
import { notFound } from "next/navigation";
import { currentUser, requireUser } from "@/lib/auth";
import type { PlatformPerm } from "@/lib/perm";
import { Logo, PRODUCT } from "@/components/ui";
import { NavLink, Shell } from "@/components/client";
import { logout } from "@/app/actions/auth";

export const metadata = { title: { default: "Super Admin", template: "%s · Super Admin" }, robots: { index: false } };
const NAV: [string, string, typeof Inbox, PlatformPerm | null][] = [
  ["", "Overview", LayoutDashboard, null], ["/clients", "Clients", Building2, "clients.view"], ["/demo-requests", "Demo requests", Inbox, "site.manage"],
  ["/plans", "Plans", Tag, "plans.manage"], ["/coupons", "Coupons", Ticket, "billing.manage"], ["/billing", "Revenue & invoices", CreditCard, "billing.manage"],
  ["/staff", "Staff", ShieldCheck, "staff.manage"], ["/audit", "Audit log", ScrollText, "audit.view"], ["/system", "System", Activity, "audit.view"], ["/settings", "Site settings", Settings, "site.manage"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const user = (await currentUser())!;
  if (!user.is_platform) notFound();
  // Before MFA is passed only the MFA page renders, with no navigation and no data.
  if (!user.mfa_ok) return <div className="min-h-screen">{children}</div>;
  return (
    <Shell
      sidebar={
        <>
          <div className="flex h-11 items-center gap-2 border-b border-line px-3"><Link href="/admin"><Logo name={PRODUCT} color="#111827" /></Link><span className="chip bg-ink text-white">Admin</span></div>
          <nav className="flex-1 space-y-px overflow-y-auto p-2" aria-label="Super Admin">
            {NAV.filter(([, , , p]) => !p || user.platform_perms.includes(p)).map(([href, label, Icon]) => <NavLink key={href} href={`/admin${href}`} exact={!href}><Icon />{label}</NavLink>)}
          </nav>
          <div className="border-t border-line p-2">
            <div className="truncate px-2 text-[12px] font-semibold text-ink">{user.name}</div>
            <div className="truncate px-2 text-[11px] text-mute">{user.email}</div>
            <Link href="/account" className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-[5px] text-[12.5px] font-medium text-copy hover:bg-gray-50"><KeyRound className="h-[15px] w-[15px]" />My account</Link>
            <form action={logout}><button className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-[5px] text-[12.5px] font-medium text-copy hover:bg-gray-50"><LogOut className="h-[15px] w-[15px]" />Sign out</button></form>
          </div>
        </>
      }
      top={<span className="text-[12.5px] font-semibold text-ink">Platform Super Admin</span>}
    >
      {children}
    </Shell>
  );
}
