// Student categories (SMART_SEGMENTS) as one collapsible panel of cards, and as grouped <option>s for filters and audience pickers.
import Link from "next/link";
import { BadgeIndianRupee, ChevronDown, CircleX, ClipboardCheck, Flame, Gift, History, ListFilter, Mail, MailX, MousePointerClick, PlayCircle, Repeat, ShoppingBag, Smartphone, Snowflake, Sparkles, Sun, TrendingDown, Trophy, Undo2, UserX, Users, Link2, type LucideIcon } from "lucide-react";
import { SEGMENT_GROUPS, SMART_SEGMENTS } from "@/lib/domain";

type About = "Courses" | "Test series" | "Courses and tests";
/** Which product a category is about, so "hot leads" or "bought" is never a guess. */
const ABOUT: Record<string, About> = {
  course_buyers: "Courses", demo_not_bought: "Courses", cancelled_not_bought: "Courses", hot_not_bought: "Courses", lapsed_buyers: "Courses", signup_not_bought: "Courses",
  test_series_only: "Test series", test_series_buyers: "Test series", test_takers: "Test series", test_takers_not_bought: "Test series", low_score: "Test series", high_score_not_bought: "Test series",
};
/** Full, plain names; anything not listed keeps its own label. */
const TITLE: Record<string, string> = {
  purchased: "Paid students: bought a course or a test series",
  test_series_only: "Test series buyers only (no course bought)",
  test_series_buyers: "Everyone who bought any test series",
  course_buyers: "Course buyers: bought a full course, not only tests",
  never_bought: "Not bought anything yet (course or test series)",
  bought_from_email: "Bought after our email",
  hot_score_not_bought: "Hot leads (score 50+): very likely to buy, not bought yet",
  warm_not_bought: "Warm leads (score 25 to 49): interested, not bought yet",
  cold_not_bought: "Cold leads (score under 25): little activity, not bought",
  demo_not_bought: "Took a demo class, not bought a course",
  cancelled_not_bought: "Started a payment and cancelled, not bought",
  test_takers_not_bought: "Took a test, not bought a course",
  hot_not_bought: "Hot from the app: cancelled a payment, not bought",
  low_score: "Low test scorers (under 40%)",
  high_score_not_bought: "Top test scorers (70%+), not bought",
  repeat_buyers: "Repeat buyers: 2 or more purchases",
};
export const segTitle = (k: string) => TITLE[k] ?? SMART_SEGMENTS[k]?.label ?? k;
export const segAbout = (k: string): About => ABOUT[k] ?? "Courses and tests";
const TONE: Record<About, string> = { Courses: "bg-emerald-50 text-emerald-700", "Test series": "bg-violet-50 text-violet-700", "Courses and tests": "bg-gray-100 text-gray-600" };

/** An icon for each category (matched on its key), and one colour per section so the cards read at a glance. */
const ICONS: [RegExp, LucideIcon][] = [
  [/refund/, Undo2], [/lapsed|past/, History], [/repeat/, Repeat], [/big|spend|revenue/, BadgeIndianRupee], [/hot/, Flame], [/warm/, Sun], [/cold/, Snowflake],
  [/high_score/, Trophy], [/low_score/, TrendingDown], [/test/, ClipboardCheck], [/demo/, PlayCircle], [/cancel/, CircleX], [/free/, Gift],
  [/never|not_bought|never_bought/, UserX], [/new|joined|week|month|days/, Sparkles], [/signup|app/, Smartphone], [/failed|bounce/, MailX],
  [/click/, MousePointerClick], [/open|email|mail/, Mail], [/source|utm|link/, Link2], [/buyer|purchas|bought/, ShoppingBag],
];
const iconFor = (k: string): LucideIcon => ICONS.find(([r]) => r.test(k))?.[1] ?? Users;
const GROUP_TONE: Record<string, string> = {
  "Buyers": "from-emerald-500 to-teal-600", "Not bought yet": "from-amber-500 to-orange-600", "Hot, warm and cold": "from-pink-500 to-rose-600",
  "Email engagement": "from-sky-500 to-blue-600", "App activity": "from-violet-500 to-purple-600", "Contact and source": "from-slate-600 to-slate-800",
};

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
              <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-ink">{g}<span className="rounded-full bg-gray-100 px-1.5 py-px text-[10.5px] font-semibold text-mute">{list.length}</span><span className="h-px flex-1 bg-line/70" /></h3>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {list.map(([k, d]) => { const I = iconFor(k); return (
                  <Link key={k} href={href(k)} aria-current={active === k ? "page" : undefined}
                    className="group/c flex items-start gap-3 rounded-2xl border border-line bg-white p-3 transition hover:-translate-y-px hover:border-brand/50 hover:shadow-md aria-[current=page]:border-brand aria-[current=page]:bg-brand/5 aria-[current=page]:ring-1 aria-[current=page]:ring-brand/30">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${GROUP_TONE[g] ?? GROUP_TONE["Contact and source"]}`}><I className="h-[18px] w-[18px]" strokeWidth={2.3} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold leading-snug text-ink">{segTitle(k)}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-mute">{d.desc}</span>
                      <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${TONE[segAbout(k)]}`}>{segAbout(k)}</span>
                    </span>
                  </Link>
                ); })}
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
