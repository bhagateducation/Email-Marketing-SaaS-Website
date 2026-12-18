import { Suspense } from "react";
import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { ArrowRight, CalendarClock, ChartPie, Gauge, Lightbulb, Rocket, Target } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { readScope } from "@/lib/scope";
import { loadAnalytics } from "@/lib/analytics";
import { growthInsights } from "@/lib/insights";
import { Badge, Card, Empty, PageHeader, SectionTitle, Stat, Upgrade } from "@/components/ui";
import { Columns, Funnel, Ring } from "@/components/charts";
import { fmtDate } from "@/lib/pure";
import { ActionButton, FilterMenu } from "@/components/client";
import { emailAudience } from "@/app/actions/email";
import { Tick, TickIcon } from "@/components/tick";

export const metadata = { title: "Growth plan" };
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%

// A 90-day playbook for a coaching institute selling through an Appx app. Each step points at the panel feature that does it.
const PLAYBOOK: [string, string, [string, string][]][] = [
  ["Days 1–7: stop the leaks", "Win back students who almost paid.", [
    ["Turn on Payment recovery and Welcome emails", "/email-automation"],
    ["Call every hot lead from the cancelled-payments list", "/appx-analytics?tab=students"],
    ["Check the courses with the most demos and fewest buyers", "/smart-analytics"],
  ]],
  ["Days 8–30: convert what you already have", "Every signup, demo and test taker is a warm lead.", [
    ["Send each course's non-paid batch a dated offer", "/campaigns"],
    ["Invite top scorers to the full course; send low scorers a study plan", "/appx-marketing"],
    ["Set a monthly sales goal and check it weekly", "/appx-analytics?tab=revenue"],
  ]],
  ["Days 31–90: grow and repeat", "Help returning students choose their next course.", [
    ["Review which courses students buy together", "/appx-analytics?tab=products"],
    ["Offer past buyers the next course or a bundle at a loyalty price", "/customers?tab=customers"],
    ["Launch new courses with a landing page and an early-bird offer", "/pages"],
  ]],
];

export default async function Growth({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "reports.view");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Growth plan" points={["Ranked next steps to grow sales", "Monthly goal and projection"]} />;
  const base = `/${slug}`;
  const scope = await readScope();
  return (
    <>
      <PageHeader info={HELP.growth} title="Growth plan" icon={<Rocket />} tone="pink" desc="What to do next, ranked by likely impact, from your own Appx data for the selected period.">
              <FilterMenu bare />
      </PageHeader>
      <Suspense key={JSON.stringify([sp, scope])} fallback={<Card title="Growth insights"><p role="status" className="text-sm text-mute">Loading growth insights…</p></Card>}>
        <GrowthResults ctx={ctx} slug={slug} sp={sp} scope={scope} />
      </Suspense>
      <GrowthPlaybook base={base} />
    </>
  );
}

async function GrowthResults({ ctx, slug, sp, scope }: { ctx: Awaited<ReturnType<typeof wsPage>>; slug: string; sp: Record<string, string>; scope: Awaited<ReturnType<typeof readScope>> }) {
  const A = await loadAnalytics(ctx, { ...sp, kind: scope });
  const { s } = A;
  const insights = growthInsights(s, { goal: A.goals.monthly, monthNet: A.month.net, dayOfMonth: A.month.dayOfMonth, daysInMonth: A.month.daysInMonth });
  const canEmail = ctx.can("campaigns.manage");
  // Health score: a simple weighted blend of the four rates an institute controls most.
  const parts = [
    ["Signup → purchase", Math.min(100, pct(s.funnel.bought, s.funnel.reached) * 4)],
    ["Payment recovery", s.recovery.cancelled ? pct(s.recovery.recovered, s.recovery.cancelled) * 2 : 100],
    ["Refunds kept low", 100 - Math.min(100, pct(s.count.refund ?? 0, s.count.purchase ?? 0) * 5)],
    ["Repeat buyers", Math.min(100, pct(s.buyers.repeat, s.buyers.count) * 4)],
  ] as [string, number][];
  const health = Math.round(parts.reduce((a, [, v]) => a + Math.min(100, v), 0) / parts.length);
  const projected = A.month.dayOfMonth ? Math.round((A.month.net / A.month.dayOfMonth) * A.month.daysInMonth) : 0;

  return (
    <>
      <div className="stagger mb-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <Card title="Growth health" icon={<Gauge />} info={<><p>The average of four scores from 0 to 100, from your app data for the selected period:</p><ul><li><b>Signup → purchase</b>: share of students who reached the app and bought, × 4 (25% or more scores 100).</li><li><b>Payment recovery</b>: share of cancelled payments where the student later bought the same course, × 2 (50% scores 100; 100 when nothing was cancelled).</li><li><b>Refunds kept low</b>: 100 minus refunds ÷ purchases × 5 (20% refunds scores 0).</li><li><b>Repeat buyers</b>: share of buyers with more than one purchase, × 4.</li></ul></>}>
          <div className="flex items-center gap-4"><Ring size={88} pct={health} color={health >= 70 ? "#10b981" : health >= 40 ? "#f59e0b" : "#ef4444"} />
          <ul className="min-w-0 flex-1 space-y-1 text-[12px]">{parts.map(([l, v]) => <li key={l} className="flex justify-between"><span>{l}</span><b className="tabular-nums text-ink">{Math.round(Math.min(100, v))}</b></li>)}</ul></div>
        </Card>
        <div className="metric-grid">
          <Stat href={`/${slug}/appx-analytics?tab=revenue`} icon={<Target />} tone="green" label="This month so far" value={money(A.month.net)} sub={A.goals.monthly ? `Goal ${money(A.goals.monthly)}` : "No goal set"} />
          <Stat href={`/${slug}/appx-analytics?tab=revenue`} icon={<CalendarClock />} tone="blue" label="Projected this month" value={money(projected)} sub={A.goals.monthly ? `${pct(projected, A.goals.monthly)}% of goal` : undefined} />
          <Stat icon={<Lightbulb />} tone="orange" label="Open suggestions" value={String(insights.length)} />
          <Stat href={`/${slug}/leads?smart=cancelled_not_bought`} icon={<TickIcon />} tone="purple" label="Students to win back" value={String(s.winBack)} sub="Cancelled or signed up, not bought yet" />
        </div>
      </div>

      {(s.months.length > 0 || s.funnel.reached > 0) && (
        <div className="mb-3 grid gap-3 lg:grid-cols-[1.5fr_1fr]">
          <Card title="Sales by month" icon={<Target />} info={<p>App purchases minus refunds for each month, last 12 months with sales. The dashed line is your monthly goal, set in Analytics → Revenue. Hover a column for the number of orders.</p>} sub={A.goals.monthly ? `Net of refunds · goal ${money(A.goals.monthly)} a month` : "Net of refunds · set a monthly goal in Analytics to see it here"}>
            {s.months.length === 0 ? <Empty title="No sales yet" /> : <Columns money color="#10b981" name="Net sales" height={150} target={A.goals.monthly || undefined} data={s.months.slice(-12).map((m) => ({ label: fmtDate(new Date(`${m.label}-15T12:00:00Z`), ctx.ws.timezone).replace(/^\d+ /, ""), value: m.net, hint: `${m.purchases} orders` }))} />}
          </Card>
          <Card title="Signup to purchase" icon={<Rocket />} sub="Each student counted once" info={<ul><li><b>Reached the app</b>: different students (by email) with an app signup, demo request or contact enquiry in this period.</li><li><b>Bought</b>: how many of those students also have a purchase.</li><li>A low last step is your biggest sales opportunity: email or call the ones who did not buy.</li></ul>}>
            <Funnel steps={[{ label: "Reached the app", value: s.funnel.reached, note: `${s.funnel.demo.toLocaleString("en-IN")} of them attended a demo` }, { label: "Bought", value: s.funnel.bought, color: "#10b981" }]} />
          </Card>
        </div>
      )}
      <Card title="Suggestions for you" icon={<Lightbulb />} info={<ul><li>Built from your app data for the selected period, highest likely earnings first.</li><li>A suggestion&apos;s button opens a campaign draft already aimed at the right students. Nothing sends until you press Send.</li><li>Suggestions go away by themselves when the numbers behind them improve.</li></ul>} sub="Highest impact first. Drafts open in the campaign editor; nothing sends until you press Send." pad={false}>
        {insights.length === 0 ? <Empty title="No suggestions yet" desc="Suggestions appear once your app sends signups, purchases and tests." /> : (
          <ul className="stagger divide-y divide-line/70">
            {insights.map((x, i) => (
              <li key={x.title} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[12px] font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1 basis-[220px]">
                  <div className="flex flex-wrap items-center gap-1.5"><Badge tone={x.tone}>{x.area}</Badge><span className="text-[13px] font-semibold text-ink">{x.title}</span></div>
                  <p className="mt-0.5 text-[12.5px]">{x.detail}</p>
                </div>
                {x.audience && canEmail && <ActionButton action={emailAudience.bind(null, slug)} fields={{ audience: x.audience }} className="btn-primary btn-sm">{x.cta}<ArrowRight className="h-3.5 w-3.5" /></ActionButton>}
              </li>
            ))}
          </ul>
        )}
      </Card>

    </>
  );
}

function GrowthPlaybook({ base }: { base: string }) {
  return (
    <>
      <SectionTitle icon={<CalendarClock />}>90-day growth playbook</SectionTitle>
      <div className="insight-grid-three">
        {PLAYBOOK.map(([title, sub, steps], i) => (
          <Card key={title} title={title} sub={sub} icon={<span className="text-[11px] font-bold">{i + 1}</span>}>
            <ul className="space-y-1.5">{steps.map(([l, href]) => <li key={l}><Link href={base + href} className="group flex items-start gap-2 rounded-lg px-1 py-1 text-[12.5px] text-ink hover:bg-indigo-50/60"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="flex-1">{l}</span><ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mute opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" /></Link></li>)}</ul>
          </Card>
        ))}
      </div>
    </>
  );
}
