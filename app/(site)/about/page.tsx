import Link from "next/link";
import { Section } from "@/components/site";
import { PRODUCT } from "@/components/ui";

export const metadata = { title: "About", description: "AdmitFlow is admissions and email marketing software built for coaching institutes in India." };

export default function About() {
  return (
    <Section eyebrow="About" title={`About ${PRODUCT}`} desc="Built for coaching institutes that sell their courses through an app.">
      <div className="prose-lite mx-auto max-w-2xl space-y-3 text-[14.5px] leading-relaxed text-copy">
        <p>{PRODUCT} connects to your app and shows exactly who is about to buy, who stopped at payment and whose course is ending. Then it follows up for you with branded emails, call lists and ad audiences.</p>
        <p>Every institute gets its own private workspace: leads, students, courses, campaigns, landing pages and analytics, with each record kept separate from other institutes.</p>
        <p>We built it for the way coaching institutes really sell: enquiries from ads and forms, demo classes, counselling calls, and renewals months later.</p>
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Link href="/demo" className="btn-primary btn-lg">Book a demo</Link>
        <Link href="/contact" className="btn btn-lg">Contact us</Link>
      </div>
    </Section>
  );
}
