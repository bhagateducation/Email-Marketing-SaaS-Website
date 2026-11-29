import Link from "next/link";
import { Faqs, PlanCards, Section, getPlans, FAQS } from "@/components/site";
import { LIMIT_LABELS, money, type Limits, fmtLimit } from "@/lib/billing";
import { cx } from "@/components/ui";

export const metadata = { title: "Pricing" };

export default async function Pricing({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const annual = (await searchParams).billing === "annual";
  const plans = await getPlans();
  return (
    <>
      <Section eyebrow="Pricing" title="Choose the plan that fits your business" desc="Switch plans or cancel whenever you need. Your data stays put.">
        <div className="mb-6 flex justify-center">
          <div className="inline-flex rounded-full border border-line bg-white p-1" role="group" aria-label="Billing period">
            {[["monthly", "Monthly"], ["annual", "Yearly"]].map(([k, l]) => (
              <Link key={k} href={`/pricing?billing=${k}`} scroll={false} aria-current={(k === "annual") === annual ? "true" : undefined} className={cx("rounded-full px-4 py-1.5 text-[12.5px] font-semibold", (k === "annual") === annual ? "bg-ink text-white" : "text-copy")}>{l}</Link>
            ))}
          </div>
        </div>
        <PlanCards plans={plans} annual={annual} />
        {plans.some((p) => !p.price_lifetime) && (
          <div tabIndex={0} role="region" aria-label="Plan comparison" className="card mt-8 overflow-x-auto">
            <table className="tbl min-w-[560px]">
              <caption className="sr-only">Plan comparison</caption>
              <thead><tr><th scope="col">Compare plans</th>{plans.filter((p) => !p.price_lifetime).map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead>
              <tbody>
                <tr><td className="font-semibold text-ink">Monthly price</td>{plans.filter((p) => !p.price_lifetime).map((p) => <td key={p.id}>{money(p.price_monthly, p.currency)}</td>)}</tr>
                <tr><td className="font-semibold text-ink">Yearly price</td>{plans.filter((p) => !p.price_lifetime).map((p) => <td key={p.id}>{money(p.price_annual, p.currency)}</td>)}</tr>
                <tr><td className="font-semibold text-ink">Free trial</td>{plans.filter((p) => !p.price_lifetime).map((p) => <td key={p.id}>{p.trial_days ? `${p.trial_days} days` : "Not included"}</td>)}</tr>
                {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => (
                  <tr key={k}><td className="font-semibold text-ink">{LIMIT_LABELS[k]}</td>{plans.filter((p) => !p.price_lifetime).map((p) => <td key={p.id}>{fmtLimit(p.limits[k], k)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <Section title="Billing questions" className="pt-0"><Faqs items={FAQS.filter(([q]) => /trial|limit|cancel|payment/i.test(q))} /></Section>
    </>
  );
}
