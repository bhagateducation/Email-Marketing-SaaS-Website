import Link from "next/link";
import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { forgot } from "@/app/actions/auth";
import { DevLink } from "@/components/devlink";

export const metadata = { title: "Reset password" };
export default function Forgot() {
  return (
    <AuthCard title="Reset your password" desc="Enter your email. We will send a 6-digit code (and a link) to choose a new password." footer={<Link href="/login" className="font-semibold text-brand">Back to sign in</Link>}>
      <ActionForm action={forgot} className="space-y-3">
        <Field label="Email" name="email" type="email" required autoComplete="email" />
        <Submit className="btn-primary btn-lg w-full">Send code</Submit>
      </ActionForm>
      <DevLink kind="reset" />
    </AuthCard>
  );
}
