import Link from "next/link";
import { CustomDates } from "@/components/client";
import { RangeMemory } from "@/components/range-memory";
import { PRESETS, type Span } from "@/lib/range";

/** Date filter bar: Today · Yesterday · Weekly · Monthly · Custom. `all` adds "All time" for pages that list everything by default. */
export function DateRange({ href, span, keep = {}, all = false, presets = PRESETS }: { href: string; span: Span | null; keep?: Record<string, string | undefined>; all?: boolean; presets?: [string, string][] }) {
  const kept = Object.entries(keep).filter(([, v]) => v) as [string, string][];
  const link = (extra: Record<string, string>) => `${href}?${new URLSearchParams([...kept, ...Object.entries(extra)])}`;
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-[12px] font-semibold transition ${on ? "bg-ink text-white shadow-sm" : "text-copy hover:text-ink"}`;
  return (
    <form method="get" action={href} className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
      <RangeMemory keys={presets.map(([k]) => k)} apply={!all} />
      {kept.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="inline-flex flex-wrap rounded-full border border-line bg-white p-0.5">
        {all && <Link href={link({})} aria-current={!span ? "true" : undefined} className={pill(!span)}>All time</Link>}
        {presets.map(([k, l]) => { const on = !!span && !span.custom && span.key === k; return <Link key={k} href={link({ range: k })} aria-current={on ? "true" : undefined} className={pill(on)}>{l}</Link>; })}
      </div>
      <CustomDates from={span?.fromDay ?? ""} to={span?.toDay ?? ""} on={!!span?.custom} apply />
    </form>
  );
}
