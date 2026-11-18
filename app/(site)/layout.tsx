import Link from "next/link";
import { Logo } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { platformBrand } from "@/lib/db";

const NAV: [string, string][] = [["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQs"], ["/demo", "Book a demo"]];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const b = await platformBrand();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 btn">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-13 max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href="/" aria-label={`${b.name} home`}><Logo name={b.name} logo={b.logo || undefined} /></Link>
          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(([h, l]) => <Link key={h} href={h} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-copy hover:bg-gray-50 hover:text-ink">{l}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            {user ? <Link href="/app" className="btn-primary">Open workspace</Link> : (
              <>
                <Link href="/login" className="btn">Sign in</Link>
                <Link href="/signup" className="btn-primary">Start free</Link>
              </>
            )}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-t border-line px-3 py-1.5 md:hidden" aria-label="Main mobile">
          {NAV.map(([h, l]) => <Link key={h} href={h} className="whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] font-medium text-copy">{l}</Link>)}
        </nav>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12.5px] text-mute">
          <div className="space-y-1"><Logo name={b.name} logo={b.logo || undefined} />{(b.company || b.address || b.email || b.phone) && <p className="max-w-sm text-[12px]">{[b.company, b.address].filter(Boolean).join(", ")}{(b.email || b.phone) && <><br />{b.email && <a href={`mailto:${b.email}`} className="hover:text-ink">{b.email}</a>}{b.email && b.phone && " · "}{b.phone && <a href={`tel:${b.phone}`} className="hover:text-ink">{b.phone}</a>}</>}</p>}</div>
          <nav className="flex flex-wrap gap-4" aria-label="Footer">
            {NAV.map(([h, l]) => <Link key={h} href={h} className="hover:text-ink">{l}</Link>)}
            <Link href="/login" className="hover:text-ink">Sign in</Link>
          </nav>
          <span>© {new Date().getFullYear()} {b.company || b.name}. Built for coaching institutes.</span>
        </div>
      </footer>
    </div>
  );
}
