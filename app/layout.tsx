import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { getSetting } from "@/lib/db";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
// Every page reads live data (plans, sessions, tenant records), so nothing is prerendered at build time.
export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f8fc" };

export async function generateMetadata(): Promise<Metadata> {
  const name = process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow";
  const seo = await getSetting("seo", { title: "", description: "", ogImage: "" }).catch(() => ({ title: "", description: "", ogImage: "" }));
  const title = seo.title ? `${name}: ${seo.title}` : name;
  return {
    metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
    title: { default: title, template: `%s · ${name}` },
    description: seo.description,
    openGraph: { title, description: seo.description, siteName: name, type: "website", images: seo.ogImage ? [seo.ogImage] : undefined },
    twitter: { card: seo.ogImage ? "summary_large_image" : "summary", title, description: seo.description },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>{children}</body>
    </html>
  );
}
