"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, BadgeIndianRupee, BookOpen, Building2, ChartPie, Circle, Contact, CreditCard, Database, Flame, GraduationCap, HardDrive, HeartPulse,
  Inbox, LayoutDashboard, LayoutTemplate, Lock, Mail, Megaphone, MessageCircle, PhoneCall, Plug, Rocket, ScrollText, Search, Settings, ShieldCheck,
  Sparkles, Tag, Ticket, TrendingUp, Upload, Users, UsersRound, Wallet, type LucideIcon,
} from "lucide-react";
import { activeHref } from "@/lib/nav";
import { publicPathname } from "@/lib/paths";

/** One menu link. `href` is relative to the shell's base ("/<slug>" or "/admin"); `match` keeps it highlighted on other paths. */
export type ShellItem = { href: string; label: string; icon: string; match?: string[]; locked?: boolean };
export type ShellGroup = { group: string; items: ShellItem[] };

// Explicit map (no `import *` from lucide) so only these icons reach the bundle. Names come from lib/nav.ts and the admin menu.
const ICONS: Record<string, LucideIcon> = {
  Activity, BadgeIndianRupee, BookOpen, Building2, ChartPie, Contact, CreditCard, Database, Flame, GraduationCap, HardDrive, HeartPulse, Inbox,
  LayoutDashboard, LayoutTemplate, Mail, Megaphone, MessageCircle, PhoneCall, Plug, Rocket, ScrollText, Search, Settings, ShieldCheck, Sparkles, Tag,
  Ticket, TrendingUp, Upload, Users, UsersRound, Wallet,
};

export function NavIcon({ name, className }: { name: string; className?: string }) {
  const I = ICONS[name] ?? Circle;
  return <I className={className} aria-hidden />;
}

/** The open page's item (href relative to base), or null. A pressed item is marked at once, before its page arrives. */
export function useActiveItem(base: string, items: ShellItem[]): [string | null, (href: string) => void] {
  const path = publicPathname(usePathname());
  const rel = path === base || path.startsWith(base + "/") ? path.slice(base.length) : path;
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [path]);
  return [picked ?? activeHref(rel, items), setPicked];
}

/** The grouped menu, shared by the desktop sidebar and the phone drawer. */
export function NavList({ groups, base }: { groups: ShellGroup[]; base: string }) {
  const [active, pick] = useActiveItem(base, groups.flatMap((g) => g.items));
  return (
    <nav aria-label="Main" className="side-nav">
      {groups.map((g) => (
        <div key={g.group} className="side-group" role="group" aria-label={g.group}>
          <div className="side-head side-label">{g.group}</div>
          {g.items.map((i) => (
            <Link key={i.href} href={base + i.href} aria-current={i.href === active ? "page" : undefined} title={i.label} className="side-item" onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) pick(i.href); }}>
              <NavIcon name={i.icon} />
              <span className="side-label min-w-0 flex-1 truncate">{i.label}</span>
              {i.locked && <Lock className="side-label side-lock" aria-label="Paid plans" />}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
