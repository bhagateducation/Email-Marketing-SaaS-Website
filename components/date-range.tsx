import Link from "next/link";
import { CustomDates, PhonePeriod } from "@/components/client";
import { PRESETS, type Span } from "@/lib/range";

/** Date filter bar: Today · Yesterday · Weekly · Monthly · Custom. `all` adds "All time" for pages that list everything by default. */
export function DateRange({ href, span, keep = {}, all = false, presets = PRESETS }: { href: string; span: Span | null; keep?: Record<string, string | undefined>; all?: boolean; presets?: [string, string][] }) {
  const kept = Object.entries(keep).filter(([, v]) => v) as [string, string][];
  const link = (extra: Record<string, string>) => `${href}?${new URLSearchParams([...kept, ...Object.entries(extra)])}`;
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-[12px] font-semibold transition ${on ? "bg-ink text-white shadow-sm" : "text-copy hover:text-ink"}`;
  const items = [...(all ? [{ label: "All time", href: link({ range: "all" }), on: !span }] : []), ...presets.map(([k, l]) => ({ label: l, href: link({ range: k }), on: !!span && !span.custom && span.key === k }))];
  return (
    <>
      <PhonePeriod items={items} from={span?.fromDay ?? ""} to={span?.toDay ?? ""} custom={!!span?.custom} action={href} keep={kept} current={span?.label} />
      <form method="get" action={href} className="hidden flex-wrap items-center gap-1.5 sm:flex" role="group" aria-label="Date range">
        {kept.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="inline-flex flex-wrap rounded-full border border-line bg-white p-0.5">
          {items.map((i) => <Link key={i.href} href={i.href} aria-current={i.on ? "true" : undefined} className={pill(i.on)}>{i.label}</Link>)}
        </div>
        <CustomDates from={span?.fromDay ?? ""} to={span?.toDay ?? ""} on={!!span?.custom} apply />
      </form>
    </>
  );
}
