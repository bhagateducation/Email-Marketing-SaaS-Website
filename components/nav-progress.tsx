"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Top progress bar with a % counter: starts the instant a link is clicked, so a click never looks ignored,
 *  and finishes when the new page is on screen. */
export function NavProgress() {
  const path = usePathname(), sp = useSearchParams().toString();
  const [p, setP] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined), safety = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), active = useRef(false);
  const stop = () => { clearInterval(tick.current); clearTimeout(safety.current); };

  useEffect(() => {
    if (!active.current) return;
    active.current = false; stop(); setP(100);
    const t = setTimeout(() => setP(0), 260);
    return () => clearTimeout(t);
  }, [path, sp]);

  useEffect(() => {
    const begin = () => {
      stop(); active.current = true; setP(12);
      // Fast at first, then slower, never past 94% until the page arrives.
      tick.current = setInterval(() => setP((v) => (v < 94 ? v + Math.max(1, (94 - v) * 0.12) : v)), 160);
      safety.current = setTimeout(() => { stop(); active.current = false; setP(0); }, 15_000);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      begin();
    };
    const onPop = () => begin();
    document.addEventListener("click", onClick);
    addEventListener("popstate", onPop);
    return () => { document.removeEventListener("click", onClick); removeEventListener("popstate", onPop); stop(); };
  }, []);

  if (!p) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100]">
      <div className="h-[3px] bg-gradient-to-r from-indigo-500 via-violet-500 to-pink-500 shadow-[0_0_8px_rgba(99,102,241,.7)] transition-[width] duration-200 ease-out" style={{ width: `${p}%` }} />
      <span className="absolute right-3 top-2 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink shadow-md ring-1 ring-line">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />{Math.round(p)}%
      </span>
    </div>
  );
}
