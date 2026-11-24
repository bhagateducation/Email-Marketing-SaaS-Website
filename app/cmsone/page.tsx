import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { hostWorkspace } from "@/lib/host";
import { currentOwner } from "@/lib/auth";
import { Field } from "@/components/ui";
import { ActionForm, Notice, Submit } from "@/components/client";
import { OwnerCard } from "./card";
import { ownerForgot, ownerLogin, ownerResetWithCode } from "@/app/actions/auth";

// Owner (Super Admin) sign-in. Clients sign in at /login; owner accounts are refused there.
export const metadata = { title: "Owner sign in", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function OwnerLogin({ searchParams }: { searchParams: Promise<{ reset?: string; forgot?: string }> }) {
  if (await hostWorkspace()) notFound(); // never on an institute's own domain
  const u = await currentOwner();
  if (u) redirect(u.mfa_ok ? "/admin" : "/admin/mfa");
  const sp = await searchParams;
  // Owner password reset lives here, apart from the client reset at /forgot: it only ever resets the owner account.
  if (sp.forgot) {
    const email = sp.forgot === "code" ? (await cookies()).get("owner_pending_email")?.value ?? "" : "";
    return (
      <OwnerCard title={sp.forgot === "code" ? "Enter your code" : "Reset owner password"}
        desc={sp.forgot === "code" ? (email ? `If ${email} has an owner account, we sent it a 6-digit code. It expires in 15 minutes.` : "Enter the 6-digit code we emailed you.") : "Enter your owner email. We send a 6-digit code (and a link) to choose a new password."}>
        {sp.forgot === "code" ? (
          <ActionForm action={ownerResetWithCode} className="mt-3 space-y-3.5">
            {!email && <Field label="Email" name="email" type="email" required autoComplete="username" />}
            <Field label="Code from the email" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required autoFocus />
            <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
            <Field label="Confirm new password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
            <Submit className="btn-primary btn-lg w-full">Set new password</Submit>
          </ActionForm>
        ) : (
          <ActionForm action={ownerForgot} className="mt-3 space-y-3.5">
            <Field label="Email" name="email" type="email" required autoComplete="username" />
            <Submit className="btn-primary btn-lg w-full">Send code</Submit>
          </ActionForm>
        )}
        <div className="mt-3 flex justify-between text-[12px]"><Link href="/cmsone" className="font-semibold text-brand">Back to sign in</Link>{sp.forgot === "code" && <Link href="/cmsone?forgot=1" className="font-semibold text-brand">Send a new code</Link>}</div>
      </OwnerCard>
    );
  }
  return (
    <OwnerCard title="Sign in" desc="For the platform owner and staff only. After your password you confirm with a code from your email or authenticator app.">
        <div className="mt-3"><Notice r={sp.reset ? { ok: "Password updated. Sign in with your new password." } : undefined} /></div>
        <ActionForm action={ownerLogin} className="mt-3 space-y-3.5">
          <Field label="Email" name="email" type="email" required autoComplete="username" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <Submit className="btn-primary btn-lg w-full">Continue</Submit>
        </ActionForm>
        <div className="mt-3 text-right text-[12px]"><Link href="/cmsone?forgot=1" className="font-semibold text-brand">Forgot password?</Link></div>
    </OwnerCard>
  );
}
