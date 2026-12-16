"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Fire this to start the bar for a navigation that is not a link click or GET form (for example router.push). */
export const NAV_START = "shell:navigate";

/**
 * 2px bar at the very top while a page is on its way. Starts on a same-site link click, a GET form submit or a
 * NAV_START event; ends when the address changes. No overlay: it never blocks clicks (pointer-events: none).
 */
export function TopProgress() {
  const [busy, setBusy] = useState(false);
  const path = usePathname(), sp = useSearchParams();
  useEffect(() => setBusy(false), [path, sp]);
  useEffect(() => {
    const go = (url: string) => { const u = new URL(url, location.href); if (u.origin === location.origin && u.pathname + u.search !== location.pathname + location.search) setBusy(true); };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      go(a.href);
    };
    const submit = (e: SubmitEvent) => { const f = e.target as HTMLFormElement; if (f.method.toLowerCase() === "get") go(`${f.action}?${new URLSearchParams(new FormData(f) as never)}`); };
    const start = () => setBusy(true);
    // Capture phase: Next's links cancel the browser's own navigation before a normal listener would see the click.
    document.addEventListener("click", click, true); document.addEventListener("submit", submit, true); addEventListener(NAV_START, start);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("submit", submit, true); removeEventListener(NAV_START, start); };
  }, []);
  useEffect(() => { if (!busy) return; const t = setTimeout(() => setBusy(false), 12000); return () => clearTimeout(t); }, [busy]); // never stuck
  if (!busy) return null;
  return <div aria-hidden className="top-progress"><div className="nav-progress" /></div>;
}
