"use client";
import { useRouter } from "next/navigation";
import { Layers } from "lucide-react";
import { KINDS } from "@/lib/kinds";

/** Top-bar menu: show everything combined, or only one product type (courses, test series, digital products, other) across the lists. */
export function ScopePicker({ value }: { value: string }) {
  const router = useRouter();
  const set = (v: string) => {
    document.cookie = `scope_kind=${v}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  return (
    <label className="flex items-center gap-1.5 text-[12px] font-semibold text-copy">
      <span className="sr-only sm:not-sr-only">Show</span>
      <select value={value} onChange={(e) => set(e.target.value)} className="input h-8 w-auto text-[12.5px]" aria-label="Product type to show">
        <option value="">All (combined)</option>
        {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );
}

/** A bar on every page while one product type is chosen, with a one-tap way back to everything. */
export function ScopeBanner({ label }: { label: string }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2 bg-indigo-50 px-3 py-1.5 text-[12.5px] text-indigo-900" role="status">
      <Layers className="h-4 w-4 shrink-0" strokeWidth={2.3} aria-hidden /><span>Showing <b>{label}</b> only, in every list and report.</span>
      <button type="button" className="btn btn-sm ml-auto" onClick={() => { document.cookie = "scope_kind=; path=/; max-age=0; samesite=lax"; router.refresh(); }}>Show all</button>
    </div>
  );
}
