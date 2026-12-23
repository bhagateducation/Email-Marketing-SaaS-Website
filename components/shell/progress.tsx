"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Fire this to start the line for a navigation that is not a link click or GET form (for example router.push). */
export const NAV_START = "shell:navigate";
const BUSY = "shell:busy";

/**
 * The one loading sign of the whole site: a thin line at the very top. It runs while a page is on its way (a same-site link click, a GET
 * form or NAV_START, until the address changes) and while anything on the page is <Busy /> (a button saving, a file uploading).
 * It sits in the browser's top layer, so it also shows over an open popup, and it never blocks clicks.
 */
export function TopProgress() {
  const [moving, setMoving] = useState(false), [jobs, setJobs] = useState(0);
  const bar = useRef<HTMLDivElement>(null), path = usePathname(), sp = useSearchParams();
  useEffect(() => setMoving(false), [path, sp]);
  useEffect(() => {
    const go = (url: string) => { const u = new URL(url, location.href); if (u.origin === location.origin && u.pathname + u.search !== location.pathname + location.search) setMoving(true); };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      go(a.href);
    };
    const submit = (e: SubmitEvent) => { const f = e.target as HTMLFormElement; if (f.method.toLowerCase() === "get") go(`${f.action}?${new URLSearchParams(new FormData(f) as never)}`); };
    const start = () => setMoving(true), count = (e: Event) => setJobs((n) => Math.max(0, n + (e as CustomEvent<number>).detail));
    // Capture phase: Next's links cancel the browser's own navigation before a normal listener would see the click.
    document.addEventListener("click", click, true); document.addEventListener("submit", submit, true); addEventListener(NAV_START, start); addEventListener(BUSY, count);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("submit", submit, true); removeEventListener(NAV_START, start); removeEventListener(BUSY, count); };
  }, []);
  useEffect(() => { if (!moving) return; const t = setTimeout(() => setMoving(false), 12000); return () => clearTimeout(t); }, [moving]); // never stuck
  const on = moving || jobs > 0;
  useEffect(() => { if (on) bar.current?.showPopover?.(); }, [on]);
  if (!on) return null;
  return <div ref={bar} popover="manual" role="progressbar" aria-label="Loading" className="top-progress"><div className="nav-progress" /></div>;
}

/** Render this while something is being saved, sent or fetched: it draws nothing itself, it keeps the line at the top running. */
export function Busy() {
  useEffect(() => {
    dispatchEvent(new CustomEvent(BUSY, { detail: 1 }));
    return () => { dispatchEvent(new CustomEvent(BUSY, { detail: -1 })); };
  }, []);
  return null;
}
