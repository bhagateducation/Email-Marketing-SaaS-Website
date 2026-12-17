"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GoogleAdsLogo, MetaLogo } from "../brand-icons";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, BadgeIndianRupee, BookOpen, Building2, ChartPie, Circle, Contact, CreditCard, Database, Flame, GraduationCap, HardDrive, HeartPulse,
  Inbox, LayoutDashboard, LayoutTemplate, Lock, Mail, Megaphone, MessageCircle, PhoneCall, Plug, Rocket, ScrollText, Search, Settings, ShieldCheck,
  ChartNoAxesCombined, Smartphone, Workflow, Tag, Ticket, TrendingUp, Upload, Users, UsersRound, Wallet, type LucideIcon,
} from "lucide-react";
import { activeHref } from "@/lib/nav";
import { publicPathname } from "@/lib/paths";

/** One menu link. `href` is relative to the shell's base ("/<slug>" or "/admin"); `match` keeps it highlighted on other paths. */
export type ShellItem = { href: string; label: string; icon: string; match?: string[]; locked?: boolean };
export type ShellGroup = { group: string; items: ShellItem[] };

// Explicit map (no `import *` from lucide) so only these icons reach the bundle. Names come from lib/nav.ts and the admin menu.
const ICONS: Record<string, LucideIcon> = {
  Activity, BadgeIndianRupee, BookOpen, Building2, ChartPie, Contact, CreditCard, Database, Flame, GraduationCap, HardDrive, HeartPulse, Inbox,
  LayoutDashboard, LayoutTemplate, Mail, Megaphone, MessageCircle, PhoneCall, Plug, Rocket, ScrollText, Search, Settings, ShieldCheck, ChartNoAxesCombined, Smartphone, Workflow, Tag,
  Ticket, TrendingUp, Upload, Users, UsersRound, Wallet,
};

export function NavIcon({ name, className }: { name: string; className?: string }) {
  if (name === "MetaLogo") return <MetaLogo className={className} />;
  if (name === "GoogleAdsLogo") return <GoogleAdsLogo className={className} />;
  const I = ICONS[name] ?? Circle;
  return <I className={className} aria-hidden />;
}

/** The open page's item (href relative to base), or null. A pressed item is marked at once, before its page arrives. */
export function useActiveItem(base: string, items: ShellItem[]): [string | null, (href: string) => void] {
  const path = publicPathname(usePathname());
  const rel = path === "/app" && base !== "/admin" ? "" : path === base || path.startsWith(base + "/") ? path.slice(base.length) : path;
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [path]);
  useEffect(() => {
    if (picked === null) return;
    const timer = setTimeout(() => setPicked(null), 5000);
    return () => clearTimeout(timer);
  }, [picked]);
  return [picked ?? activeHref(rel, items), setPicked];
}

/** Warm one intended destination. Never load every dynamic report just because its link is visible. */
export function useIntent(base: string) {
  const router = useRouter(), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, [base]);
  return (item: ShellItem) => {
    const warm = () => {
      cancel();
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (connection?.saveData || connection?.effectiveType?.includes("2g") || item.locked || document.hidden) return;
      const href = base + item.href;
      if (location.pathname + location.search !== href) router.prefetch(href);
    };
    return {
      prefetch: false as const,
      onMouseEnter: () => { cancel(); timer.current = setTimeout(warm, 75); },
      onMouseLeave: cancel, onFocus: (e: React.FocusEvent<HTMLAnchorElement>) => { if (e.target.matches(":focus-visible")) warm(); }, onTouchStart: warm,
    };
  };
}

/** The grouped menu, shared by the desktop sidebar and the phone drawer. */
export function NavList({ groups, base }: { groups: ShellGroup[]; base: string }) {
  const intent = useIntent(base), nav = useRef<HTMLElement>(null);
  const [active, pick] = useActiveItem(base, groups.flatMap((g) => g.items));
  useEffect(() => {
    const list = nav.current, selected = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!selected || !list) return;
    const box = list.getBoundingClientRect(), row = selected.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) list.scrollTop += row.top - box.top - box.height / 3;
  }, [active]);
  return (
    <nav ref={nav} aria-label="Main" className="side-nav">
      {groups.map((g) => (
        <div key={g.group} className="side-group" role="group" aria-label={g.group}>
          <div className="side-head side-label">{g.group}</div>
          {g.items.map((i) => (
            <Link {...intent(i)} key={i.href} href={base + i.href} aria-current={i.href === active ? "page" : undefined} title={i.label} className="side-item" onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) pick(i.href); }}>
              <NavIcon key="icon" name={i.icon} />
              <span key="label" className="side-label min-w-0 flex-1 truncate">{i.label}</span>
              {i.locked && <Lock key="lock" className="side-label side-lock" aria-label="Paid plans" />}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
