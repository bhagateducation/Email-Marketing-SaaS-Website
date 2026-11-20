import { NextResponse, type NextRequest } from "next/server";
import { RESERVED_SLUGS } from "@/lib/pure";

// Short workspace addresses: /army-study/leads is served by /w/army-study/leads, and old /w/... links move to the short form.
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const [, first = "", second = ""] = pathname.split("/");
  if (first === "w") {
    // Only page visits move; form posts and server actions keep working on the old address.
    if (second && !RESERVED_SLUGS.has(second) && req.method === "GET" && !req.headers.get("next-action")) {
      const url = req.nextUrl.clone(); url.pathname = pathname.slice(2); url.search = search;
      return NextResponse.redirect(url, 308);
    }
    return NextResponse.next();
  }
  if (first && /^[a-z0-9][a-z0-9-]*$/.test(first) && !RESERVED_SLUGS.has(first)) {
    const url = req.nextUrl.clone(); url.pathname = `/w${pathname}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|api/|favicon|.*\\.[a-z0-9]+$).*)"] };
