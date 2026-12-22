"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CircleHelp, IndianRupee, LayoutGrid, Menu, PhoneCall, X } from "@/components/ico";

const NAV: [string, string, typeof Menu][] = [["/features", "Features", LayoutGrid], ["/pricing", "Pricing", IndianRupee], ["/faq", "FAQs", CircleHelp], ["/demo", "Book a demo", PhoneCall]];

/** Public site header: glass bar that gains a shadow on scroll, an animated underline on the current page, and a slide-down menu on phones. */
export function SiteHeader({ logo, signedIn }: { logo: ReactNode; signedIn: boolean }) {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false), [open, setOpen] = useState(false);
  useEffect(() => { const on = () => setScrolled(scrollY > 8); on(); addEventListener("scroll", on, { passive: true }); return () => removeEventListener("scroll", on); }, []);
  useEffect(() => setOpen(false), [path]);
  return (
    <header className={`sticky top-0 z-30 border-b transition-[background-color,box-shadow,border-color] duration-300 ${scrolled ? "border-line bg-white/85 shadow-[0_8px_30px_-12px_rgba(30,41,99,.18)] backdrop-blur-md" : "border-transparent bg-white/60 backdrop-blur"}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="shrink-0">{logo}</Link>
        <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map(([h, l, I]) => {
            const on = path === h;
            return (
              <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors ${on ? "text-ink" : "text-copy hover:text-ink"}`}>
                <I className="h-4 w-4 text-brand/80" />{l}
                {on && <motion.span layoutId="nav-pill" className="absolute inset-0 -z-10 rounded-full bg-indigo-50" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          {signedIn ? <Link href="/app" className="btn-primary">Open workspace <ArrowRight className="h-4 w-4" /></Link> : (
            <>
              <Link href="/login" className="btn">Sign in</Link>
              <Link href="/signup" className="btn-primary">Start free <ArrowRight className="h-4 w-4" /></Link>
            </>
          )}
        </div>
        <button className="ml-auto rounded-xl p-2 text-ink hover:bg-gray-100 md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden border-t border-line bg-white md:hidden" aria-label="Main mobile">
            <div className="space-y-1 px-4 py-3">
              {NAV.map(([h, l, I]) => <Link key={h} href={h} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px] font-medium text-ink hover:bg-gray-50"><I className="h-4 w-4 text-brand" />{l}</Link>)}
              <div className="grid grid-cols-2 gap-2 pt-2">
                {signedIn ? <Link href="/app" className="btn-primary col-span-2">Open workspace</Link> : <><Link href="/login" className="btn">Sign in</Link><Link href="/signup" className="btn-primary">Start free</Link></>}
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
