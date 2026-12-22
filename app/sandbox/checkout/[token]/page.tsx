import { notFound, redirect } from "next/navigation";
import { ShieldCheck } from "@/components/ico";
import { one, run } from "@/lib/db";
import { money, providerName, sandboxCharge, sandboxEmit } from "@/lib/billing";
import { randomToken } from "@/lib/pure";

export const metadata = { title: "Sandbox checkout", robots: { index: false } };

// Stand-in for the payment provider's hosted page. It exists only while no Razorpay keys are configured,
// and it can only affect the app by sending the same signed webhook events the real provider sends.
export default async function SandboxCheckout({ params }: { params: Promise<{ token: string }> }) {
  if (providerName() !== "sandbox") notFound();
  const { token } = await params;
  const cs = await one("SELECT c.*, w.name wsname FROM checkout_sessions c JOIN workspaces w ON w.id=c.workspace_id WHERE c.token=?", [token]);
  if (!cs) notFound();

  async function finish(fd: FormData) {
    "use server";
    if (providerName() !== "sandbox") notFound();
    const outcome = String(fd.get("outcome"));
    const s = await one("SELECT * FROM checkout_sessions WHERE token=? AND status IN ('pending','failed')", [token]);
    if (s) {
      if (outcome === "cancel") await run("UPDATE checkout_sessions SET status='cancelled' WHERE id=?", [s.id]);
      else if (s.kind === "saas") await sandboxCharge(s.provider_ref, outcome === "pay", token);
      else if (outcome === "pay") await sandboxEmit("payment_link.paid", { payment_link: { entity: { id: s.provider_ref } }, payment: { entity: { id: "pay_sbx_" + randomToken(6) } } });
      else await sandboxEmit("payment.failed", { payment: { entity: { id: "pay_sbx_" + randomToken(6), notes: { session: token } } } });
    }
    redirect(`/checkout/return?session=${token}`);
  }

  const open = ["pending", "failed"].includes(cs.status);
  return (
    <main className="mx-auto max-w-[400px] px-4 py-10">
      <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"><b>Sandbox checkout.</b> No real payment is taken. Add Razorpay keys to switch to the live hosted checkout.</div>
      <div className="card p-5">
        <div className="flex items-center gap-2 text-[12px] text-mute"><ShieldCheck className="h-4 w-4 text-emerald-600" />Hosted payment page</div>
        <h1 className="mt-2 text-[17px]">{cs.kind === "saas" ? "Subscription" : cs.kind === "lifetime" ? "Unlimited Use plan" : "Course fee"} for {cs.wsname}</h1>
        <div className="mt-3 text-[28px] font-bold text-ink">{money(cs.amount, cs.currency)}</div>
        <div className="text-[12px] text-mute">{cs.kind === "saas" ? `Billed ${cs.billing_interval === "annual" ? "yearly" : "monthly"} until cancelled` : "One-time payment"}</div>
        {open ? (
          <form action={finish} className="mt-5 grid gap-2">
            <button name="outcome" value="pay" className="btn-primary btn-lg">Pay {money(cs.amount, cs.currency)}</button>
            <button name="outcome" value="fail" className="btn">Simulate a failed payment</button>
            <button name="outcome" value="cancel" className="btn">Cancel and go back</button>
          </form>
        ) : (
          <p className="mt-5 text-[13px]">This checkout is already {cs.status}. <a className="font-semibold text-brand" href={`/checkout/return?session=${token}`}>View status</a></p>
        )}
      </div>
    </main>
  );
}
