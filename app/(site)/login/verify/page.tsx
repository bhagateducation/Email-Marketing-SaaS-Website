import { redirect } from "next/navigation";
import { Mail } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { logout, twoFactorLogin, twoFactorSendEmail } from "@/app/actions/auth";

export const metadata = { title: "Two-step sign-in", robots: { index: false } };

export default async function VerifyLogin() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.is_platform || !me.totp_enabled || me.mfa_ok) redirect("/app");
  return (
    <AuthCard title="Enter your code" desc="Open your authenticator app and type the 6-digit code for this account.">
      <ActionForm action={twoFactorLogin} className="space-y-3">
        <Field label="6-digit code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" required autoFocus maxLength={7} />
        <Submit className="btn-primary btn-lg w-full">Verify and continue</Submit>
      </ActionForm>
      <div className="mt-3 [&>form]:flex [&>form]:w-full"><ActionButton action={twoFactorSendEmail} className="btn w-full"><Mail className="h-4 w-4" />Lost your phone? Email me a code</ActionButton></div>
      <form action={logout} className="mt-2 text-center"><button className="text-[12px] font-semibold text-mute underline">Sign out</button></form>
    </AuthCard>
  );
}
