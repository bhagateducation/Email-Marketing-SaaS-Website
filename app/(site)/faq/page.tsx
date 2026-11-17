import Link from "next/link";
import { Faqs, Section } from "@/components/site";

export const metadata = { title: "FAQs" };
export default function Faq() {
  return (
    <Section eyebrow="FAQs" title="Answers before you start" desc="Not finding what you need? Book a demo and ask us directly.">
      <Faqs />
      <div className="mt-8 flex justify-center"><Link href="/demo" className="btn-primary btn-lg">Book a demo</Link></div>
    </Section>
  );
}
