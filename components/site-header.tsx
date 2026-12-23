"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "@/components/ico";

const NAV: [string, string][] = [["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQs"], ["/demo", "Book a demo"]];

/** Public site header: links in the middle, sign in and start on the right, and a menu that opens under the bar on phones. */
export function SiteHeader({ logo, signedIn }: { logo: ReactNode; signedIn: boolean }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const links = NAV.map(([h, l]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className="site-link">{l}</Link>);
  const actions = signedIn ? <Link href="/app" className="btn-primary">Open workspace</Link> : <><Link href="/login" className="btn">Sign in</Link><Link href="/signup" className="btn-primary">Start free</Link></>;
  return (
    <header className="site-top">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-5">
        <Link href="/" className="shrink-0">{logo}</Link>
        <nav className="ml-5 hidden items-center gap-1 md:flex" aria-label="Main">{links}</nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">{actions}</div>
        <button type="button" className="ml-auto grid size-10 place-items-center rounded-[10px] text-ink hover:bg-gray-100 md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
      </div>
      <div className="site-drop md:hidden" data-open={open || undefined}>
        <nav id="site-menu" aria-label="Main mobile"><div className="grid gap-1 border-t border-line px-3 py-3">{links}<div className={`grid gap-2 pt-2 ${signedIn ? "" : "grid-cols-2"}`}>{actions}</div></div></nav>
      </div>
    </header>
  );
}
