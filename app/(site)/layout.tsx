import "./site.css";
import Link from "next/link";
import { Logo } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { platformBrand } from "@/lib/db";
import { SiteHeader } from "@/components/site-header";
import { TopProgress } from "@/components/shell/progress";
import { WebMcp } from "@/components/webmcp";

// One canonical address per public page (query strings such as ?billing=annual fold into it).
export const metadata = { alternates: { canonical: "./" } };

const NAV: [string, string][] = [["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQs"], ["/demo", "Book a demo"]];
const MORE: [string, string][] = [["/about", "About"], ["/contact", "Contact"]];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const b = await platformBrand();
  return (
    <div className="site flex min-h-screen flex-col bg-page">
      <TopProgress />
      <WebMcp />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 btn">Skip to content</a>
      <SiteHeader signedIn={!!user} logo={<Logo name={b.name} logo={b.logo || undefined} />} />
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12.5px] text-mute">
          <div className="space-y-1"><Logo name={b.name} logo={b.logo || undefined} />{(b.company || b.address || b.email || b.phone) && <p className="max-w-sm text-[12px]">{[b.company, b.address].filter(Boolean).join(", ")}{(b.email || b.phone) && <><br />{b.email && <a href={`mailto:${b.email}`} className="hover:text-ink">{b.email}</a>}{b.email && b.phone && " · "}{b.phone && <a href={`tel:${b.phone}`} className="hover:text-ink">{b.phone}</a>}</>}</p>}</div>
          <nav className="flex flex-wrap gap-4" aria-label="Footer">
            {[...NAV, ...MORE].map(([h, l]) => <Link key={h} href={h} className="hover:text-ink">{l}</Link>)}
            <Link href="/privacy" className="hover:text-ink">Privacy</Link>
            <Link href="/data-deletion" className="hover:text-ink">Data deletion</Link>
            <Link href="/login" className="hover:text-ink">Sign in</Link>
          </nav>
          {b.profiles && <span className="flex flex-wrap gap-3">{b.profiles.split(/\s+/).filter(Boolean).map((u) => <a key={u} href={u} rel="me noopener" target="_blank" className="hover:text-ink">{new URL(u).hostname.replace(/^www\./, "")}</a>)}</span>}
          <span>© {new Date().getFullYear()} {b.company || b.name}. Built for coaching institutes.</span>
        </div>
      </footer>
    </div>
  );
}
