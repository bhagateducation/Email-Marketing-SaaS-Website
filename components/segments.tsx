// Student categories (SMART_SEGMENTS) as one collapsible panel of cards, and as grouped <option>s for filters and audience pickers.
import Link from "next/link";
import { ChevronDown, ListFilter } from "lucide-react";
import { SEGMENT_GROUPS, SMART_SEGMENTS } from "@/lib/domain";

type About = "Batches" | "Test series" | "Batches and tests";
/** Which product a category is about, so "hot leads" or "bought" is never a guess. */
const ABOUT: Record<string, About> = {
  course_buyers: "Batches", demo_not_bought: "Batches", cancelled_not_bought: "Batches", hot_not_bought: "Batches", lapsed_buyers: "Batches", signup_not_bought: "Batches",
  test_series_only: "Test series", test_series_buyers: "Test series", test_takers: "Test series", test_takers_not_bought: "Test series", low_score: "Test series", high_score_not_bought: "Test series",
};
/** Full, plain names; anything not listed keeps its own label. */
const TITLE: Record<string, string> = {
  purchased: "Paid students: bought a batch or a test series",
  test_series_only: "Test series buyers only (no batch bought)",
  test_series_buyers: "Everyone who bought any test series",
  course_buyers: "Batch buyers: bought a full course, not only tests",
  never_bought: "Not bought anything yet (batch or test series)",
  bought_from_email: "Bought after our email",
  hot_score_not_bought: "Hot leads (score 50+): very likely to buy, not bought yet",
  warm_not_bought: "Warm leads (score 25 to 49): interested, not bought yet",
  cold_not_bought: "Cold leads (score under 25): little activity, not bought",
  demo_not_bought: "Took a demo class, not bought a batch",
  cancelled_not_bought: "Started a payment and cancelled, not bought",
  test_takers_not_bought: "Took a test, not bought a batch",
  hot_not_bought: "Hot from the app: cancelled a payment, not bought",
  low_score: "Low test scorers (under 40%)",
  high_score_not_bought: "Top test scorers (70%+), not bought",
  repeat_buyers: "Repeat buyers: 2 or more purchases",
};
export const segTitle = (k: string) => TITLE[k] ?? SMART_SEGMENTS[k]?.label ?? k;
export const segAbout = (k: string): About => ABOUT[k] ?? "Batches and tests";
const TONE: Record<About, string> = { Batches: "bg-emerald-50 text-emerald-700", "Test series": "bg-violet-50 text-violet-700", "Batches and tests": "bg-gray-100 text-gray-600" };

/** All categories, grouped, with the full name, what it means and whether it is about batches or test series. The open/closed state needs no script. */
export function SegmentChips({ href, active, clear }: { href: (key: string) => string; active?: string; clear?: string }) {
  return (
    <details className="group mb-3 rounded-2xl border border-line bg-white" aria-label="Student categories">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-[12.5px] [&::-webkit-details-marker]:hidden">
        <ListFilter className="h-4 w-4 text-brand" />
        <span className="font-semibold text-ink">Student category</span>
        <span className="min-w-0 truncate rounded-full bg-brand/10 px-2.5 py-0.5 font-semibold text-brand">{active && SMART_SEGMENTS[active] ? segTitle(active) : "All students"}</span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-mute transition group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-line/80 p-3">
        {clear && <Link href={clear} aria-current={!active ? "page" : undefined} className="inline-block rounded-xl border border-line px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:border-brand aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">All students</Link>}
        {SEGMENT_GROUPS.map((g) => {
          const list = Object.entries(SMART_SEGMENTS).filter(([, d]) => (d.group ?? "App activity") === g);
          return list.length ? (
            <section key={g}>
              <h3 className="mb-1.5 text-[11.5px] font-semibold text-mute">{g}</h3>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {list.map(([k, d]) => (
                  <Link key={k} href={href(k)} aria-current={active === k ? "page" : undefined}
                    className="block rounded-xl border border-line p-2.5 transition hover:border-brand hover:shadow-sm aria-[current=page]:border-brand aria-[current=page]:bg-brand/5 aria-[current=page]:ring-1 aria-[current=page]:ring-brand/30">
                    <span className="block text-[12.5px] font-semibold leading-snug text-ink">{segTitle(k)}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-mute">{d.desc}</span>
                    <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${TONE[segAbout(k)]}`}>{segAbout(k)}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null;
        })}
      </div>
    </details>
  );
}

/** Every category as <optgroup>s by section. `prefix` is put before each value (campaign audiences use "smart:"). */
export function SegmentOptions({ prefix = "", mailableOnly }: { prefix?: string; mailableOnly?: boolean }) {
  return (
    <>
      {SEGMENT_GROUPS.map((g) => {
        const list = Object.entries(SMART_SEGMENTS).filter(([, d]) => (d.group ?? "App activity") === g && (!mailableOnly || d.subject));
        return list.length ? <optgroup key={g} label={g}>{list.map(([k]) => <option key={k} value={prefix + k}>{segTitle(k)} ({segAbout(k).toLowerCase()})</option>)}</optgroup> : null;
      })}
    </>
  );
}
