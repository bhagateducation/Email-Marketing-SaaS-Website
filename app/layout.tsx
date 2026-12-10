import type { Metadata, Viewport } from "next";
import { Public_Sans, Source_Serif_4 } from "next/font/google";
import { getSetting, platformBrand } from "@/lib/db";
import "./globals.css";

const body = Public_Sans({ subsets: ["latin"], variable: "--font-app", display: "swap" });
const head = Source_Serif_4({ subsets: ["latin"], weight: ["600"], variable: "--font-head", display: "swap" });
// Every page reads live data (plans, sessions, tenant records), so nothing is prerendered at build time.
export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f8fd" };

export async function generateMetadata(): Promise<Metadata> {
  const b = await platformBrand();
  const name = b.name;
  const seo = await getSetting("seo", { title: "", description: "", ogImage: "" }).catch(() => ({ title: "", description: "", ogImage: "" }));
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
    <html lang="en" className={`${body.variable} ${head.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
