"use client";
import { useRouter } from "next/navigation";
import { KINDS } from "@/lib/pure";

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
        <option value="">All products (combined)</option>
        {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );
}
