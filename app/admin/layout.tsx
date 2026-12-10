import Link from "next/link";
import { Activity, HardDrive, Building2, CreditCard, Inbox, LayoutDashboard, KeyRound, LogOut, ScrollText, Settings, ShieldCheck, Tag, Ticket, LayoutTemplate } from "lucide-react";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { currentOwner } from "@/lib/auth";
import { platformBrand } from "@/lib/db";
import type { PlatformPerm } from "@/lib/perm";
import { Logo, LogoMark, PRODUCT , ThemeScript } from "@/components/ui";
import { Shell, type NavItem } from "@/components/client";
import { ownerLogout } from "@/app/actions/auth";

export const metadata = { title: { default: "Super Admin", template: "%s · Super Admin" }, robots: { index: false } };
const TONES = ["indigo", "emerald", "pink", "amber", "violet", "teal", "sky", "slate", "orange", "rose"];
const NAV: [string, string, typeof Inbox, PlatformPerm | null][] = [
  ["", "Overview", LayoutDashboard, null], ["/clients", "Clients", Building2, "clients.view"], ["/demo-requests", "Demo requests", Inbox, "site.manage"],
  ["/plans", "Plans", Tag, "plans.manage"], ["/coupons", "Coupons", Ticket, "billing.manage"], ["/billing", "Revenue & invoices", CreditCard, "billing.manage"], ["/storage", "Storage", HardDrive, "clients.view"],
  ["/staff", "Staff", ShieldCheck, "staff.manage"], ["/audit", "Audit log", ScrollText, "audit.view"], ["/system", "System", Activity, "audit.view"], ["/email-layouts", "Email layouts", LayoutTemplate, "site.manage"], ["/settings", "Site settings", Settings, "site.manage"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentOwner();
  if (!user) notFound(); // signed out or a client: the admin area does not exist for them
  // Before MFA is passed only the MFA page renders, with no navigation and no data.
  if (!user.mfa_ok) return <div className="min-h-screen">{children}</div>;
  const jar = await cookies();
  const b = await platformBrand();
  const nav: NavItem[] = NAV.filter(([, , , p]) => !p || user.platform_perms.includes(p)).map(([href, label, Icon], i) => ({ href: `/admin${href}`, label, icon: <Icon />, tone: TONES[i % TONES.length], exact: !href }));
  return (
    <><ThemeScript />
    <Shell
      scope="admin" nav={nav} initialPinned={jar.get("nav_pin")?.value === "1"} initialOrder={(jar.get("nav_order_admin")?.value ?? "").split(",").filter(Boolean)} initialGroups={(() => { try { return JSON.parse(jar.get("nav_group_admin")?.value || "{}"); } catch { return {}; } })()}
      brand={<Link href="/admin" className="flex min-w-0 items-center gap-2"><Logo name={b.name} color="#111827" logo={b.logo || undefined} /><span className="nav-hide chip bg-ink text-white">Admin</span></Link>}
      mark={<Link href="/admin" aria-label="Super Admin"><LogoMark name={b.name} color="#111827" logo={b.logo || undefined} /></Link>}
      footer={
        <>
          <div className="nav-label rounded-xl bg-indigo-50 px-2 py-1.5 ring-1 ring-line"><div className="truncate text-[12px] font-semibold text-ink">{user.name}</div><div className="truncate text-[11px] text-mute">{user.email}</div></div>
          <Link href="/admin/account" title="My account" className="nav-link mt-1 flex h-8 items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-indigo-50 hover:text-brand"><KeyRound className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">My account</span></Link>
          <form action={ownerLogout}><button title="Sign out" className="nav-link flex h-8 w-full items-center gap-2.5 rounded-xl px-2.5 text-[12.5px] font-medium text-copy hover:bg-indigo-50 hover:text-brand"><LogOut className="h-[15px] w-[15px] shrink-0" /><span className="nav-label">Sign out</span></button></form>
        </>
      }
      top={<span className="text-[12.5px] font-semibold text-ink">Platform Super Admin</span>}
    >
      {children}
    </Shell></>
  );
}
