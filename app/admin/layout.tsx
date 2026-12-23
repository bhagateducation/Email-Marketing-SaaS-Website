import "../panel.css";
import Link from "@/components/panel-link";
import { KeyRound, LogOut } from "@/components/ico";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { currentOwner } from "@/lib/auth";
import { platformBrand } from "@/lib/db";
import type { PlatformPerm } from "@/lib/perm";
import { Logo, LogoMark, ThemeScript } from "@/components/ui";
import { Shell } from "@/components/client";
import type { ShellGroup } from "@/components/shell/nav-list";
import { ownerLogout } from "@/app/actions/auth";

export const metadata = { title: { default: "Super Admin", template: "%s · Super Admin" }, robots: { index: false } };
// [group, [href (relative to /admin), label, lucide icon name (components/shell/nav-list.tsx), permission][]]
const NAV: [string, [string, string, string, PlatformPerm | null][]][] = [
  ["Home", [["", "Overview", "LayoutDashboard", null]]],
  ["Clients", [["/clients", "Clients", "Building2", "clients.view"], ["/demo-requests", "Demo requests", "Inbox", "site.manage"], ["/storage", "Storage", "HardDrive", "clients.view"]]],
  ["Billing", [["/plans", "Plans", "Tag", "plans.manage"], ["/coupons", "Coupons", "Ticket", "billing.manage"], ["/billing", "Revenue & invoices", "CreditCard", "billing.manage"]]],
  ["Platform", [["/staff", "Staff", "ShieldCheck", "staff.manage"], ["/audit", "Audit log", "ScrollText", "audit.view"], ["/system", "System", "Activity", "audit.view"], ["/email-layouts", "Email layouts", "LayoutTemplate", "site.manage"], ["/settings", "Site settings", "Settings", "site.manage"]]],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentOwner();
  if (!user) notFound(); // signed out or a client: the admin area does not exist for them
  // Before MFA is passed only the MFA page renders, with no navigation and no data.
  if (!user.mfa_ok) return <div className="min-h-screen">{children}</div>;
  const jar = await cookies();
  const b = await platformBrand();
  const groups: ShellGroup[] = NAV.map(([group, items]) => ({
    group,
    items: items.filter(([, , , p]) => !p || user.platform_perms.includes(p)).map(([href, label, icon]) => ({ href, label, icon })),
  })).filter((g) => g.items.length > 0);
  return (
    <><ThemeScript />
    <Shell
      groups={groups} base="/admin" name="Platform Super Admin" initialRail={jar.get("nav_pin")?.value === "0"}
      brand={<Link href="/admin" className="flex min-w-0 items-center gap-2"><Logo name={b.name} color="#111827" logo={b.logo || undefined} /><span className="chip bg-ink text-white">Admin</span></Link>}
      mark={<Link href="/admin" aria-label="Super Admin"><LogoMark name={b.name} color="#111827" logo={b.logo || undefined} /></Link>}
      footer={
        <>
          <div className="side-user">
            <span className="side-avatar" aria-hidden>{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="side-label min-w-0"><div className="break-words text-[13px] font-bold text-ink">{user.name}</div><div className="break-words text-[12px] text-mute">{user.email}</div></div>
          </div>
          <Link href="/admin/account" title="My account" className="side-item"><KeyRound aria-hidden /><span className="side-label">My account</span></Link>
          <form action={ownerLogout}><button title="Sign out" className="side-item w-full"><LogOut aria-hidden /><span className="side-label">Sign out</span></button></form>
        </>
      }
    >
      {children}
    </Shell></>
  );
}
