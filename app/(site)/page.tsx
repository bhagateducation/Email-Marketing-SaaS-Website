import Link from "next/link";
import { ArrowRight, BarChart3, GraduationCap, LayoutTemplate, Mail, Tag, Users, Workflow, Zap } from "lucide-react";
import { Faqs, PlanCards, Section, getPlans, FAQS } from "@/components/site";
import { Badge, PRODUCT } from "@/components/ui";

const FEATURES = [
  [Users, "blue", "Lead management", "Every enquiry in one place with source, course interest, consent and a full activity history."],
  [LayoutTemplate, "purple", "Landing pages", "Publish course, batch, demo, scholarship and offer pages with forms in minutes."],
  [Workflow, "green", "Automations", "Follow up enquiries, remind demo attendees and welcome new students automatically."],
  [Mail, "orange", "Email campaigns", "Send branded broadcasts to saved segments with personalisation and delivery reports."],
  [Tag, "pink", "Offers and scholarships", "Early-bird pricing, coupons and a scholarship review queue with redemption limits."],
  [BarChart3, "teal", "Conversion reports", "See enquiry-to-enrollment conversion by course, source, campaign and offer."],
] as const;
const DOT: Record<string, string> = { blue: "bg-blue-500", purple: "bg-violet-500", green: "bg-emerald-500", orange: "bg-amber-500", pink: "bg-pink-500", teal: "bg-teal-500" };

function Preview() {
  const rows = [["Ananya Reddy", "NDA Foundation", "demo"], ["Kabir Singh", "CDS Crash Course", "qualified"], ["Meera Iyer", "SSB Interview Prep", "new"], ["Dev Patel", "NDA Foundation", "enrolled"]];
  return (
    <div className="card fade-in overflow-hidden" aria-label="Product preview with sample data">
      <div className="flex items-center gap-1.5 border-b border-line bg-gray-50 px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-red-300" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
        <span className="ml-2 truncate text-[11px] text-mute">Brightpath Academy · Dashboard</span>
      </div>
      <div className="grid grid-cols-3 gap-2 p-3">
        {[["New enquiries", "128", "bg-blue-500"], ["Demo bookings", "41", "bg-violet-500"], ["Enrollments", "23", "bg-emerald-500"]].map(([l, v, c]) => (
          <div key={l} className="rounded-xl border border-line p-2.5">
            <span className={`mb-1.5 block h-5 w-5 rounded-full ${c}`} />
            <div className="text-[10.5px] text-mute">{l}</div>
            <div className="text-[17px] font-bold text-ink">{v}</div>
          </div>
        ))}
      </div>
      <div className="px-3 pb-3">
        <div className="rounded-xl border border-line">
          {rows.map(([n, c, s]) => (
            <div key={n} className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-[12px] last:border-0">
              <span className="min-w-0"><span className="block truncate font-semibold text-ink">{n}</span><span className="block truncate text-[11px] text-mute">{c}</span></span>
              <Badge>{s}</Badge>
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-[11.5px] text-indigo-900"><Zap className="h-3.5 w-3.5 shrink-0" />Enquiry follow-up sent to 12 new leads today</div>
      </div>
    </div>
  );
}

export default async function Home() {
  const plans = await getPlans();
  return (
    <>
      <section className="relative overflow-hidden border-b border-line bg-white">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-blue-200/50 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -right-20 -top-16 h-80 w-80 rounded-full bg-violet-200/50 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 right-1/4 h-72 w-72 rounded-full bg-pink-200/40 blur-3xl" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div className="fade-in">
            <span className="chip border border-line bg-white py-1 text-[12px] text-copy"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Built for online coaching institutes</span>
            <h1 className="mt-4 text-[34px] font-extrabold leading-[1.1] tracking-tight sm:text-[46px]">
              Turn every enquiry into an{" "}
              <span className="relative inline-block whitespace-nowrap">
                <span className="grad-text">enrolled student</span>
                <svg className="absolute -bottom-2 left-0 w-full" viewBox="0 0 300 12" fill="none" aria-hidden><path d="M3 9C70 2 190 1 297 7" stroke="url(#u)" strokeWidth="4" strokeLinecap="round" /><defs><linearGradient id="u" x1="0" x2="300"><stop stopColor="#2563eb" /><stop offset="1" stopColor="#7c3aed" /></linearGradient></defs></svg>
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed">{PRODUCT} gives your institute landing pages, lead tracking, email campaigns and admission automations in one workspace, so no enquiry is left without a follow-up.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/signup" className="btn-primary btn-lg">Start free trial <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/demo" className="btn btn-lg">Book a demo</Link>
            </div>
            <p className="mt-3 text-[12.5px] text-mute">No card needed for the trial. Cancel any time.</p>
          </div>
          <Preview />
        </div>
      </section>

      <Section eyebrow="Enquiry to enrollment" title="Everything your admissions team needs" desc="One flow from the first form fill to the welcome email.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([Icon, tone, title, desc]) => (
            <div key={title} className="card lift p-4">
              <span className={`mb-3 flex h-9 w-9 items-center justify-center rounded-full text-white ${DOT[tone]}`}><Icon className="h-4 w-4" /></span>
              <h3 className="text-[14.5px]">{title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </Section>

      <section className="border-y border-line bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 md:grid-cols-3">
          {[["1", "Publish a page", "Pick a course or batch, choose a template and share the link."], ["2", "Capture and nurture", "Leads land in your workspace with consent recorded and follow-ups scheduled."], ["3", "Enroll and report", "Record enrollments or take payment, then see what converted."]].map(([n, t, d]) => (
            <div key={n} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-white">{n}</span>
              <div><h3 className="text-[14.5px]">{t}</h3><p className="mt-1 text-[13px]">{d}</p></div>
            </div>
          ))}
        </div>
      </section>

      <Section eyebrow="Pricing" title="Simple plans that grow with your institute" desc="Prices and limits come straight from the live plan catalog.">
        <PlanCards plans={plans} />
        <p className="mt-4 text-center text-[13px]"><Link href="/pricing" className="font-semibold text-brand">Compare all plans</Link></p>
      </Section>

      <Section title="Frequently asked questions" className="pt-0"><Faqs items={FAQS.slice(0, 5)} /></Section>

      <section className="mx-auto max-w-6xl px-4 pb-14">
        <div className="card flex flex-wrap items-center justify-between gap-4 bg-ink p-6 text-white sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><GraduationCap className="h-5 w-5" /></span>
            <div><h2 className="text-[19px] text-white">Ready for your next admission season?</h2><p className="text-[13.5px] text-gray-300">Set up your workspace in under ten minutes.</p></div>
          </div>
          <Link href="/signup" className="btn btn-lg border-transparent">Get started</Link>
        </div>
      </section>
    </>
  );
}
