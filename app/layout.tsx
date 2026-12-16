import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { getSetting, platformBrand, ROOT_META_KEY } from "@/lib/db";
import { memo } from "@/lib/memo";
import "./globals.css";

// One font for text and headings; globals.css points --font-head at --font-app.
const font = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-app", display: "swap" });
// Every page reads live data (plans, sessions, tenant records), so nothing is prerendered at build time. Kept: without it
// the build would prerender pages and read the database (this generateMetadata, public pages), which the build host may not reach.
export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f4f6fb" };

export async function generateMetadata(): Promise<Metadata> {
  // Read on every page and every refresh: kept 60 s per process; saving Site settings (brand, seo) forgets it at once.
  const [b, seo] = await memo(ROOT_META_KEY, 60_000, () => Promise.all([
    platformBrand(),
    getSetting("seo", { title: "", description: "", ogImage: "" }).catch(() => ({ title: "", description: "", ogImage: "" })),
  ]));
  const name = b.name;
  const title = seo.title ? `${name}: ${seo.title}` : name;
  return {
    metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
    title: { default: title, template: `%s · ${name}` },
    description: seo.description,
    openGraph: { title, description: seo.description, siteName: name, type: "website", images: seo.ogImage ? [seo.ogImage] : undefined },
    icons: { ...(b.icon ? { icon: b.icon } : {}), apple: "/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
    twitter: { card: seo.ogImage ? "summary_large_image" : "summary", title, description: seo.description },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
