import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/billing";

const PUBLIC_PAGES = ["", "/features", "/pricing", "/faq", "/demo", "/signup", "/login", "/privacy", "/data-deletion"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({ url: `${APP_URL()}${p || "/"}`, changeFrequency: "weekly", priority: p ? 0.7 : 1 }));
}
