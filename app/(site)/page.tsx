import Link from "next/link";
import {
  ArrowRight, BadgeIndianRupee, BarChart3, Bell, Bot, CalendarClock, ChartPie, Contact, CreditCard, Crosshair, Flame, Gauge, GraduationCap, Mail, Megaphone,
  MousePointerClick, Palette, Phone, PlugZap, Rocket, ShoppingCart, Smartphone, Sparkles, Target, UserPlus, Users, Workflow, XCircle, Zap,
} from "lucide-react";
import { Faqs, PlanCards, Section, getPlans, FAQS } from "@/components/site";
import { PRODUCT } from "@/components/ui";
import { platformBrand } from "@/lib/db";
import { hostWorkspace } from "@/lib/host";
import { redirect } from "next/navigation";
import { APP_URL } from "@/lib/billing";
import { CountIn, Float, GrowBars, Item, Marquee, Reveal, ScrollProgress, Stagger, Tilt } from "@/components/motion";
import { Tick, TickIcon } from "@/components/tick";

const FEATURES: [typeof Users, string, string, string][] = [
  [PlugZap, "bg-indigo-500", "Connects to your Appx app", "Signups, demos, purchases, cancelled payments, refunds and test results arrive live through webhooks. No CSV uploads."],
  [ChartPie, "bg-emerald-500", "60+ analytics measures", "Sales by exam category and course, funnel, refunds, renewals, test scores, best buying hours and ad returns."],
  [Flame, "bg-rose-500", "Lead score and call list", "Every student scored Hot, Warm or Cold. Your team calls the hottest unpaid students first, from one list."],
  [XCircle, "bg-amber-500", "Payment recovery", "Students who started paying and stopped get a reminder within the hour and appear on a call list with WhatsApp."],
  [Workflow, "bg-sky-500", "Automatic follow-ups", "Welcome, demo, low score, top scorer, renewal and win-back emails. Each type switches on or off on its own."],
  [Crosshair, "bg-teal-500", "Who to email next", "Every audience ranked by the sales one email is likely to bring, with the best time to send it."],
  [Palette, "bg-pink-500", "Beautiful branded emails", "Your logo, colours, images, buttons, coupons, signature and footer in every email, without code."],
  [Megaphone, "bg-orange-500", "Meta and Google Ads", "Ad spend syncs automatically. Purchases go back to Meta so it finds more students who actually buy."],
  [Contact, "bg-violet-500", "Student database", "Every student with courses bought, total paid, mail status, opens and clicks. Bulk tag, status and delete."],
  [Rocket, "bg-lime-600", "Growth plan", "A ranked to-do list from your own numbers: what to fix first and how much it is worth."],
  [CalendarClock, "bg-cyan-600", "Renewals and cross-sell", "See whose access ends this month and which course buyers take next, then email exactly them."],
  [Bell, "bg-slate-600", "Daily report", "Today's sales, signups and email results in your inbox at the time you choose."],
];

const LEAKS: [typeof Users, string, string, string][] = [
  [UserPlus, "Signed up, never bought", "Most app signups never pay.", "A 3-step welcome series with a dated offer, plus the hot-lead call list."],
  [MousePointerClick, "Took a demo, went quiet", "Demo interest fades in a day.", "Follow-up within 24 hours with batch dates and seats left."],
  [CreditCard, "Started paying, stopped", "The warmest lead you have.", "Recovery email within the hour and a WhatsApp call list."],
  [GraduationCap, "Course ends, no renewal", "Renewals are the cheapest sale.", "Reminders before access ends and the next-course cross-sell."],
];

function Hero() {
  // The floating cards sit in the padding around the preview (top-left, bottom-left, bottom-right), never on top of its numbers.
  return (
    <div className="relative mx-auto w-full max-w-[560px] sm:px-4 sm:pb-16 sm:pt-14">
      <Tilt>
        <div className="card overflow-hidden shadow-2xl ring-1 ring-black/5" aria-label="Product preview with sample data">
          <div className="flex items-center gap-1.5 border-b border-line bg-gray-50 px-3 py-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-300" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
            <span className="ml-2 truncate text-[11px] text-mute">Analytics · last 30 days</span>
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />Live</span>
          </div>
          <div className="grid grid-cols-3 gap-2 p-3">
            {([["Net sales", "₹4,52,300", "bg-emerald-500", BadgeIndianRupee, "+18%"], ["Signups", "1,920", "bg-indigo-500", UserPlus, "+22%"], ["Recovered", "61", "bg-amber-500", TickIcon, "+9%"]] as const).map(([l, v, c, I, d]) => (
              <div key={l} className="rounded-xl border border-line p-2.5 transition hover:-translate-y-0.5 hover:shadow-md">
                <span className={`mb-1.5 flex h-6 w-6 items-center justify-center rounded-lg text-white ${c}`}><I className="h-3.5 w-3.5" /></span>
                <div className="text-[10.5px] text-mute">{l}</div>
                <CountIn value={v} className="block text-[16px] font-bold tabular-nums text-ink" />
                <div className="text-[10px] font-semibold text-emerald-600">{d}</div>
              </div>
            ))}
          </div>
          <div className="px-3 pb-3">
            <GrowBars values={[30, 42, 38, 55, 48, 62, 58, 70, 66, 82, 76, 92]} className="flex h-28 items-end gap-1.5 rounded-xl border border-line p-3" />
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11.5px]">
              {[["Foundation", "48%"], ["Crash course", "21%"], ["Test series", "17%"], ["Revision", "14%"]].map(([c, v]) => <div key={c} className="flex items-center justify-between rounded-lg bg-gray-50 px-2.5 py-1.5"><span className="text-ink">{c}</span><b className="text-ink">{v}</b></div>)}
            </div>
          </div>
        </div>
      </Tilt>
      <Float className="absolute left-0 top-0 hidden sm:block" delay={0.5}>
        <div className="card flex items-center gap-2 px-3 py-2 text-[12px] shadow-xl transition hover:scale-[1.03]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white"><ShoppingCart className="h-3.5 w-3.5" /></span><div><b className="block text-ink">₹4,999 purchase</b><span className="text-mute">NDA Foundation · just now</span></div></div>
      </Float>
      <Float className="absolute bottom-0 right-0 hidden sm:block" delay={1.1} distance={7}>
        <div className="card flex items-center gap-2 px-3 py-2 text-[12px] shadow-xl transition hover:scale-[1.03]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-white"><Zap className="h-3.5 w-3.5" /></span><div><b className="block text-ink">Payment recovered</b><span className="text-mute">after 1 reminder</span></div></div>
      </Float>
      <Float className="absolute bottom-0 left-0 hidden sm:block" delay={1.8} distance={6}>
        <div className="card flex items-center gap-2 px-3 py-2 text-[12px] shadow-xl transition hover:scale-[1.03]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white"><Flame className="h-3.5 w-3.5" /></span><div><b className="block text-ink">12 hot leads to call</b><span className="text-mute">Call list ready</span></div></div>
      </Float>
      {/* Phones: the same live notes as a row under the preview instead of floating over it */}
      <div tabIndex={0} role="region" aria-label="Recent activity examples" className="mt-3 flex gap-2 overflow-x-auto pb-1 sm:hidden">
        {([["₹4,999 purchase", "bg-emerald-500", ShoppingCart], ["Payment recovered", "bg-amber-500", Zap], ["12 hot leads", "bg-rose-500", Flame]] as const).map(([t, c, I]) => (
          <span key={t} className="card flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-semibold text-ink"><span className={`flex h-5 w-5 items-center justify-center rounded-full text-white ${c}`}><I className="h-3 w-3" /></span>{t}</span>
        ))}
      </div>
    </div>
  );
}

export default async function Home() {
  const own = await hostWorkspace();
  if (own) redirect(`/${own.slug}`);
  const [plans, b] = [await getPlans(), await platformBrand()];
  const name = b.name || PRODUCT;
  // Structured data so search engines and AI assistants can describe the product and answer its FAQs.
  const sameAs = (b.profiles || "").split(/\s+/).filter(Boolean); // profile links from Super Admin > Site settings
  const ld = [
    { "@context": "https://schema.org", "@type": "SoftwareApplication", name, applicationCategory: "BusinessApplication", operatingSystem: "Web",
      description: "Admissions and email marketing software for coaching institutes: captures app signups and enquiries, sends automated emails and reminders, and shows which ads bring paid students.",
      offers: plans.filter((p) => p.price_monthly > 0 || p.price_lifetime > 0).map((p) => ({ "@type": "Offer", name: p.name, price: p.price_lifetime || p.price_monthly, priceCurrency: p.currency })) },
    { "@context": "https://schema.org", "@type": "Organization", name: b.company || name, url: APP_URL(),
      ...(b.email ? { email: b.email } : {}), ...(b.phone ? { telephone: b.phone } : {}),
      ...(b.address ? { address: { "@type": "PostalAddress", streetAddress: b.address, addressCountry: "IN" } } : {}),
      ...(b.email || b.phone ? { contactPoint: { "@type": "ContactPoint", contactType: "sales", ...(b.email ? { email: b.email } : {}), ...(b.phone ? { telephone: b.phone } : {}), areaServed: "IN", availableLanguage: ["en", "hi"] } } : {}),
      ...(sameAs.length ? { sameAs } : {}) },
    { "@context": "https://schema.org", "@type": "WebSite", name, url: APP_URL() },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <ScrollProgress />
      <section className="relative overflow-hidden border-b border-line bg-white">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <Reveal><span className="chip border border-line bg-white py-1 text-[12px] text-copy"><Sparkles className="h-3.5 w-3.5 text-amber-500" />For coaching institutes that sell through an app</span></Reveal>
            <Reveal delay={0.08}>
              <h1 className="mt-4 text-[34px] font-extrabold leading-[1.08] tracking-tight sm:text-[50px]">
                Turn app signups into <span className="text-brand">paid students</span>, automatically
              </h1>
            </Reveal>
            <Reveal delay={0.16}>
              <p className="mx-auto mt-5 max-w-2xl text-[16px] leading-relaxed">{name} connects to your Appx app and shows exactly who is about to buy, who stopped at payment and whose course is ending. Then it follows up for you with branded emails, call lists and ad audiences.</p>
            </Reveal>
            <Reveal delay={0.24}>
              <div className="mt-7 flex flex-wrap justify-center gap-2">
                <Link href="/signup" className="btn-primary btn-lg group transition hover:-translate-y-0.5">Start free trial <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
                <Link href="/demo" className="btn btn-lg transition hover:-translate-y-0.5 hover:shadow-md"><Phone className="h-4 w-4" />Book a demo</Link>
              </div>
              <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
                {([["10 min", "to connect Appx", Zap], ["60+", "sales measures", BarChart3], ["24×7", "automatic follow-up", Bot]] as const).map(([v, l, I]) => (
                  <div key={l} className="glow-card rounded-xl border border-line bg-white/80 p-2.5 hover:-translate-y-1"><I className="glow-icon mx-auto mb-1 h-4 w-4 text-brand" /><CountIn value={v} className="block text-[17px] font-bold text-ink" /><div className="text-[11.5px] leading-tight text-mute">{l}</div></div>
                ))}
              </div>
            </Reveal>
          </div>
          <Reveal delay={0.2} y={30}><Hero /></Reveal>
        </div>
      </section>

      <section className="border-b border-line bg-white/70">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-6">
          <span className="shrink-0 text-[12px] text-mute">Works with</span>
          <Marquee className="min-w-0 flex-1">
            {([["Appx app", Smartphone], ["Meta Ads", Megaphone], ["Google Ads", Target], ["Razorpay", CreditCard], ["Your email", Mail], ["WhatsApp calls", Phone], ["Daily reports", Bell]] as const).map(([l, I]) => <span key={l} className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3.5 py-1.5 text-[13px] font-semibold text-copy transition hover:border-brand hover:text-ink"><I className="h-4 w-4 text-brand" />{l}</span>)}
          </Marquee>
        </div>
      </section>

      <Section eyebrow="Where admissions leak" title="Students drop off at four points. We close all four." desc="Each leak has its own audience, automatic email and call list, so nobody is forgotten.">
        <Stagger className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LEAKS.map(([Icon, t, why, fix], i) => (
            <Item key={t} className="card glow-card h-full p-4">
              <div className="flex items-center justify-between"><span className="glow-icon flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm"><Icon className="h-[18px] w-[18px]" /></span><span className="text-[11px] font-bold text-mute">0{i + 1}</span></div>
              <h3 className="mt-3 text-[14.5px]">{t}</h3>
              <p className="mt-1 text-[12.5px] text-mute">{why}</p>
              <p className="mt-3 flex gap-1.5 border-t border-line pt-3 text-[12.5px] text-ink"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />{fix}</p>
            </Item>
          ))}
        </Stagger>
      </Section>

      <section className="border-y border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <Reveal className="mx-auto mb-8 max-w-2xl text-center">
            <span className="chip bg-indigo-50 text-brand"><Gauge className="h-3.5 w-3.5" />Everything in one panel</span>
            <h2 className="mt-3 text-[26px] font-extrabold tracking-tight sm:text-[32px]">Built for how coaching institutes really sell</h2>
            <p className="mt-2 text-[14.5px]">From the first app signup to the renewal two years later.</p>
          </Reveal>
          <Stagger className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" gap={0.05}>
            {FEATURES.map(([Icon, bg, title, desc]) => (
              <Item key={title} className="card glow-card h-full p-5">
                <span className={`glow-icon mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm ${bg}`}><Icon className="h-5 w-5" /></span>
                <h3 className="text-[15px]">{title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed">{desc}</p>
              </Item>
            ))}
          </Stagger>
        </div>
      </section>

      <Section eyebrow="Set up in minutes" title="Three steps to your first recovered sale">
        <Stagger className="grid gap-4 md:grid-cols-3">
          {([[PlugZap, "Connect Appx", "Copy each webhook link into your Appx dashboard. Students and sales start flowing in straight away."], [Mail, "Switch on follow-ups", "Pick which automatic emails go out, set your logo and colours, and choose your daily report time."], [BadgeIndianRupee, "Watch sales grow", "Call the hot list, email the audiences ranked first, and follow your growth plan every week."]] as const).map(([I, t, d], i) => (
            <Item key={t} className="glow-card relative rounded-2xl border border-line bg-white p-5">
              <span className="absolute -top-3 left-5 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-md">Step {i + 1}</span>
              <span className="glow-icon mb-2 mt-1 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-sm"><I className="h-5 w-5" /></span>
              <h3 className="text-[15px]">{t}</h3>
              <p className="mt-1 text-[13px] leading-relaxed">{d}</p>
            </Item>
          ))}
        </Stagger>
      </Section>

      <section className="bg-ink text-white">
        <Stagger className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
          {([[Users, "Every student", "Signups, demos, buyers and test takers in one database"], [Target, "Every audience", "14 ready audiences built from app behaviour"], [Mail, "Every email", "Delivery, opens, clicks and sales after each email"], [Megaphone, "Every rupee of ads", "Return on ad spend per channel and course"]] as const).map(([I, t, d]) => (
            <Item key={t} className="rounded-2xl border border-white/10 bg-white/5 p-4 transition-colors hover:border-emerald-300/40 hover:bg-white/10"><I className="mb-2 h-5 w-5 text-emerald-300" /><div className="text-[15px] font-bold">{t}</div><p className="mt-1 text-[12.5px] text-gray-300">{d}</p></Item>
          ))}
        </Stagger>
      </section>

      <Section eyebrow="Pricing" title="Simple plans that grow with your business" desc="Start with a free trial. Upgrade when your student list grows.">
        <Reveal><PlanCards plans={plans} /></Reveal>
        <p className="mt-4 text-center text-[13px]"><Link href="/pricing" className="font-semibold text-brand">Compare all plans</Link></p>
      </Section>

      <Section title="Frequently asked questions" className="pt-0"><Reveal><Faqs items={FAQS.slice(0, 6)} /></Reveal></Section>

      <section className="mx-auto max-w-6xl px-4 pb-16">
        <Reveal>
          <div className="relative overflow-hidden rounded-[24px] bg-indigo-700 p-7 text-white shadow-2xl sm:p-10">
            <div className="relative flex flex-col items-center gap-5 text-center">
              <div className="max-w-xl">
                <h2 className="text-[24px] font-extrabold text-white sm:text-[28px]">Your next admission season, without missed follow-ups</h2>
                <p className="mt-2 text-[14px] text-indigo-100">Connect your app today. Most institutes see their first recovered payment within a week.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/signup" className="btn btn-lg group border-transparent transition hover:-translate-y-0.5">Start free trial <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
                <Link href="/demo" className="btn btn-lg border-white/30 bg-white/10 text-white hover:bg-white/20">Talk to us</Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
