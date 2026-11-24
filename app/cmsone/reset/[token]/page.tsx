import Link from "next/link";
import { notFound } from "next/navigation";
import { hostWorkspace } from "@/lib/host";
import { Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { ownerResetPassword } from "@/app/actions/auth";
import { OwnerCard } from "../../card";

// Owner reset link (from the owner reset email or a new staff invite). Resets only the owner account.
export const metadata = { title: "Choose a new password", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function OwnerReset({ params }: { params: Promise<{ token: string }> }) {
  if (await hostWorkspace()) notFound();
  const { token } = await params;
  return (
    <OwnerCard title="Choose a new password" desc="You will be signed out of the owner panel on all devices.">
      <ActionForm action={ownerResetPassword.bind(null, token)} className="mt-3 space-y-3.5">
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
        <Field label="Confirm password" name="confirm" type="password" required autoComplete="new-password" />
        <Submit className="btn-primary btn-lg w-full">Update password</Submit>
      </ActionForm>
      <div className="mt-3 text-[12px]"><Link href="/cmsone" className="font-semibold text-brand">Back to sign in</Link></div>
    </OwnerCard>
  );
}
