import Link from "next/link";
import { Check } from "lucide-react";
import { Section } from "@/components/site";
import { Tick } from "@/components/tick";

export const metadata = { title: "Features" };
const GROUPS: [string, string, string[]][] = [
  ["Leads", "Know every enquiry", ["CSV import with column mapping, preview and duplicate handling", "Consent, source, UTM and course interest on every lead", "Tags, statuses, saved segments and a full activity timeline", "Permissioned exports and permanent opt-out records"]],
  ["Landing pages", "Publish in minutes", ["Course, batch, demo, scholarship and offer templates", "Drafts, private previews and shareable links", "Forms that create or update the lead and start the right workflow", "Optional hosted checkout for fee payment"]],
  ["Email", "Send with confidence", ["Broadcasts with scheduling, templates and personalisation fallbacks", "Preview, test send and recipient counts before you send", "Consent and suppression applied at send time", "Delivery, click, bounce and unsubscribe reporting"]],
  ["Automations", "Follow up without chasing", ["Visual editor for triggers, conditions, delays and actions", "Ready-made enquiry, demo, batch launch, offer and welcome flows", "Reminders stop automatically when the student enrolls", "Run history, bounded retries and a failed-jobs review"]],
  ["Offers", "Fill batches faster", ["Percentage or fixed discounts, coupons and early-bird pricing", "Eligibility rules, dates and redemption limits that hold under load", "Scholarship applications with a staff review queue", "Claims and confirmed redemptions tracked separately"]],
  ["Team and security", "Right access for each role", ["Owner, Admin, Admissions, Marketing, Billing and Viewer roles", "Custom permission groups", "Expiring invitations and instant access removal", "Audit log of sensitive actions"]],
];

export default function Features() {
  return (
    <Section eyebrow="Features" title="One workspace for admissions and email marketing" desc="Designed around how coaching institutes actually convert enquiries.">
      <div className="grid gap-3 md:grid-cols-2">
        {GROUPS.map(([tag, title, items]) => (
          <div key={tag} className="card p-5">
            <div className="text-[12px] font-semibold text-brand">{tag}</div>
            <h2 className="mt-0.5 text-[16px]">{title}</h2>
            <ul className="mt-3 space-y-1.5 text-[13px]">{items.map((i) => <li key={i} className="flex gap-2"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />{i}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-2"><Link href="/signup" className="btn-primary btn-lg">Start free trial</Link><Link href="/pricing" className="btn btn-lg">See pricing</Link></div>
    </Section>
  );
}
