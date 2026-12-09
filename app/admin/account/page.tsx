import { KeyRound, Mail, UserRound } from "lucide-react";
import { adminCtx } from "@/lib/auth";
import { Card, Field, Note, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { one } from "@/lib/db";
import { tokenKinds } from "@/lib/auth-rules";
import { ownerEmailCancel, ownerEmailStart, ownerEmailVerify } from "@/app/actions/profile";
import { ownerChangePassword } from "@/app/actions/auth";

export const metadata = { title: "My account" };

// The owner account's own sign-in email and password. It is a separate account from any client login with the same email.
export default async function OwnerAccount() {
  const { user } = await adminCtx();
  const pending = await one("SELECT data FROM tokens WHERE kind=? AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1", [tokenKinds(true).email, user.email]);
  const to = pending ? String(JSON.parse(pending.data || "{}").to ?? "") : "";
  return (
    <>
      <PageHeader icon={<UserRound />} tone="blue" title="My account" desc={`${user.name ? `${user.name} · ` : ""}${user.email}`} />
      <div className="grid max-w-[860px] items-start gap-3 md:grid-cols-2">
        <Card title="Sign-in email" icon={<Mail />}>
          {to ? (
            <>
              <p className="mb-2 text-[12.5px]">We sent a 6-digit code to <b className="text-ink">{to}</b>. Your email changes once you enter it.</p>
              <ActionForm action={ownerEmailVerify} className="space-y-3">
                <Field label="Code from the email" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required />
                <Submit className="btn-primary">Confirm new email</Submit>
              </ActionForm>
              <div className="mt-2"><ActionButton action={ownerEmailCancel} className="btn btn-sm">Cancel change</ActionButton></div>
            </>
          ) : (
            <ActionForm action={ownerEmailStart} reset className="space-y-3">
              <p className="text-[12.5px]">Now: <b className="text-ink">{user.email}</b></p>
              <Field label="New email" name="email" type="email" required autoComplete="email" />
              <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
              <div className="flex items-center gap-2"><Submit className="btn-primary">Send code to new email</Submit><Note title="Sign-in email">Only the owner panel email changes. Other owner sessions are signed out and the old address gets an alert.</Note></div>
            </ActionForm>
          )}
        </Card>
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
