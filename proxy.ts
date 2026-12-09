import { NextResponse, type NextRequest } from "next/server";
import { RESERVED_SLUGS } from "@/lib/pure";

// Short workspace addresses: /my-institute/leads is served by /w/my-institute/leads, and old /w/... links move to the short form.
const MD_PATHS = new Set(["/", "/features", "/pricing", "/faq", "/about", "/contact", "/demo"]);

// The site moved domains: page visits on the old one go to the new one. API routes (cron, webhooks) are outside the matcher and keep working.
const MOVED: Record<string, string> = { "marketing.armystudy.in": "https://marketing.growthsupport.in" };

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  if (MOVED[host] && req.method === "GET" && !req.headers.get("next-action")) return NextResponse.redirect(`${MOVED[host]}${pathname}${search}`, 301);
  // Next re-runs the proxy for rewrite destinations. Mark internal workspace
  // rewrites so they are not canonicalized back to their public URL.
  const internalWorkspaceRewrite = req.headers.get("x-internal-workspace-rewrite") === "1";
  // AI agents asking for Markdown get a compact version of the public page instead of the full HTML.
  if (req.method === "GET" && MD_PATHS.has(pathname) && (req.headers.get("accept") ?? "").includes("text/markdown")) {
    const url = req.nextUrl.clone(); url.pathname = `/api/md/${pathname === "/" ? "home" : pathname.slice(1)}`;
    return NextResponse.rewrite(url);
  }
  const [, first = "", second = ""] = pathname.split("/");
  if (first === "w") {
    if (internalWorkspaceRewrite) return NextResponse.next();
    // Only page visits move; form posts and server actions keep working on the old address.
    if (second && !RESERVED_SLUGS.has(second) && req.method === "GET" && !req.headers.get("next-action")) {
      const url = req.nextUrl.clone(); url.pathname = pathname.slice(2); url.search = search;
      return NextResponse.redirect(url, 308);
    }
    return NextResponse.next();
  }
  if (first && /^[a-z0-9][a-z0-9-]*$/.test(first) && !RESERVED_SLUGS.has(first)) {
    const url = req.nextUrl.clone(); url.pathname = `/w${pathname}`;
    const headers = new Headers(req.headers);
    headers.set("x-internal-workspace-rewrite", "1");
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|api/|favicon|.*\\.[a-z0-9]+$).*)"] };
