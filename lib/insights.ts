// Growth suggestions computed from Appx analytics. Pure: no database or framework imports, so tests run it directly.
import type { appxStats } from "./appx-map.ts";
import { hour12 } from "./pure.ts";
import type { Perm } from "./perm.ts";

// Exam groups recognised in course names, for institutes whose app does not send a category. First match wins.
const GROUPS: [RegExp, string][] = [
  [/agniveer|agnipath/i, "Agniveer"], [/\bnda\b|\bcds\b|\bafcat\b|\bssb\b|\btes\b/i, "Officer exams (NDA, CDS, AFCAT, SSB)"],
  [/air ?force|\biaf\b|\bx ?group|\by ?group/i, "Air Force"], [/navy|\bssr\b|\bmr\b|\bnmr?\b|medical assistant/i, "Navy"],
  [/army|\bgd\b|\btdn\b|\bwmp\b|\bta\b|territorial|\bclerk\b|\bnursing assistant/i, "Army"],
  [/police|constable|\bsi\b|daroga/i, "Police"], [/\bssc\b|\bcgl\b|\bchsl\b|\bmts\b/i, "SSC"],
  [/\bcapf\b|\bbsf\b|\bcrpf\b|\bcisf\b|\bitbp\b|\bssb\b|assam rifles/i, "Paramilitary (CAPF)"], [/railway|\brrb\b|\bntpc\b/i, "Railways"],
];
/** A category guessed from a course name, or "" when nothing matches. */
export const guessCategory = (name: string) => GROUPS.find(([re]) => re.test(name))?.[1] ?? "";

export const AD_CHANNELS = ["Meta (Facebook / Instagram)", "Google Ads", "YouTube", "Telegram", "WhatsApp", "Influencer", "Offline / print", "Other"];

type Stats = ReturnType<typeof appxStats>;
export type Insight = { tone: "red" | "orange" | "green" | "blue" | "purple"; area: string; title: string; detail: string; impact: number; audience?: string; href?: string; cta?: string };
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%
const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

/** Ranked, data-backed suggestions. `impact` is a rough rupee or student count used only for ordering. */
export function growthInsights(s: Stats, o: { spend?: number; goal?: number; monthNet?: number; dayOfMonth?: number; daysInMonth?: number } = {}): Insight[] {
  const out: Insight[] = [];
  const c = (e: string) => s.count[e] ?? 0;
  const aov = c("purchase") ? s.gross / c("purchase") : 0;
  const openCancels = s.recovery.cancelled - s.recovery.recovered;
  if (openCancels > 0) out.push({ tone: "red", area: "Recovery", title: `${openCancels} cancelled payments are not recovered`, impact: openCancels * aov * 0.25,
    detail: `Recovery rate is ${pct(s.recovery.recovered, s.recovery.cancelled)}%. A reminder within 1 hour and a call to hot leads usually wins back a quarter of them, about ${inr(openCancels * aov * 0.25)} at your average order.`,
    audience: "cancelled_not_bought", cta: "Email them now" });
  const notBought = s.funnel.reached - s.funnel.bought;
  if (s.funnel.reached >= 10 && pct(s.funnel.bought, s.funnel.reached) < 15) out.push({ tone: "orange", area: "Conversion", title: `Only ${pct(s.funnel.bought, s.funnel.reached)}% of new students buy`, impact: notBought * aov * 0.05,
    detail: `${notBought.toLocaleString("en-IN")} students signed up, took a demo or contacted you without buying. A 3-email welcome series with a time-limited coupon is the fastest lift.`, audience: "signup_not_bought", cta: "Draft welcome campaign" });
  if (s.funnel.demo >= 5) { const demoBuy = s.byCourse.reduce((a, r) => a + r.demos, 0), sold = s.byCourse.reduce((a, r) => a + (r.demos ? r.purchases : 0), 0);
    if (pct(sold, demoBuy) < 20) out.push({ tone: "orange", area: "Demos", title: "Demo students are not converting", impact: (demoBuy - sold) * aov * 0.1,
      detail: `Demo to purchase is ${pct(sold, demoBuy)}%. Send the demo follow-up within 24 hours with the batch start date and seats left.`, audience: "demo_not_bought", cta: "Follow up demos" }); }
  const high = s.scoreBuckets[3] + s.scoreBuckets[4];
  if (high > 0) out.push({ tone: "green", area: "Tests", title: `${high} students scored 60% or more`, impact: high * aov * 0.08,
    detail: "Top scorers are your easiest upsell: invite them to the full course or a rank-booster batch while the result is fresh.", audience: "high_score_not_bought", cta: "Invite top scorers" });
  const low = s.scoreBuckets[0] + s.scoreBuckets[1];
  if (low > 0) out.push({ tone: "blue", area: "Tests", title: `${low} students scored under 40%`, impact: low * aov * 0.04,
    detail: "Send a study plan and a doubt-session invite. Students who feel helped after a bad test are more likely to buy a course.", audience: "low_score", cta: "Send study plan" });
  const refundRate = pct(c("refund"), c("purchase"));
  if (c("refund") >= 2 && refundRate >= 5) { const worst = [...s.byCourse].sort((a, b) => b.refunds - a.refunds)[0];
    out.push({ tone: "red", area: "Refunds", title: `Refund rate is ${refundRate}%`, impact: s.refundAmt, detail: `${inr(s.refundAmt)} refunded${worst?.refunds ? `, most on “${worst.label}”` : ""}. Check that course's demo and description match what students get.`, audience: "refunded", cta: "Ask for feedback" }); }
  const peak = s.heat.flatMap((row, d) => row.map((v, h) => ({ v, d, h }))).sort((a, b) => b.v - a.v)[0];
  if (peak?.v) out.push({ tone: "purple", area: "Timing", title: `Students buy most on ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][peak.d]} around ${hour12(peak.h)}`, impact: aov,
    detail: "Schedule campaigns 30 to 60 minutes before this slot so the email is on top of the inbox when students are ready." });
  const repeat = pct(s.buyers.repeat, s.buyers.count);
  if (s.buyers.count >= 5 && repeat < 20) out.push({ tone: "blue", area: "Repeat sales", title: `${repeat}% of buyers bought again`, impact: s.buyers.count * aov * 0.05,
    detail: "Offer existing students a bundle or the next level (mock tests, interview prep) at a loyalty price.", audience: "buyers", cta: "Email past buyers" });
  const topCoupon = s.byCoupon[0];
  if (topCoupon && c("purchase") && pct(topCoupon.n, c("purchase")) >= 20) out.push({ tone: "purple", area: "Offers", title: `Coupon ${topCoupon.label} drives ${pct(topCoupon.n, c("purchase"))}% of sales`, impact: topCoupon.amt * 0.1,
    detail: "Your students respond to coupons. Run a short, dated offer for students who have not bought yet." });
  if (o.spend) { const roas = s.net / o.spend;
    out.push({ tone: roas >= 3 ? "green" : roas >= 1 ? "orange" : "red", area: "Ads", title: `Ads return ${roas.toFixed(1)}× what they cost`, impact: o.spend,
      detail: roas >= 3 ? "Healthy return. Move budget toward the channel and course with the best return on the Ads & ROI tab." : `You spent ${inr(o.spend)} for ${inr(s.net)} in net sales. Pause the weakest channel and retarget students who signed up but did not buy.` }); }
  if (o.goal && o.dayOfMonth && o.daysInMonth) { const run = ((o.monthNet ?? 0) / o.dayOfMonth) * o.daysInMonth;
    out.push({ tone: run >= o.goal ? "green" : "orange", area: "Goal", title: run >= o.goal ? "On track for this month's goal" : `Projected ${pct(run, o.goal)}% of this month's goal`, impact: Math.abs(o.goal - run),
      detail: `At the current pace you reach ${inr(run)} of ${inr(o.goal)}.${run < o.goal ? ` You need about ${inr((o.goal - (o.monthNet ?? 0)) / Math.max(1, o.daysInMonth - o.dayOfMonth))} a day for the rest of the month.` : ""}` }); }
  const unsold = s.byCategory.filter((r) => r.demos > 0 && r.purchases === 0);
  for (const r of unsold.slice(0, 2)) out.push({ tone: "orange", area: "Category", title: `${r.label}: demos but no sales`, impact: r.demos * aov * 0.1, detail: `${r.demos} demo leads and no purchases in this period. Review price, batch dates and the purchase link for this category.` });
  return out.sort((a, b) => b.impact - a.impact);
}

// ---------------------------------------------------------------- Smart Analytics, Overview and Getting started (pure helpers)

/** Courses where many students opened the demo and few bought: at least `minDemo` demo students, lowest buy rate first (ties: more demo students first). */
export function manyLookFewBuy<T extends { name: string; demo: number; bought: number }>(rows: T[], minDemo: number): (T & { rate: number })[] {
  return rows
    .filter((r) => r.demo >= minDemo)
    .map((r) => ({ ...r, rate: r.demo > 0 ? Math.min(100, Math.round((r.bought / r.demo) * 1000) / 10) : 0 }))
    .sort((a, b) => a.rate - b.rate || b.demo - a.demo || a.name.localeCompare(b.name));
}

/** The top `n` rows by `key` (rows with 0 are left out), ties by name, each with `bar`: its share of the first row's value (0-100). */
export function topCourses<T extends { name: string }, K extends keyof T>(rows: T[], key: K, n: number): (T & { bar: number })[] {
  const v = (r: T) => Number(r[key]) || 0;
  const top = rows.filter((r) => v(r) > 0).sort((a, b) => v(b) - v(a) || a.name.localeCompare(b.name)).slice(0, Math.max(0, n));
  const max = top.length ? v(top[0]) : 0;
  return top.map((r) => ({ ...r, bar: max ? Math.round((v(r) / max) * 100) : 0 }));
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(at: Date, now: Date): string {
  const s = Math.max(0, (+now - +at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** The Appx events a panel needs to work; the others (tests, refunds, course and test publishing, videos, contact) are optional. */
export const CORE_APPX_EVENTS = ["signup", "purchase", "payment-cancelled", "demo-lead"];

export type SetupState = { courses: boolean; appxCore: boolean; appxEvents: number; appxTotal: number; sender: boolean; whatsapp: boolean; team: boolean; page: boolean; automation: boolean };
export type SetupStep = { key: string; title: string; desc: string; href: string; cta: string; perm: Perm; state: "done" | "next" | "todo" };

/** The Getting started checklist in a fixed order. The first step not done is "next"; later open steps are "todo". */
export function setupSteps(s: SetupState): SetupStep[] {
  const steps: (Omit<SetupStep, "state"> & { done: boolean })[] = [
    { key: "courses", done: s.courses, title: "Add your courses", desc: "Courses with their price and purchase link. Appx adds them on its own when a course event arrives.", href: "/courses", cta: "Open courses", perm: "courses.manage" },
    { key: "appx", done: s.appxCore, title: `Connect your Appx events (${Math.min(s.appxEvents, s.appxTotal)} of ${s.appxTotal} received)`, desc: "Signup, purchase, cancelled payment and demo leads are needed; the other events are optional.", href: "/integrations", cta: "Open integrations", perm: "settings.manage" },
    { key: "sender", done: s.sender, title: "Set up your email sender", desc: "Your sending name and address, so emails reach the inbox.", href: "/settings", cta: "Open settings", perm: "settings.manage" },
    { key: "whatsapp", done: s.whatsapp, title: "Connect a WhatsApp provider", desc: "Until a provider is connected, WhatsApp messages are only simulated and recorded.", href: "/settings", cta: "Open settings", perm: "settings.manage" },
    { key: "team", done: s.team, title: "Invite your team", desc: "Give your counsellors their own login and role.", href: "/team", cta: "Open team", perm: "team.manage" },
    { key: "page", done: s.page, title: "Publish a landing page", desc: "A page for an ad or a course, with an enquiry form that adds leads.", href: "/pages", cta: "Open landing pages", perm: "pages.manage" },
    { key: "automation", done: s.automation, title: "Switch on a follow-up automation", desc: "For example, a reminder to students who cancelled a payment.", href: "/automations", cta: "Open automations", perm: "automations.manage" },
  ];
  let next = false;
  return steps.map(({ done, ...st }) => {
    if (done) return { ...st, state: "done" as const };
    if (!next) { next = true; return { ...st, state: "next" as const }; }
    return { ...st, state: "todo" as const };
  });
}
