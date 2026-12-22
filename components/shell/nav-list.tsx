"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, BadgeIndianRupee, BookOpen, Building2, ChartPie, Circle, Contact, CreditCard, Database, Flame, GraduationCap, HardDrive, HeartPulse,
  Inbox, LayoutDashboard, LayoutTemplate, Lock, Mail, Megaphone, MessageCircle, PhoneCall, Plug, Rocket, ScrollText, Search, Settings, ShieldCheck,
  ChartNoAxesCombined, ChevronDown, Smartphone, Workflow, Tag, Ticket, TrendingUp, Upload, Users, UsersRound, Wallet, type LucideIcon,
} from "@/components/ico";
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
  const [collapsed, setCollapsed] = useState<string[]>([]);
  useEffect(() => {
    const selected = groups.find((g) => g.items.some((i) => i.href === active));
    if (selected) setCollapsed((old) => old.includes(selected.group) ? old.filter((g) => g !== selected.group) : old);
    // Only navigation should reopen a group. A user can still fold the current group.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const toggle = (group: string) => setCollapsed((old) => old.includes(group) ? old.filter((g) => g !== group) : [...old, group]);
  const activeFolded = groups.some(g => collapsed.includes(g.group) && g.items.some(i => i.href === active));
  const path = usePathname();
  const scrollKey = "menu-position:" + base;
  const remember = (href: string) => {
    const list = nav.current;
    if (list?.closest(".side-slot")) {
      try {
        sessionStorage.setItem(scrollKey, JSON.stringify({ href, top: list.scrollTop, at: Date.now() }));
      } catch { /* Storage is optional in private browsing. */ }
    }
    pick(href);
  };
  useLayoutEffect(() => {
    const list = nav.current;
    if (!list?.closest(".side-slot")) return;
    try {
      const saved = sessionStorage.getItem(scrollKey);
      if (!saved) return;
      sessionStorage.removeItem(scrollKey);
      const { href, top, at } = JSON.parse(saved);
      if (publicPathname(path) === base + href.split("?")[0] && Date.now() - at < 15000 && Number.isFinite(top)) {
        list.scrollTop = top;
      }
    } catch { /* Leave the browser's scroll position intact. */ }
  }, [path, base, scrollKey]);
  useLayoutEffect(() => {
    const list = nav.current, selected = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!selected || !list) return;
    const box = list.getBoundingClientRect(), row = selected.getBoundingClientRect();
    if (!row.height) return;
    if (row.top < box.top) list.scrollTop += row.top - box.top - 6;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom + 6;
  }, [active, activeFolded]);
  return (
    <nav ref={nav} aria-label="Main" className="side-nav">
      {groups.map((g) => (
        <div key={g.group} className="side-group" data-group={g.group} data-collapsed={collapsed.includes(g.group) || undefined} role="group" aria-label={g.group}>
          <button type="button" className="side-head side-label side-group-toggle" aria-expanded={!collapsed.includes(g.group)} onClick={() => toggle(g.group)}>
            <span>{g.group}</span><ChevronDown aria-hidden />
          </button>
          {g.items.map((i) => (
            <Link {...intent(i)} key={i.href} href={base + i.href} aria-current={i.href === active ? "page" : undefined} title={i.label} aria-label={i.label} className="side-item" onNavigate={() => remember(i.href)}>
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
