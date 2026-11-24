import { APP_URL, LIMIT_LABELS, fmtLimit, money, type Limits } from "@/lib/billing";
import { FAQS, getPlans } from "@/components/site";
import { platformBrand } from "@/lib/db";
import { PRODUCT } from "@/components/ui";

/** Public pages that have a plain-Markdown version for AI agents (served for `Accept: text/markdown`, in llms.txt and over MCP). */
export const MD_PAGES = ["/", "/features", "/pricing", "/faq", "/about", "/contact", "/demo"];

const PAGES: [string, string][] = [["/", "Home"], ["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQs"], ["/about", "About"], ["/contact", "Contact"], ["/demo", "Book a demo"], ["/signup", "Start a free trial"], ["/privacy", "Privacy policy"]];

export const WHAT = [
  "Captures every signup, enquiry and purchase from your business's app, website forms and ads in one workspace per institute.",
  "Sends automated emails and reminders (abandoned checkout, payment failed, follow-ups) from your business's own email account.",
  "Shows sales, buyers, courses and categories in analytics, including buyers by Indian state, and links Meta and Google ads to the purchases they bring.",
  "Builds landing pages and call lists of hot leads for the counselling team.",
];

export async function overview() {
  const u = APP_URL();
  return `# ${PRODUCT}

> Admissions and email marketing software for coaching institutes in India that sell courses through an app (such as Appx). It turns app signups and enquiries into paid students.

## What it does
${WHAT.map((w) => `- ${w}`).join("\n")}

## Plans
- Monthly and yearly plans with a free trial: ${u}/pricing
- Unlimited Use plan: one payment, valid for 3 years, unlimited contacts, emails, pages and automations, with 3 GB storage.

## Pages
${PAGES.map(([p, t]) => `- [${t}](${u}${p === "/" ? "/" : p})`).join("\n")}

## FAQs
${FAQS.map(([q, a]) => `- ${q} ${a}`).join("\n")}
`;
}

async function pricing() {
  const plans = await getPlans();
  const lines = plans.map((p) => {
    const limits = (Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => `${fmtLimit(p.limits[k], k)} ${LIMIT_LABELS[k].toLowerCase()}`).join(", ");
    const price = p.price_lifetime > 0 ? `${money(p.price_lifetime, p.currency)} one-time, valid 3 years` : `${money(p.price_monthly, p.currency)} per month or ${money(p.price_annual, p.currency)} per year${p.trial_days ? `, ${p.trial_days}-day free trial` : ""}`;
    return `## ${p.name}\n- Price: ${price}\n- Includes: ${limits}\n${p.features.map((f) => `- ${f}`).join("\n")}`;
  });
  return `# Pricing\n\n${lines.join("\n\n")}\n\nStart a free trial: ${APP_URL()}/signup\n`;
}

async function contact() {
  const b = await platformBrand();
  const rows = [b.company && `Company: ${b.company}`, b.address && `Address: ${b.address}`, b.email && `Email: ${b.email}`, b.phone && `Phone: ${b.phone}`].filter(Boolean);
  return `# Contact\n\n${rows.length ? rows.join("\n") + "\n\n" : ""}Book a demo and the team will call you back: ${APP_URL()}/demo\n`;
}

/** Markdown for a public page, or null when it has none. */
export async function markdownFor(path: string): Promise<string | null> {
  switch (path) {
    case "/": return overview();
    case "/features": return `# Features\n\n${WHAT.map((w) => `- ${w}`).join("\n")}\n\nFull list: ${APP_URL()}/features\n`;
    case "/pricing": return pricing();
    case "/faq": return `# FAQs\n\n${FAQS.map(([q, a]) => `## ${q}\n${a}`).join("\n\n")}\n`;
    case "/about": return `# About ${PRODUCT}\n\n${PRODUCT} is admissions and email marketing software built for coaching institutes in India. It connects to your business's app, shows who is about to buy, who stopped at payment and whose course is ending, and follows up automatically with branded emails, call lists and ad audiences. Each institute gets its own private workspace.\n`;
    case "/contact": return contact();
    case "/demo": return `# Book a demo\n\nBook a walkthrough with the team: ${APP_URL()}/demo\n`;
    default: return null;
  }
}
