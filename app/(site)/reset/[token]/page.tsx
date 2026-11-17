import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { resetPassword } from "@/app/actions/auth";

export const metadata = { title: "Choose a new password" };
export default async function Reset({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthCard title="Choose a new password" desc="You will be signed out on all devices.">
      <ActionForm action={resetPassword.bind(null, token)} className="space-y-3">
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
        <Field label="Confirm password" name="confirm" type="password" required autoComplete="new-password" />
        <Submit className="btn-primary btn-lg w-full">Update password</Submit>
      </ActionForm>
    </AuthCard>
  );
}
