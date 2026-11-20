// Student categories (SMART_SEGMENTS) as quick chips and as grouped <option>s for filters and audience pickers.
import Link from "next/link";
import { SEGMENT_GROUPS, SMART_SEGMENTS } from "@/lib/domain";

/** The categories marketers reach for most, in the order they are shown as chips. */
const QUICK = ["purchased", "test_series_only", "course_buyers", "never_bought", "bought_from_email", "hot_score_not_bought", "warm_not_bought", "cold_not_bought",
  "demo_not_bought", "cancelled_not_bought", "clicked_not_bought", "repeat_buyers", "new_not_bought", "from_ads_not_bought", "callable_not_bought", "quiet_90"];

/** One scrollable row of category chips. `href(key)` builds the link; the active one is highlighted. */
export function SegmentChips({ href, active, clear }: { href: (key: string) => string; active?: string; clear?: string }) {
  return (
    <nav aria-label="Student categories" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      {clear && <Link href={clear} aria-current={!active ? "page" : undefined} className="chip shrink-0 border border-line bg-white px-2.5 py-1 text-[11.5px] text-copy hover:border-brand aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">All students</Link>}
      {QUICK.filter((k) => SMART_SEGMENTS[k]).map((k) => (
        <Link key={k} href={href(k)} title={SMART_SEGMENTS[k].desc} aria-current={active === k ? "page" : undefined}
          className="chip shrink-0 border border-line bg-white px-2.5 py-1 text-[11.5px] font-medium text-copy hover:border-brand hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">
          {SMART_SEGMENTS[k].label}
        </Link>
      ))}
    </nav>
  );
}

/** Every category as <optgroup>s by section. `prefix` is put before each value (campaign audiences use "smart:"). */
export function SegmentOptions({ prefix = "", mailableOnly }: { prefix?: string; mailableOnly?: boolean }) {
  return (
    <>
      {SEGMENT_GROUPS.map((g) => {
        const list = Object.entries(SMART_SEGMENTS).filter(([, d]) => (d.group ?? "App activity") === g && (!mailableOnly || d.subject));
        return list.length ? <optgroup key={g} label={g}>{list.map(([k, d]) => <option key={k} value={prefix + k}>{d.label}</option>)}</optgroup> : null;
      })}
    </>
  );
}
