import { KeyRound, UserRound } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { Card, Field, Note, PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { ownerChangePassword } from "@/app/actions/auth";

export const metadata = { title: "My account" };

// The owner account's own password. It is a separate account from any client login with the same email.
export default async function OwnerAccount() {
  const { user } = await adminCtx();
  return (
    <>
      <PageHeader icon={<UserRound />} tone="blue" title="My account" desc={`${user.name ? `${user.name} · ` : ""}${user.email}`} />
      <div className="max-w-[420px]">
        <Card title="Change password" icon={<KeyRound />}>
          <ActionForm action={ownerChangePassword} reset className="space-y-3">
            <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
            <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
            <Field label="Confirm new password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
            <div className="flex items-center gap-2"><Submit className="btn-primary">Change password</Submit><Note title="Change password">Only the owner panel password changes. Other owner sessions are signed out and you get an email alert.</Note></div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
