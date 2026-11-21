"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Remembers the last period picked (Today, 7 days...) in this browser and applies it on pages that open without one. */
export function RangeMemory({ keys, apply }: { keys: string[]; apply: boolean }) {
  const router = useRouter();
  useEffect(() => {
    try {
      const sp = new URLSearchParams(location.search), cur = sp.get("range");
      if (cur && keys.includes(cur)) return localStorage.setItem("range_pref", cur);
      if (apply && !cur && !sp.has("from") && !sp.has("to")) {
        const saved = localStorage.getItem("range_pref");
        if (saved && keys.includes(saved)) { sp.set("range", saved); router.replace(`${location.pathname}?${sp}`); }
      }
    } catch { /* storage blocked: the page just uses its default period */ }
  }, [keys, apply, router]);
  return null;
}
