import { APP_URL } from "@/lib/billing";
import { PRODUCT } from "@/components/ui";
import { FAQS } from "@/components/site";

// A plain-text summary for AI assistants (llms.txt convention): what the product is and where the public pages are.
export function GET() {
  const u = APP_URL();
  const body = `# ${PRODUCT}

> Admissions and email marketing software for coaching institutes in India that sell courses through an app (such as Appx). It turns app signups and enquiries into paid students.

## What it does
- Captures every signup, enquiry and purchase from the institute's app, website forms and ads in one workspace per institute.
- Sends automated emails and reminders (abandoned checkout, payment failed, follow-ups) from the institute's own email account.
- Shows sales, buyers, courses and categories in analytics, including buyers by Indian state, and links Meta and Google ads to the purchases they bring.
- Builds landing pages and call lists of hot leads for the counselling team.

## Plans
- Monthly and yearly plans with a free trial: ${u}/pricing
- Unlimited Use plan: one payment, valid for 3 years, unlimited contacts, emails, pages and automations, with 3 GB storage.

## Pages
- [Home](${u}/)
- [Features](${u}/features)
- [Pricing](${u}/pricing)
- [FAQs](${u}/faq)
- [Book a demo](${u}/demo)
- [Start a free trial](${u}/signup)
- [Privacy policy](${u}/privacy)

## FAQs
${FAQS.map(([q, a]) => `- ${q} ${a}`).join("\n")}
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
