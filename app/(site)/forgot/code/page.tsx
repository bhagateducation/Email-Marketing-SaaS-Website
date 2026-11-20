import Link from "next/link";
import { cookies } from "next/headers";
import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { resetWithCode } from "@/app/actions/auth";

export const metadata = { title: "Enter your code", robots: { index: false } };

export default async function ForgotCode() {
  const email = (await cookies()).get("pending_email")?.value ?? "";
  return (
    <AuthCard title="Check your email" desc={email ? `If ${email} has an account, we sent it a 6-digit code. It expires in 15 minutes.` : "Enter the 6-digit code we emailed you."}
      footer={<Link href="/forgot" className="font-semibold text-brand">Send a new code</Link>}>
      <ActionForm action={resetWithCode} className="space-y-3">
        {!email && <Field label="Email" name="email" type="email" required autoComplete="email" />}
        <Field label="Code from the email" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required autoFocus />
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
        <Field label="Confirm new password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
        <Submit className="btn-primary btn-lg w-full">Set new password</Submit>
      </ActionForm>
    </AuthCard>
  );
}
