import Link from "@/components/panel-link";
import { wsPage } from "@/lib/auth";
import { HELP } from "@/components/help";
import { CreditCard as CreditCardIcon } from "@/components/ico";
import { one, q } from "@/lib/db";
import { LIMIT_LABELS, fmtLimit, limitsFor, money, providerName, resetDate, usageFor, type Limits } from "@/lib/billing";
import { getPlans, LifetimeCard } from "@/components/site";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Field, Meter, PageHeader, Table, cx, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { choosePlan, subscriptionAction } from "@/app/actions/account";
import { LabelIcon } from "@/components/icons";

export const metadata = { title: "Billing" };

export default async function Billing({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ plan?: string; interval?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "billing.manage");
  const ws = ctx.ws, tz = ws.timezone;
  const lifetime = ws.billing_interval === "lifetime" && ws.status === "active";
  const [all, current, pendingPlan, lim, use, invoices, history, open, trial] = await Promise.all([
    getPlans(),
    ws.plan_id ? one("SELECT * FROM plans WHERE id=?", [ws.plan_id]) : null,
    ws.pending_plan_id ? one("SELECT name FROM plans WHERE id=?", [ws.pending_plan_id]) : null,
    limitsFor(ws.id), usageFor(ws.id),
    q("SELECT * FROM invoices WHERE workspace_id=? ORDER BY id DESC LIMIT 24", [ws.id]),
    q("SELECT * FROM subscription_events WHERE workspace_id=? ORDER BY id DESC LIMIT 15", [ws.id]),
    one("SELECT token, url, status FROM checkout_sessions WHERE workspace_id=? AND kind='saas' AND status IN ('pending','failed') ORDER BY id DESC LIMIT 1", [ws.id]),
    one("SELECT id FROM subscription_events WHERE workspace_id=? AND type='trial.started' LIMIT 1", [ws.id]),
  ]);
  const plans = all.filter((p) => !p.price_lifetime), lifetimePlans = all.filter((p) => p.price_lifetime > 0);
  const trialUsed = !!trial;
  const live = !!ws.provider_subscription_id && ["active", "past_due"].includes(ws.status);
  const annual = (sp.interval ?? ws.billing_interval) === "annual";
  const sub = subscriptionAction.bind(null, slug);
  const over = current ? (Object.keys(LIMIT_LABELS) as (keyof Limits)[]).filter((k) => use[k] > lim[k]) : [];

  return (
    <>
      <PageHeader info={HELP.billing} icon={<CreditCardIcon />} tone="orange" title="Billing" desc={providerName() === "sandbox" ? "Payments run in sandbox mode: no real money moves." : providerName() === "none" ? "Online payments are not switched on yet. Contact us to activate a paid plan." : "Payments are handled by Razorpay's hosted checkout. Card details never reach this app."} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[1fr_320px]">
        <div className="space-y-2.5">
          <Card title="Subscription">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-[12.5px]">
                <div className="flex items-center gap-2"><span className="text-[16px] font-bold text-ink">{current?.name ?? "No plan yet"}</span><Badge>{ws.status}</Badge></div>
                <p className="mt-1">
                  {ws.status === "pending" && "Choose a plan below to activate this workspace."}
                  {ws.status === "trialing" && `Free trial ends ${fmtDate(ws.trial_ends_at, tz, true)}. Subscribe before then to keep full access.`}
                  {lifetime && `Unlimited Use: paid once, valid until ${fmtDate(ws.override_until, tz)}. No renewals.`}
                  {ws.status === "active" && !lifetime && !ws.cancel_at_period_end && `${money(ws.billing_interval === "annual" ? current?.price_annual : current?.price_monthly, current?.currency)} per ${ws.billing_interval === "annual" ? "year" : "month"}. Renews ${fmtDate(ws.current_period_end, tz)}.`}
                  {ws.status === "active" && !!ws.cancel_at_period_end && `Cancelled. You keep full access until ${fmtDate(ws.current_period_end, tz)}.`}
                  {ws.status === "past_due" && `Your last payment failed. Update your payment method before ${fmtDate(ws.grace_ends_at, tz, true)}, after which the workspace becomes read-only.`}
                  {ws.status === "cancelled" && `Subscription ended. ${ws.current_period_end && new Date(ws.current_period_end) > new Date() ? `Paid access continues until ${fmtDate(ws.current_period_end, tz)}.` : "The workspace is read-only. Subscribe again to continue."}`}
                  {ws.status === "expired" && "Access has expired. The workspace is read-only and sending is paused. Your data is kept. Subscribe to restore full access."}
                </p>
                {pendingPlan && <p className="mt-1 text-amber-800">Changing to {pendingPlan.name} at the end of this period.</p>}
                {ws.override_until && new Date(ws.override_until) > new Date() && <p className="mt-1 text-emerald-700">Full access granted by support until {fmtDate(ws.override_until, tz, true)}.</p>}
                {over.length > 0 && <p className="mt-1 text-amber-800">Over the plan limit for {over.map((k) => LIMIT_LABELS[k].toLowerCase()).join(", ")}. Nothing is removed; adding more is blocked until you upgrade or reduce usage.</p>}
              </div>
              {live && (
                <div className="flex flex-wrap gap-1.5">
                  <ActionButton action={sub} fields={{ intent: "payment" }} className={ws.status === "past_due" ? "btn-primary" : "btn"}>Update payment method</ActionButton>
                  {ws.cancel_at_period_end ? <ActionButton action={sub} fields={{ intent: "resume" }} className="btn-primary">Keep my subscription</ActionButton>
                    : <ActionButton action={sub} fields={{ intent: "cancel" }} confirm="Cancel at the end of the current period? You keep access until then." className="btn-danger">Cancel subscription</ActionButton>}
                </div>
              )}
            </div>
            {open && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                <span>{open.status === "failed" ? "Your last checkout payment failed." : "You have a checkout that was not finished."}</span>
                <a href={open.url} className="btn btn-sm">{open.status === "failed" ? "Try again" : "Resume checkout"}</a>
              </div>
            )}
          </Card>

          <Card title={live ? "Change plan" : "Choose a plan"} info={<p>Upgrades apply immediately. Downgrades apply at the end of the current period and never delete data.</p>} actions={
            <div className="inline-flex rounded-full border border-line p-0.5" role="group" aria-label="Billing period">
              {[["monthly", "Monthly"], ["annual", "Yearly"]].map(([k, l]) => <a key={k} href={`?interval=${k}${sp.plan ? `&plan=${sp.plan}` : ""}`} aria-current={(k === "annual") === annual ? "true" : undefined} className={cx("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", (k === "annual") === annual ? "bg-ink text-white" : "text-copy")}>{l}</a>)}
            </div>}>
            {plans.length === 0 ? <Empty title="No plans are available right now" desc="Please contact support." /> : (
              <div className="plan-row grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {plans.map((p) => {
                  const isCurrent = live && p.id === ws.plan_id && annual === (ws.billing_interval === "annual");
                  return (
                    <div key={p.id} className={cx("rounded-xl border p-3", sp.plan === p.code || isCurrent ? "border-brand ring-1 ring-brand" : "border-line")}>
                      <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-1.5 text-[13.5px]"><LabelIcon text="Plan" />{p.name}</h3>{isCurrent && <Badge tone="blue">current</Badge>}</div>
                      <div className="mt-1 text-[18px] font-bold text-ink">{money(annual ? p.price_annual : p.price_monthly, p.currency)}<span className="text-[11.5px] font-normal text-mute"> / {annual ? "year" : "month"}</span></div>
                      <ul className="mt-2 space-y-0.5 text-[11.5px]">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <li key={k}><b className="text-ink">{fmtLimit(p.limits[k], k)}</b> {LIMIT_LABELS[k].toLowerCase()}</li>)}</ul>
                      {!isCurrent && (
                        <ActionForm action={choosePlan.bind(null, slug)} className="mt-2.5 space-y-1.5">
                          <input type="hidden" name="plan_id" value={p.id} /><input type="hidden" name="interval" value={annual ? "annual" : "monthly"} />
                          {!live && <Field label="Coupon" name="coupon" maxLength={40} placeholder="Optional" />}
                          <Submit className="btn-primary btn-sm w-full">{live ? "Switch to this plan" : "Subscribe"}</Submit>
                          {!live && p.trial_days > 0 && !trialUsed && ["pending"].includes(ws.status) && <button name="intent" value="trial" className="btn btn-sm w-full">Start {p.trial_days}-day free trial</button>}
                        </ActionForm>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {lifetimePlans.map((p) => (
            <LifetimeCard key={p.id} p={p} action={lifetime && ws.plan_id === p.id ? <Badge tone="green">Your plan</Badge> : (
              <Link href="/demo" className="btn-primary mt-3 w-full">Contact us to get it</Link>
            )} />
          ))}

          <Card title="Invoices" pad={false}>
            {invoices.length === 0 ? <Empty title="No invoices yet" desc="Invoices appear after your first payment is confirmed." /> : (
              <Table head={["Date", "Description", "Amount", "Status", "Reference"]}>
                {invoices.map((i) => <tr key={i.id}><td className="whitespace-nowrap">{fmtDate(i.paid_at ?? i.created_at, tz)}</td><td className="max-w-[280px] break-words" title={i.description}>{i.description}</td><td className="whitespace-nowrap">{money(i.amount, i.currency)}</td><td><Badge>{i.status}</Badge></td><td className="font-mono text-[11px]">{i.provider_invoice_id}</td></tr>)}
              </Table>
            )}
          </Card>
        </div>
        <div className="space-y-2.5">
          <Card title="Usage" info={<p><b>Emails this month</b> counts sends since the 1st and resets on the date shown. The others count what you have now: contacts, team seats (pending invitations included), published pages, active workflows and storage. When a limit is full, adding more of that kind is blocked until you upgrade.</p>}>
            <div className="space-y-2.5">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <Meter key={k} mb={k === "storage"} label={LIMIT_LABELS[k]} used={use[k]} limit={lim[k]} sub={k === "sends" ? `Resets ${fmtDate(resetDate(), tz)}` : undefined} />)}</div>
          </Card>
          <Card title="Subscription history">
            {history.length === 0 ? <p className="text-[12.5px] text-mute">Nothing yet.</p> : (
              <ul className="space-y-1.5 text-[12px]">{history.map((h) => <li key={h.id} className="flex justify-between gap-2"><span className="font-semibold text-ink">{String(h.type).replace(/[._]/g, " ")}</span><span className="whitespace-nowrap text-mute">{fmtDate(h.created_at, tz)}</span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
