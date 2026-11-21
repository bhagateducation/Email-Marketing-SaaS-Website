import Link from "next/link";
import { Section } from "@/components/site";
import { platformBrand } from "@/lib/db";

export const metadata = { title: "Contact", description: "Contact the AdmitFlow team or book a demo." };

export default async function Contact() {
  const b = await platformBrand();
  return (
    <Section eyebrow="Contact" title="Talk to us" desc="Questions about plans, setup or your institute's needs? We reply quickly.">
      <div className="card mx-auto max-w-md space-y-2 p-5 text-center text-[14px]">
        {b.company && <div className="font-semibold text-ink">{b.company}</div>}
        {b.address && <p>{b.address}</p>}
        {b.email && <p><a href={`mailto:${b.email}`} className="font-semibold text-brand">{b.email}</a></p>}
        {b.phone && <p><a href={`tel:${b.phone}`} className="font-semibold text-brand">{b.phone}</a></p>}
        <p className="text-mute">Prefer a call? Book a demo and we will call you back.</p>
        <Link href="/demo" className="btn-primary mt-2">Book a demo</Link>
      </div>
    </Section>
  );
}
