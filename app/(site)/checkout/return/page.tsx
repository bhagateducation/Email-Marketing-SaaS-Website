import Link from "next/link";
import { CircleX, Clock } from "@/components/ico";
import { Tick } from "@/components/tick";
import { one } from "@/lib/db";
import { AuthCard } from "@/components/site";

export const metadata = { title: "Checkout", robots: { index: false } };

// Shows what the server has verified. Nothing in the URL can activate anything: only a signed provider event can.
export default async function CheckoutReturn({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const token = (await searchParams).session ?? "";
  const cs = token ? await one("SELECT c.*, w.slug, w.name wsname, w.status wsstatus FROM checkout_sessions c JOIN workspaces w ON w.id=c.workspace_id WHERE c.token=?", [token]) : null;
  if (!cs) return <AuthCard title="Checkout not found" desc="We could not find this checkout. If you were charged, contact support with your payment reference."><Link href="/" className="btn w-full">Go to home</Link></AuthCard>;
  const saas = cs.kind === "saas" || cs.kind === "lifetime";
  const Icon = cs.status === "pending" ? Clock : CircleX;
  const tone = cs.status === "paid" ? "bg-emerald-500" : cs.status === "pending" ? "bg-amber-500" : "bg-red-500";
  const copy: Record<string, [string, string]> = {
    paid: cs.kind === "lifetime" ? ["Unlimited Use plan active", `${cs.wsname} now has the Unlimited Use plan, valid for 3 years.`] : saas ? ["Subscription active", `${cs.wsname} is ready. Continue to finish setting up your workspace.`] : ["Payment received", `Your enrollment with ${cs.wsname} is confirmed. A welcome email is on its way.`],
    pending: ["Waiting for payment confirmation", "This page updates automatically once the payment provider confirms. You can also return to checkout to finish paying."],
    failed: ["Payment failed", "No money was taken, or it will be refunded by your bank. You can try again."],
    cancelled: ["Checkout cancelled", saas ? "No subscription was started. Pick a plan again whenever you are ready." : "No payment was taken."],
  };
  const [title, desc] = copy[cs.status] ?? copy.pending;
  return (
    <AuthCard title={title}>
      {cs.status === "pending" && <meta httpEquiv="refresh" content="5" />}
      {/* Paid: the panel opens by itself */}
      {cs.status === "paid" && saas && <meta httpEquiv="refresh" content={`3;url=/${cs.slug}/onboarding`} />}
      <div className="flex gap-3 text-[13px]">
        {cs.status === "paid" ? <Tick className="h-9 w-9" /> : <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${tone}`}><Icon className="h-4 w-4" /></span>}
        <p>{desc}</p>
      </div>
      <div className="mt-4 grid gap-2">
        {cs.status === "paid" && saas && <Link href={`/${cs.slug}/onboarding`} className="btn-primary btn-lg">Continue to setup</Link>}
        {["pending", "failed"].includes(cs.status) && cs.url && <a href={cs.url} className="btn-primary btn-lg">{cs.status === "failed" ? "Try payment again" : "Resume checkout"}</a>}
        {saas && cs.status !== "paid" && <Link href={`/${cs.slug}/billing`} className="btn">Back to billing</Link>}
      </div>
    </AuthCard>
  );
}
