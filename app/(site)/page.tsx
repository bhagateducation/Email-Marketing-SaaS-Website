import Link from "next/link";
import {
  ArrowRight, BadgeIndianRupee, CreditCard, Clock, Filter, Mail, Phone, ShoppingCart, Smartphone, UserPlus,
} from "@/components/ico";
import { Faqs, PlanCards, getPlans, FAQS } from "@/components/site";
import { PRODUCT } from "@/components/ui";
import { platformBrand } from "@/lib/db";
import { hostWorkspace } from "@/lib/host";
import { redirect } from "next/navigation";
import { APP_URL } from "@/lib/billing";
import { Tick } from "@/components/tick";

// The three events the opening picture plays, in order, on one loop (see .lp-ping in site.css). Positions are % of the map picture.
const PINGS = [["42.3%", "36%", "#48b77f", "₹4,999 sale", "Uttar Pradesh"], ["61.6%", "40.4%", "#f0a24a", "New student", "Bihar"], ["19.4%", "36%", "#48b77f", "₹1,499 recovered", "Rajasthan"]] as const;
const FEED: [typeof Mail, string, string, string, string][] = [
  [CreditCard, "#0f8a4b", "₹1,499 payment recovered", "Clicked the reminder, then paid", "now"],
  [UserPlus, "#db6c05", "New student signed up", "Welcome email is on its way", "1 min"],
  [ShoppingCart, "#0f8a4b", "₹4,999 course bought", "NDA Foundation Batch", "2 min"],
];
const STORY: [typeof Mail, string, string, string, string][] = [
  [CreditCard, "#dc2f45", "6:10 PM", "Aman reaches the payment page and stops", "Your app reports the cancelled payment. The panel has it within seconds."],
  [Clock, "#db6c05", "One hour later", "It waits, then checks he has not bought", "If he paid in the meantime, nothing is sent. No one gets a pointless reminder."],
  [Mail, "#0d5bf0", "7:10 PM", "He gets an email with his own payment link", "Your logo, your colours, the exact batch he was buying, one button."],
  [Phone, "#0b7f93", "Next morning", "He is on your team’s call list", "Hottest students first, with phone and WhatsApp one tap away."],
  [BadgeIndianRupee, "#0f8a4b", "10:42 AM", "Aman joins, and the email gets the credit", "Every sale shows which email came before it, so you know what works."],
];
const LEAKS: [string, string, string][] = [
  ["Signed up, never bought", "Most app signups never pay.", "A welcome series with a dated offer, and a place on the hot-lead list."],
  ["Took a demo, went quiet", "Interest fades within a day.", "A follow-up within 24 hours with batch dates and the fee."],
  ["Started paying, stopped", "The warmest student you have.", "A reminder with their own payment link within the hour, then a call."],
  ["Course ends, no renewal", "The easiest sale to forget.", "Reminders before access ends, and the course they usually take next."],
];
const MORE: [string, string][] = [
  ["Who to email next.", "Every audience ranked by the sales one email is likely to bring."], ["Student database.", "Courses bought, total paid, opens and clicks for each student."],
  ["Renewals.", "See whose access ends this month and email exactly them."], ["Branded emails.", "Logo, colours, coupons, signature and footer, without code."],
  ["Growth plan.", "A ranked to-do list from your own numbers."], ["Daily report.", "Sales, signups and email results in your inbox."],
];

export default async function Home() {
  const own = await hostWorkspace();
  if (own) redirect(`/${own.slug}`);
  const [plans, b] = [await getPlans(), await platformBrand()];
  const name = b.name || PRODUCT;
  // Structured data so search engines and AI assistants can describe the product and answer its FAQs.
  const sameAs = (b.profiles || "").split(/\s+/).filter(Boolean); // profile links from Super Admin > Site settings
  const ld = [
    { "@context": "https://schema.org", "@type": "SoftwareApplication", name, applicationCategory: "BusinessApplication", operatingSystem: "Web",
      description: "Admissions and email marketing software for coaching institutes: captures app signups and enquiries, sends automated emails and reminders, and shows which courses students buy.",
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
      <div className="lp">
        <section className="lp-hero">
          <div className="lp-wrap">
            <h1>Turn app signups into <em>paid students</em></h1>
            <p className="lp-lead">{name} connects to your Appx app, sees who is about to buy and who stopped at payment, and follows up for you by email and call list.</p>
            <div className="lp-cta">
              <Link href="/signup" className="lp-btn lp-btn--sun">Start free trial<ArrowRight aria-hidden /></Link>
              <Link href="/demo" className="lp-btn lp-btn--line">Book a demo</Link>
            </div>
            <div className="lp-stage" role="img" aria-label="Product preview with sample data: a map of India showing sales and signups as they happen, and today’s sales going up">
              <div className="lp-map"><div className="lp-map__in">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/india.svg" alt="" width={612} height={696} decoding="async" />
                {PINGS.map(([x, y, c, t, st]) => <span key={st} className="lp-ping" style={{ left: x, top: y, "--c": c } as React.CSSProperties}><b>{t}<span>{st}</span></b></span>)}
              </div></div>
              <div className="lp-side">
                <small>Sales today</small>
                <div className="lp-odo"><span>{["₹78,946", "₹83,945", "₹83,945", "₹85,444", "₹78,946"].map((v, i) => <i key={i}>{v}</i>)}</span></div>
                <div className="lp-feed">{FEED.map(([I, c, t, d, at]) => <div key={t} className="lp-row"><span style={{ "--c": c } as React.CSSProperties}><I /></span><span className="min-w-0"><b>{t}</b>{d}</span><time>{at}</time></div>)}</div>
                <p className="lp-note">The live map from the product, shown with sample data.</p>
              </div>
            </div>
          </div>
        </section>

        <div className="lp-with"><div className="lp-wrap"><small>Works with</small>{([["Appx app", Smartphone], ["Razorpay", CreditCard], ["Your own mailbox", Mail], ["Phone and WhatsApp", Phone]] as const).map(([l, I]) => <span key={l}><I aria-hidden />{l}</span>)}</div></div>

        <section className="lp-sec lp-sec--story"><div className="lp-wrap lp-story">
          <header><h2>What happens when a student <em>stops at payment</em></h2><p>Without a follow-up, that sale is gone by morning. Here is the same evening with {name} switched on. Nobody on your team did anything until the call.</p></header>
          <ol className="lp-steps">{STORY.map(([I, c, at, t, d]) => <li key={t} className="lp-step lp-rise"><span style={{ "--c": c } as React.CSSProperties}><I aria-hidden /></span><div><small>{at}</small><b>{t}</b><p>{d}</p></div></li>)}</ol>
        </div></section>

        <section className="lp-sec lp-leaks"><div className="lp-wrap">
          <header className="lp-rise"><h2>Students leave at four points. <em>Each one has an answer.</em></h2></header>
          {LEAKS.map(([t, why, fix]) => <div key={t} className="lp-leak lp-rise"><div><b>{t}</b><p>{why}</p></div><ArrowRight aria-hidden /><p>{fix}</p></div>)}
        </div></section>

        <section className="lp-sec"><div className="lp-wrap">
          <header className="lp-rise"><h2>One panel, <em>from first signup to renewal</em></h2><p>Built around how coaching institutes really sell through an app.</p></header>
          <div className="lp-bento">
            <div className="lp-tile lp-tile--wide lp-tile--navy lp-rise"><h3>Know who to call first</h3><p>Videos watched, demos taken, payments cancelled: every action adds to a student’s score. Your team starts at the top.</p>
              <div className="lp-tile__art lp-score">{([["Payment stopped", "92%", "#fff", 92], ["Took a demo", "64%", "#bcd6ff", 64], ["Just signed up", "24%", "#8db7ff", 24]] as const).map(([l, w, c, v]) => <div key={l}><span>{l}</span><i style={{ "--w": w, "--c": c } as React.CSSProperties} /><span>{v}</span></div>)}</div></div>
            <div className="lp-tile lp-tile--wide lp-rise"><h3>Automations you can read at a glance</h3><p>Pick a ready-made one, change the words, switch it on. It stops by itself the moment the student buys.</p>
              <div className="lp-tile__art lp-chips"><span><Clock aria-hidden />1 hour</span><span><Filter aria-hidden />Not bought yet</span><span data-m><Mail aria-hidden />Email</span><span><Clock aria-hidden />1 day</span><span data-m><Mail aria-hidden />Email</span><span><Phone aria-hidden />Call list</span></div></div>
            <div className="lp-tile lp-rise"><h3>See what each email earned</h3><p>Delivered, opened, clicked, and the sale that came after.</p>
              <div className="lp-tile__art lp-chart" aria-hidden>{[34, 42, 38, 52, 47, 58, 55, 70, 82, 96].map((h, i) => <i key={i} style={{ "--h": `${h}%` } as React.CSSProperties} />)}</div></div>
            <div className="lp-tile lp-rise"><h3>Live, state by state</h3><p>Sales and signups appear on the map of India as your app reports them. Open it on your phone and watch a launch happen.</p></div>
            <div className="lp-tile lp-rise"><h3>Sends from your own mailbox</h3><p>Emails go out in your name, at a safe speed, only in the hours you choose. Unsubscribes and bounces are left out for you.</p></div>
          </div>
          <ul className="lp-more">{MORE.map(([t, d]) => <li key={t}><Tick /><span><b>{t}</b> {d}</span></li>)}</ul>
        </div></section>

        <section className="lp-sec lp-start"><div className="lp-wrap">
          <header className="lp-rise"><h2>Running <em>before your next class ends</em></h2></header>
          <ol className="lp-three">
            <li className="lp-rise"><h3>Connect your app</h3><p>Copy the webhook links into your Appx dashboard. Students and sales start arriving straight away.</p></li>
            <li className="lp-rise"><h3>Switch on follow-ups</h3><p>Choose which emails go out by themselves, add your logo and colours, and send yourself a test.</p></li>
            <li className="lp-rise"><h3>Work the list</h3><p>Call the hottest students, email the audience ranked first, and watch the sales come in on the map.</p></li>
          </ol>
        </div></section>

        <section className="lp-sec"><div className="lp-wrap">
          <header className="lp-rise"><h2>Plans that grow <em>with your student list</em></h2><p>Start with a free trial. Upgrade when you need more. <Link href="/pricing" className="font-semibold text-brand underline underline-offset-4">Compare all plans</Link></p></header>
          <PlanCards plans={plans} />
        </div></section>

        <section className="lp-sec lp-leaks"><div className="lp-wrap"><header className="lp-rise"><h2>Questions <em>institutes ask us</em></h2></header><Faqs items={FAQS.slice(0, 6)} /></div></section>

        <section className="lp-sec lp-end"><div className="lp-wrap">
          <h2>Your next admission season, with nobody forgotten</h2><p>Connect your app today and switch on the first follow-up.</p>
          <div className="lp-cta"><Link href="/signup" className="lp-btn lp-btn--ink">Start free trial<ArrowRight aria-hidden /></Link><Link href="/demo" className="lp-btn lp-btn--line">Talk to us</Link></div>
        </div></section>
      </div>
    </>
  );
}
