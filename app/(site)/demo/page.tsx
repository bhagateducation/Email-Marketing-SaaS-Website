import { Section } from "@/components/site";
import { Area, Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { requestDemo } from "@/app/actions/site";

export const metadata = { title: "Book a demo" };
export default function Demo() {
  return (
    <Section eyebrow="Book a demo" title="See it with your own admission flow" desc="Tell us about your institute and we will arrange a walkthrough.">
      <div className="card mx-auto max-w-lg p-5">
        <ActionForm action={requestDemo} reset className="grid gap-3 sm:grid-cols-2">
          <Field label="Your name" name="name" required autoComplete="name" maxLength={120} />
          <Field label="Work email" name="email" type="email" required autoComplete="email" />
          <Field label="Phone" name="phone" type="tel" autoComplete="tel" maxLength={30} />
          <Field label="Institute name" name="institute" required maxLength={160} />
          <Area label="What would you like to see?" name="message" wrap="sm:col-span-2" maxLength={2000} />
          {/* honeypot: real people never fill this */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          <div className="sm:col-span-2"><Submit className="btn-primary btn-lg w-full">Request demo</Submit></div>
        </ActionForm>
      </div>
    </Section>
  );
}
