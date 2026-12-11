import Link from "next/link";
import { CircleHelp, Clock3, Sparkles } from "lucide-react";
import { Modal } from "@/components/client";
import type { IntKey } from "@/lib/integration-status";

/** Short, plain steps for connecting each integration and what it gives, shown in a popup from a small "Guide" button. */
const GUIDES: Record<IntKey, { time: string; get: string[]; steps: string[]; tip?: string }> = {
  appx: {
    time: "About 5 minutes",
    get: ["Every signup, demo lead and purchase from your app arrives here within seconds", "Cancelled payments start recovery emails; buyers stop getting reminders"],
    steps: ["Open Integrations → Appx app and copy the Webhook URL of one event.", "In your Appx admin open Webhooks → Add Webhook, paste the URL and pick the same event.", "Keep Payload Type on Key-Value Based and add the keys shown for that event.", "Under Custom Headers add X-Webhook-Secret with the value from Security (press Show or Copy).", "Save, repeat for each event, then press Test on the Integrations page to see it arrive."],
    tip: "Rejected events are listed with the reason and how to fix it.",
  },
  webhooks: {
    time: "About 5 minutes",
    get: ["Forms, other payment gateways, CRMs or Zapier send students and sales here", "Map their field names to ours once; no code needed"],
    steps: ["Open Integrations → Webhooks and copy the URL of the event you want (signup, purchase…).", "In the other tool create a webhook (Zapier: Webhooks by Zapier → POST) and paste the URL.", "Send JSON or form data. If their field names differ, set them under Field map.", "Add the header X-Webhook-Secret with the value from Security, if the tool allows headers.", "Press Test, then send one real entry from the tool and check the log."],
  },
  razorpay: {
    time: "About 3 minutes",
    get: ["Captured payments become sales; failed payments start recovery; refunds are recorded", "Every call is checked with Razorpay's signature, so nobody can fake a payment"],
    steps: ["Open Integrations → Razorpay and copy the Webhook URL and the Secret (Show or Copy).", "In the Razorpay Dashboard open Account & Settings → Webhooks → Add New Webhook.", "Paste the URL and the secret, tick payment.captured, payment.failed and refund.processed.", "Save, then press Test payment here: a signed sample payment runs through the real receiver."],
    tip: "Put the course name in the payment notes (notes.course) so each sale lands on the right course.",
  },
  email: {
    time: "About 2 minutes",
    get: ["Emails go from your own address, so they reach the inbox", "Bounced addresses are found and never mailed again"],
    steps: ["Open Integrations → Email sending.", "Enter your mailbox's SMTP host, port, username and password (Hostinger: smtp.hostinger.com, port 465).", "Gmail or Google Workspace: use an App Password, not your normal password.", "Press Check connection now: it logs in for real and tells you what is wrong if it fails.", "Add the SPF and DKIM records shown under Sending domain check for the best delivery."],
  },
  meta: {
    time: "About 1 minute (login) or 5 minutes (token)",
    get: ["Live Facebook and Instagram ad report: spend, leads, cost per sale", "Pause, start and change budgets from the panel; sales go back to your Pixel"],
    steps: ["Open Integrations → Meta Ads.", "Easiest: press Continue with Facebook, allow access and choose your ad account and Pixel.", "Or create a System User token in Meta Business Settings (never expires) and paste it with your ad account ID.", "The last 30 days come in at once; open Meta Ads for the live report."],
  },
  google: {
    time: "About 3 minutes",
    get: ["Google Ads report: campaigns, keywords, search terms and cost", "Spend feeds Ad spend & ROI so you see what each rupee returns"],
    steps: ["Open Integrations → Google Ads.", "Press Create my Google Ads script and copy it.", "In Google Ads open Tools → Bulk actions → Scripts, press +, paste and name it.", "Press Authorize, then Preview (it should say \"Panel replied 200\"), then Save and set it to run Hourly."],
  },
  agent: {
    time: "About 1 minute",
    get: ["Ask Claude, ChatGPT or another AI agent about your sales, students and emails", "It can prepare campaign drafts; nothing is ever sent without you"],
    steps: ["Open Integrations → AI agent and press Create link.", "Press Copy link (the link is hidden on screen; treat it like a password).", "In Claude: Settings → Connectors → Add custom connector, paste the link. Other agents: add it as an MCP server URL.", "Ask a question such as \"How did sales go this week?\""],
    tip: "Remove the link at any time: the agent loses access at once.",
  },
};

export function IntegrationGuide({ k, label, href, compact }: { k: IntKey; label: string; href: string; compact?: boolean }) {
  const g = GUIDES[k];
  return (
    <Modal wide title={`How to connect ${label}`} className={compact ? "btn btn-sm !px-2" : "btn"} label={<><CircleHelp className="h-3.5 w-3.5" />{compact ? <span className="sr-only">How to connect {label}</span> : "How to connect"}</>}>
      <div className="space-y-4 text-[13px]">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-[12px] font-semibold text-ink"><Clock3 className="h-3.5 w-3.5" aria-hidden />{g.time}</p>
        <div>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-mute"><Sparkles className="h-3.5 w-3.5" aria-hidden />What you get</h3>
          <ul className="space-y-1">{g.get.map((x) => <li key={x} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />{x}</li>)}</ul>
        </div>
        <div>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-mute">Steps</h3>
          <ol className="guide-steps space-y-2.5">{g.steps.map((x, i) => <li key={i} className="flex gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-[11.5px] font-bold text-white">{i + 1}</span><span className="pt-0.5">{x}</span></li>)}</ol>
        </div>
        {g.tip && <p className="rounded-lg bg-indigo-50 px-3 py-2 text-[12.5px] text-ink"><b>Tip:</b> {g.tip}</p>}
        <Link href={href} className="btn-primary inline-flex">Open {label} setup</Link>
      </div>
    </Modal>
  );
}
