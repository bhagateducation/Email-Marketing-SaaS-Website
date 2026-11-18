// "All metrics" tab: 60+ measures from webhooks, the database and ad spend, each with its change and what to do about it.
import Link from "next/link";
import { BadgeIndianRupee, Clock, Filter, GraduationCap, Mail, Megaphone, Package, Repeat, UserPlus, Users, XCircle } from "lucide-react";
import { one } from "@/lib/db";
import { money } from "@/lib/billing";
import { SCORE_SQL } from "@/lib/domain";
import type { loadAnalytics } from "@/lib/analytics";
import { Card } from "@/components/ui";

type A = Awaited<ReturnType<typeof loadAnalytics>>;
type M = { label: string; value: string; now?: number; before?: number; invert?: boolean; hint: string; href?: string };
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export async function AllMetrics({ A, wsId, base }: { A: A; wsId: number; base: string }) {
  const { s, p } = A;
  const c = (e: string, x = s) => x.count[e] ?? 0;
  const days = Math.max(1, Math.round((+A.range.to - +A.range.from) / 864e5));
  const aov = (x = s) => (c("purchase", x) ? x.gross / c("purchase", x) : 0);
  const em = (await one(`SELECT COUNT(*) total, SUM(status='sent') sent, SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked, SUM(status IN ('bounced','failed')) bad
    FROM messages WHERE workspace_id=? AND created_at >= ? AND created_at < ?`, [wsId, A.range.from, A.range.to]))!;
  const ld = (await one(`SELECT COUNT(*) total, SUM(consent=1 AND unsubscribed_at IS NULL AND bounced_at IS NULL) mailable, SUM(unsubscribed_at IS NOT NULL) unsub,
      SUM(created_at >= ?) fresh, SUM(${SCORE_SQL} >= 50 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')) hot
    FROM leads l WHERE l.workspace_id=?`, [A.range.from, wsId]))!;
  const N = (k: string, o: Record<string, unknown>) => Number(o[k] ?? 0);
  const heatFlat = s.heat.flatMap((row, d) => row.map((v, h) => ({ v, d, h })));
  const peak = [...heatFlat].sort((a, b) => b.v - a.v)[0];
  const byDay = s.heat.map((row) => row.reduce((a, v) => a + v, 0)), byHour = Array.from({ length: 24 }, (_, h) => s.heat.reduce((a, row) => a + row[h], 0));
  const weekend = byDay[5] + byDay[6];
  const topCourse = s.byCourse.filter((r) => r.revenue)[0], topCat = s.byCategory[0], topMode = s.byMode[0], topCoupon = s.byCoupon[0], topPlace = s.byPlace[0];
  const couponOrders = s.byCoupon.reduce((a, r) => a + r.n, 0);
  const scored = s.scoreBuckets.reduce((a, v) => a + v, 0);
  const avgScore = scored ? Math.round((s.scoreBuckets[0] * 10 + s.scoreBuckets[1] * 30 + s.scoreBuckets[2] * 50 + s.scoreBuckets[3] * 70 + s.scoreBuckets[4] * 90) / scored) : 0;
  const disc = s.published.filter((x) => x.mrp > x.price && x.price > 0);
  const unrecovered = s.recovery.cancelled - s.recovery.recovered;
  const leadsFromSpend = A.spend.reduce((a, r) => a + Number(r.leads ?? 0), 0) || c("signup") + c("demo-lead") + c("contact");
  const renewVal = A.renewals.reduce((a, r) => a + r.amount, 0);
  const projected = A.month.dayOfMonth ? (A.month.net / A.month.dayOfMonth) * A.month.daysInMonth : 0;

  const groups: [string, typeof Users, M[]][] = [
    ["Acquisition", UserPlus, [
      { label: "App signups", value: n(c("signup")), now: c("signup"), before: c("signup", p), hint: "New installs that signed up.", href: `${base}/customers` },
      { label: "Signups per day", value: (c("signup") / days).toFixed(1), now: c("signup"), before: c("signup", p), hint: "Average across the period." },
      { label: "Demo leads", value: n(c("demo-lead")), now: c("demo-lead"), before: c("demo-lead", p), hint: "Asked for a demo class." },
      { label: "Website contact forms", value: n(c("contact")), now: c("contact"), before: c("contact", p), hint: "Enquiries from your site." },
      { label: "Students reached", value: n(s.funnel.reached), now: s.funnel.reached, before: p.funnel.reached, hint: "Unique students who signed up, took a demo or contacted you." },
      { label: "New leads in panel", value: n(N("fresh", ld)), hint: "Added to the panel in this period, from any source." },
      { label: "Demo share of reach", value: `${pct(s.funnel.demo, s.funnel.reached)}%`, now: pct(s.funnel.demo, s.funnel.reached), before: pct(p.funnel.demo, p.funnel.reached), hint: "Higher means more serious enquiries." },
      { label: "Top place", value: topPlace ? `${topPlace.label} (${n(topPlace.signups + topPlace.purchases)})` : "—", hint: "Where most students come from: target ads there." },
    ]],
    ["Funnel and conversion", Filter, [
      { label: "Reach → purchase", value: `${pct(s.funnel.bought, s.funnel.reached)}%`, now: pct(s.funnel.bought, s.funnel.reached), before: pct(p.funnel.bought, p.funnel.reached), hint: "Share of reached students who bought." },
      { label: "Reach → demo", value: `${pct(s.funnel.demo, s.funnel.reached)}%`, hint: "Share who took a demo." },
      { label: "Demo → purchase", value: `${pct(s.byCourse.reduce((a, r) => a + (r.demos ? r.purchases : 0), 0), s.byCourse.reduce((a, r) => a + r.demos, 0))}%`, hint: "Across courses with demos. Follow up demos within 24 hours." },
      { label: "Test takers who bought", value: `${pct(s.buyers.testTakersBought, s.buyers.testTakers)}%`, hint: "Tests are a strong buying signal." },
      { label: "Students reached per buyer", value: s.buyers.count ? (s.funnel.reached / s.buyers.count).toFixed(1) : "—", invert: true, hint: "Lower is better." },
      { label: "Median days to first purchase", value: s.buyers.daysToBuy == null ? "—" : s.buyers.daysToBuy.toFixed(1), hint: "Time your follow-up emails inside this window." },
      { label: "Hot leads not paid", value: n(N("hot", ld)), hint: "Score 50+ and no purchase: call them first.", href: `${base}/customers?bought=hot` },
    ]],
    ["Revenue", BadgeIndianRupee, [
      { label: "Gross sales", value: money(s.gross), now: s.gross, before: p.gross, hint: "Before refunds." },
      { label: "Net sales", value: money(s.net), now: s.net, before: p.net, hint: "After refunds." },
      { label: "Refunded", value: money(s.refundAmt), now: s.refundAmt, before: p.refundAmt, invert: true, hint: "Money returned." },
      { label: "Refund rate", value: `${pct(c("refund"), c("purchase"))}%`, now: pct(c("refund"), c("purchase")), before: pct(c("refund", p), c("purchase", p)), invert: true, hint: "Above 5% needs attention." },
      { label: "Average order", value: money(Math.round(aov())), now: aov(), before: aov(p), hint: "Bundles and upsells raise it." },
      { label: "Net per buyer", value: money(s.buyers.perBuyer), now: s.buyers.perBuyer, before: p.buyers.perBuyer, hint: "Lifetime value in this period." },
      { label: "Net sales per day", value: money(Math.round(s.net / days)), now: s.net, before: p.net, hint: "Daily run rate." },
      { label: "Net per student reached", value: money(s.funnel.reached ? Math.round(s.net / s.funnel.reached) : 0), hint: "What each new student is worth: the most you should pay for one." },
      { label: "Projected this month", value: money(Math.round(projected)), hint: A.goals.monthly ? `Goal ${money(A.goals.monthly)}` : "Set a goal on the Revenue tab." },
    ]],
    ["Products and categories", Package, [
      { label: "Courses sold", value: n(s.byCourse.filter((r) => r.purchases).length), hint: "Courses with at least one sale." },
      { label: "Top course", value: topCourse ? `${topCourse.label.slice(0, 28)} · ${pct(topCourse.revenue, s.gross)}%` : "—", hint: "Share of gross sales. Above 60% means you depend on one course." },
      { label: "Top category", value: topCat ? `${topCat.label} · ${pct(topCat.revenue, s.gross)}%` : "—", hint: "Your strongest exam group." },
      { label: "Categories with sales", value: n(s.byCategory.filter((r) => r.purchases).length), hint: "How broad your sales are." },
      { label: "Courses with demos, no sales", value: n(s.byCourse.filter((r) => r.demos && !r.purchases).length), invert: true, hint: "Fix price, dates or the purchase link." },
      { label: "Courses published", value: n(c("course-published")), hint: "New courses this period." },
      { label: "Average discount on new courses", value: disc.length ? `${Math.round(disc.reduce((a, x) => a + (x.mrp - x.price) / x.mrp, 0) / disc.length * 100)}%` : "—", hint: "Price versus MRP." },
    ]],
    ["Retention and renewals", Repeat, [
      { label: "Buyers", value: n(s.buyers.count), now: s.buyers.count, before: p.buyers.count, hint: "Unique students who bought." },
      { label: "Repeat buyers", value: n(s.buyers.repeat), now: s.buyers.repeat, before: p.buyers.repeat, hint: "Bought two or more times." },
      { label: "Repeat rate", value: `${pct(s.buyers.repeat, s.buyers.count)}%`, hint: "Cross-sell the next course to grow it." },
      { label: "Orders per buyer", value: s.buyers.count ? (c("purchase") / s.buyers.count).toFixed(2) : "—", hint: "Above 1.2 is healthy." },
      { label: "Renewals due in 30 days", value: n(A.renewals.length), hint: "Access ending soon.", href: `${base}/appx-analytics?tab=revenue` },
      { label: "Renewal value at stake", value: money(renewVal), hint: "At their last price." },
    ]],
    ["Payments and recovery", XCircle, [
      { label: "Cancelled payments", value: n(s.recovery.cancelled), now: s.recovery.cancelled, before: p.recovery.cancelled, invert: true, hint: "Started paying and stopped." },
      { label: "Recovered", value: n(s.recovery.recovered), now: s.recovery.recovered, before: p.recovery.recovered, hint: "Bought the same course later." },
      { label: "Recovery rate", value: `${pct(s.recovery.recovered, s.recovery.cancelled)}%`, hint: "Payment recovery emails and calls lift it." },
      { label: "Revenue waiting to recover", value: money(Math.round(unrecovered * aov())), hint: "Unrecovered payments × average order.", href: `${base}/appx-analytics?tab=students` },
      { label: "Top payment mode", value: topMode ? `${topMode.label} · ${pct(topMode.n, c("purchase"))}%` : "—", hint: "Make sure it always works in the app." },
      { label: "Orders using a coupon", value: `${pct(couponOrders, c("purchase"))}%`, hint: "High means students wait for discounts." },
      { label: "Top coupon", value: topCoupon ? `${topCoupon.label} (${n(topCoupon.n)})` : "—", hint: "Your most effective offer code." },
    ]],
    ["Tests", GraduationCap, [
      { label: "Tests submitted", value: n(c("test-submitted")), now: c("test-submitted"), before: c("test-submitted", p), hint: "Attempts in the app." },
      { label: "Test takers", value: n(s.buyers.testTakers), hint: "Unique students." },
      { label: "Attempts per taker", value: s.buyers.testTakers ? (c("test-submitted") / s.buyers.testTakers).toFixed(1) : "—", hint: "Engagement depth." },
      { label: "Average score", value: scored ? `${avgScore}%` : "—", hint: "Across all attempts." },
      { label: "Low scorers (under 40%)", value: n(s.scoreBuckets[0] + s.scoreBuckets[1]), hint: "Send a study plan.", href: `${base}/leads?smart=low_score` },
      { label: "High scorers (60%+)", value: n(s.scoreBuckets[3] + s.scoreBuckets[4]), hint: "Best upsell audience.", href: `${base}/leads?smart=high_score_not_bought` },
    ]],
    ["Timing", Clock, [
      { label: "Best buying slot", value: peak?.v ? `${WD[peak.d]} ${peak.h}:00` : "—", hint: "Send campaigns an hour before." },
      { label: "Best weekday", value: c("purchase") ? WD[byDay.indexOf(Math.max(...byDay))] : "—", hint: "Most purchases." },
      { label: "Best hour", value: c("purchase") ? `${byHour.indexOf(Math.max(...byHour))}:00` : "—", hint: "Most purchases." },
      { label: "Weekend share of sales", value: `${pct(weekend, c("purchase"))}%`, hint: "Above 35% means weekend campaigns pay off." },
    ]],
    ["Email", Mail, [
      { label: "Emails delivered", value: n(N("sent", em)), hint: "In this period." },
      { label: "Open rate", value: `${pct(N("opened", em), N("sent", em))}%`, hint: "20–35% is typical; low means subject lines or spam folder." },
      { label: "Click rate", value: `${pct(N("clicked", em), N("sent", em))}%`, hint: "2–5% is typical; add one clear button." },
      { label: "Failed or bounced", value: `${pct(N("bad", em), N("total", em))}%`, invert: true, hint: "Keep under 2%." },
      { label: "Can be emailed", value: `${pct(N("mailable", ld), N("total", ld))}%`, hint: `${n(N("mailable", ld))} of ${n(N("total", ld))} students.` },
      { label: "Unsubscribed", value: n(N("unsub", ld)), invert: true, hint: "All time." },
    ]],
    ["Ads", Megaphone, [
      { label: "Ad spend", value: money(A.spendTotal), now: A.spendTotal, before: A.prevSpend, hint: "From Meta, Google and entries." },
      { label: "Return on ad spend", value: A.spendTotal ? `${(s.net / A.spendTotal).toFixed(2)}×` : "—", hint: "Above 3× is healthy." },
      { label: "Cost per lead", value: A.spendTotal && leadsFromSpend ? money(Math.round(A.spendTotal / leadsFromSpend)) : "—", invert: true, hint: "Spend ÷ leads." },
      { label: "Cost per buyer", value: A.spendTotal && s.buyers.count ? money(Math.round(A.spendTotal / s.buyers.count)) : "—", invert: true, hint: "Keep below net per buyer." },
    ]],
    ["Students", Users, [
      { label: "Students in panel", value: n(N("total", ld)), hint: "All time." },
      { label: "Paying students", value: n(s.buyers.count), hint: "In this period." },
      { label: "Orders", value: n(c("purchase")), now: c("purchase"), before: c("purchase", p), hint: "Purchases reported by the app." },
    ]],
  ];
  const total = groups.reduce((a, [, , m]) => a + m.length, 0);

  return (
    <>
      <p className="mb-3 text-[12.5px] text-mute">{total} measures for the selected period. Arrows compare with the same length of time just before. Click a measure with a link to act on it.</p>
      <div className="space-y-3">
        {groups.map(([title, Icon, list]) => (
          <Card key={title} title={title} icon={<Icon />} sub={`${list.length} measures`}>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {list.map((m) => {
                const d = m.before ? Math.round(((Number(m.now) - m.before) / Math.abs(m.before)) * 100) : null;
                const good = d == null ? null : m.invert ? d < 0 : d > 0;
                const body = (
                  <>
                    <div className="flex items-start justify-between gap-2"><span className="text-[11.5px] font-medium text-mute">{m.label}</span>{d != null && d !== 0 && <span className={`chip ${good ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}%</span>}</div>
                    <div className="mt-0.5 truncate text-[16px] font-bold tabular-nums text-ink" title={m.value}>{m.value}</div>
                    <div className="mt-0.5 text-[11.5px] leading-snug text-mute">{m.hint}</div>
                  </>
                );
                return m.href ? <Link key={m.label} href={m.href} className="lift rounded-xl border border-line/80 bg-gray-50/50 p-3 hover:border-brand">{body}</Link> : <div key={m.label} className="rounded-xl border border-line/80 bg-gray-50/50 p-3">{body}</div>;
              })}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
