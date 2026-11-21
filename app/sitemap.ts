import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/billing";

const PUBLIC_PAGES = ["", "/features", "/pricing", "/faq", "/about", "/contact", "/demo", "/signup", "/login", "/privacy", "/data-deletion"];
// shortcut: lastmod is the build (deploy) time, not each page's own edit time; track per-page dates if pages change on different schedules.
const BUILT = new Date();

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({ url: `${APP_URL()}${p || "/"}`, lastModified: BUILT, changeFrequency: "weekly", priority: p ? 0.7 : 1 }));
}
