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
  // A thin line that grows with a soft glowing head. No numbers and no spinner: it should feel like the page is moving, not like a download.
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]">
      <div className="relative h-full rounded-r-full bg-brand transition-[width] duration-300 ease-out" style={{ width: `${p}%`, boxShadow: "0 0 12px rgba(79,70,229,.55)" }}>
        <span className="absolute -right-1 top-1/2 h-2 w-20 -translate-y-1/2 rounded-full bg-brand/60 blur-[5px]" />
      </div>
    </div>
  );
}
