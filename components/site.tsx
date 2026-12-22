import Link from "next/link";
import { ChevronDown } from "@/components/ico";
import { q, pj, type Row } from "@/lib/db";
import { money, LIMIT_LABELS, type Limits, planLimits, fmtLimit } from "@/lib/billing";
import { cx } from "./ui";
import { Tick } from "@/components/tick";

export const getPlans = async () =>
  (await q("SELECT * FROM plans WHERE active=1 AND is_public=1 ORDER BY sort, price_monthly")).map((p) => ({ ...p, limits: planLimits(p.limits), features: pj<string[]>(p.features, []) })) as (Row & { limits: Limits; features: string[] })[];

export function Section({ eyebrow, title, desc, children, className }: { eyebrow?: string; title: string; desc?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx("mx-auto max-w-6xl px-4 py-12", className)}>
      <div className="mx-auto mb-7 max-w-2xl text-center">
        {eyebrow && <div className="mb-2 text-[12px] font-semibold text-brand">{eyebrow}</div>}
        <h2 className="text-[24px] leading-tight sm:text-[28px]">{title}</h2>
        {desc && <p className="mt-2 text-[14.5px]">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

export function PlanCards({ plans: all, annual = false }: { plans: Awaited<ReturnType<typeof getPlans>>; annual?: boolean }) {
  if (!all.length) return <p className="text-center text-mute">Plans are being updated. Please check back shortly or book a demo.</p>;
  const plans = all.filter((p) => !p.price_lifetime), lifetime = all.filter((p) => p.price_lifetime > 0);
  return (
    <>
    <div className="grid gap-4 md:grid-cols-3">
      {plans.map((p, i) => (
        <div key={p.id} className={cx("card lift relative flex flex-col p-5", i === 1 && "border-brand ring-1 ring-brand")}>
          {i === 1 && <span className="chip absolute -top-2.5 left-5 bg-brand text-white">Most popular</span>}
          <h3 className="text-[15px]">{p.name}</h3>
          <p className="mt-0.5 min-h-9 text-[12.5px] text-mute">{p.description}</p>
          <div className="mt-3 flex items-baseline gap-1">
            <span className="text-[26px] font-bold text-ink">{money(annual ? Math.round(p.price_annual / 12) : p.price_monthly, p.currency)}</span>
            <span className="text-[12px] text-mute">/ month{annual ? ", billed yearly" : ""}</span>
          </div>
          <div className="text-[12px] text-mute">{annual ? `${money(p.price_annual, p.currency)} per year` : `or ${money(p.price_annual, p.currency)} per year`}</div>
          <Link href={`/signup?plan=${p.code}&interval=${annual ? "annual" : "monthly"}`} className={cx("mt-4", i === 1 ? "btn-primary" : "btn")}>
            {p.trial_days > 0 ? `Start ${p.trial_days}-day free trial` : `Choose ${p.name}`}
          </Link>
          <ul className="mt-4 space-y-1.5 text-[12.5px]">
            {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => (
              <li key={k} className="flex gap-2"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span><b className="text-ink">{fmtLimit(p.limits[k], k)}</b> {LIMIT_LABELS[k].toLowerCase()}</span></li>
            ))}
            {p.features.map((f) => <li key={f} className="flex gap-2"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />{f}</li>)}
          </ul>
        </div>
      ))}
    </div>
    {lifetime.map((p) => <LifetimeCard key={p.id} p={p} href="/demo" />)}
    </>
  );
}

/** The Unlimited Use plan, shown wide under the monthly plans: one payment, 3 years, everything unlimited except 3 GB storage. */
export function LifetimeCard({ p, href, action }: { p: Awaited<ReturnType<typeof getPlans>>[number]; href?: string; action?: React.ReactNode }) {
  return (
    <div className="card relative mt-4 overflow-hidden border-amber-300 p-5 ring-1 ring-amber-300">
      <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-amber-100/70" />
      <div className="relative grid items-center gap-4 md:grid-cols-[1fr_auto]">
        <div>
          <span className="chip bg-amber-700 text-white">Pay once · 3 year validity</span>
          <h3 className="mt-2 text-[17px]">{p.name}</h3>
          <p className="mt-0.5 text-[12.5px] text-mute">{p.description}</p>
          <ul className="mt-3 grid gap-1.5 text-[12.5px] sm:grid-cols-2">
            {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <li key={k} className="flex gap-2"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span><b className="text-ink">{fmtLimit(p.limits[k], k)}</b> {LIMIT_LABELS[k].toLowerCase()}</span></li>)}
            {p.features.map((f) => <li key={f} className="flex gap-2"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />{f}</li>)}
          </ul>
        </div>
        <div className="text-center md:min-w-[220px]">
          <div className="text-[30px] font-bold leading-none text-ink">{money(p.price_lifetime, p.currency)}</div>
          <div className="mt-1 text-[12.5px] font-semibold text-amber-700">One-time payment</div>
          <div className="text-[11.5px] text-mute">Valid 3 years · 3 GB storage</div>
          {action ?? (href && <Link href={href} className="btn-primary mt-3 w-full">Talk to us to get it</Link>)}
          <div className="mt-1.5 text-[11px] text-mute">Activated by our team after payment</div>
        </div>
      </div>
    </div>
  );
}

export const FAQS: [string, string][] = [
  ["Who is this built for?", "Online and hybrid coaching institutes that collect enquiries, run demo classes and convert students into paid batches. Each institute gets its own private workspace."],
  ["Is there a free trial?", "Plans that show a free trial can be started without payment. When the trial ends the workspace becomes read-only until you subscribe, and none of your data is deleted."],
  ["What happens if I reach a plan limit?", "You can keep viewing and exporting everything. Adding more contacts, seats, published pages or active workflows is blocked until you upgrade. Email sending has no plan cap; set your own daily quota and sending hours in Email settings."],
  ["Can I use my own sending email address?", "Yes. Each institute sets its own sender name and reply-to address, and can connect its own mailbox so email goes out from its domain."],
  ["How do unsubscribes work?", "Every marketing email carries an unsubscribe link. Opt-outs are applied at send time and kept permanently, even if the contact is imported again later."],
  ["Can I cancel at any time?", "Yes. Cancelling keeps your paid access until the end of the current billing period. After that the workspace becomes read-only and you can reactivate whenever you like."],
  ["How are student payments handled?", "Landing pages can send students to a hosted checkout page run by the payment provider. Card details never touch this application, and an enrollment is recorded only after the provider confirms payment."],
  ["Is my business's data separate from others?", "Yes. Every record belongs to one workspace and every request is checked against your membership of that workspace on the server."],
];

export function Faqs({ items = FAQS }: { items?: [string, string][] }) {
  return (
    <div className="mx-auto max-w-3xl space-y-2">
      {items.map(([qn, a]) => (
        <details key={qn} className="card group px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-ink">{qn}<ChevronDown className="h-4 w-4 shrink-0 text-mute transition group-open:rotate-180" /></summary>
          <p className="mt-2 text-[13.5px] leading-relaxed">{a}</p>
        </details>
      ))}
    </div>
  );
}

export function AuthCard({ title, desc, children, footer }: { title: string; desc?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[400px] px-4 py-10">
      <div className="card p-5">
        <h1 className="text-center text-[18px] sm:text-left">{title}</h1>
        {desc && <p className="mt-1 text-center text-[13px] text-mute sm:text-left">{desc}</p>}
        <div className="mt-4">{children}</div>
      </div>
      {footer && <div className="mt-3 text-center text-[13px]">{footer}</div>}
    </div>
  );
}
