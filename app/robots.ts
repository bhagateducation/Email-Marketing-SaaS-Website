import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/billing";

// Public marketing pages are open to search engines and AI crawlers; signed-in areas and APIs are not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/w/", "/admin", "/cmsone", "/api/", "/app", "/a/", "/t/", "/u/", "/p/", "/verify/", "/sandbox/", "/account", "/checkout/", "/invite/", "/reset/"] }],
    sitemap: `${APP_URL()}/sitemap.xml`,
  };
}
