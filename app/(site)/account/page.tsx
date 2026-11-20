import Link from "next/link";
import { Globe, KeyRound, Mail, UserRound } from "lucide-react";
import { requireUser, myWorkspaces } from "@/lib/auth";
import { one } from "@/lib/db";
import { Card, Field, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { changePassword } from "@/app/actions/auth";
import { emailChangeCancel, emailChangeStart, emailChangeVerify, saveProfile, setPassword } from "@/app/actions/profile";

export const metadata = { title: "My account", robots: { index: false } };

export default async function Account() {
  const user = await requireUser();
  const [spaces, row, pending] = await Promise.all([
    myWorkspaces(user.id),
    one("SELECT phone, password_hash IS NOT NULL has_pw FROM users WHERE id=?", [user.id]),
    one("SELECT data FROM tokens WHERE kind='email_change' AND email=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1", [user.email]),
  ]);
  const hasPw = !!Number(row?.has_pw);
  const to = pending ? String(JSON.parse(pending.data || "{}").to ?? "") : "";
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 py-8">
      <h1 className="text-[20px] font-bold">My account</h1>
      <p className="mb-4 text-[13px] text-mute">{user.name ? `${user.name} · ` : ""}{user.email}</p>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <Card title="Profile" icon={<UserRound />}>
          <ActionForm action={saveProfile} className="space-y-3">
            <Field label="Your name" name="name" defaultValue={user.name} required maxLength={120} autoComplete="name" />
            <Field label="Mobile number" name="phone" type="tel" defaultValue={String(row?.phone ?? "")} placeholder="+91 98765 43210" autoComplete="tel" maxLength={20} />
            <Submit className="btn-primary">Save profile</Submit>
          </ActionForm>
        </Card>

        <Card title="Sign-in email" icon={<Mail />}>
          {to ? (
            <>
              <p className="mb-2 text-[12.5px]">We sent a 6-digit code to <b className="text-ink">{to}</b>. Your email changes once you enter it.</p>
              <ActionForm action={emailChangeVerify} className="space-y-3">
                <Field label="Code from the email" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required />
                <Submit className="btn-primary">Confirm new email</Submit>
              </ActionForm>
              <div className="mt-2"><ActionButton action={emailChangeCancel} className="btn btn-sm">Cancel change</ActionButton></div>
            </>
          ) : (
            <ActionForm action={emailChangeStart} reset className="space-y-3">
              <p className="text-[12.5px]">Now: <b className="text-ink">{user.email}</b></p>
              <Field label="New email" name="email" type="email" required autoComplete="email" />
              {hasPw && <Field label="Current password" name="current" type="password" required autoComplete="current-password" />}
              <Submit className="btn-primary">Send code to new email</Submit>
            </ActionForm>
          )}
        </Card>

        <Card title={hasPw ? "Change password" : "Set your password"} icon={<KeyRound />}>
          {hasPw ? (
            <>
              <ActionForm action={changePassword} reset className="space-y-3">
                <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
                <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
                <Field label="Confirm new password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
                <div className="flex items-center gap-2"><Submit className="btn-primary">Change password</Submit><Note title="Change password">Other devices are signed out and you get an email confirming the change.</Note></div>
              </ActionForm>
              <Link href="/forgot" className="mt-2 inline-block text-[12px] font-semibold text-brand">Forgot your current password? Get a code by email</Link>
            </>
          ) : (
            <ActionForm action={setPassword} reset className="space-y-3">
              <p className="text-[12.5px]">Your account has no password yet. Choose one to sign in with your email.</p>
              <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
              <Field label="Confirm password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
              <Submit className="btn-primary">Set password</Submit>
            </ActionForm>
          )}
        </Card>

        {spaces.length > 0 && (
          <Card title="Your panel" icon={<Globe />}>
            <ul className="space-y-2 text-[12.5px]">
              {spaces.map((w) => (
                <li key={w.slug} className="flex flex-wrap items-center gap-1.5">
                  <b className="min-w-0 flex-1 truncate text-ink">{w.name}</b>
                  <Link href={`/${w.slug}`} className="btn btn-sm">Open panel</Link>
                  <Link href={`/${w.slug}/settings#domain`} className="btn btn-sm">Own domain</Link>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11.5px] text-mute">Open your panel on your own address, for example panel.yourinstitute.com, from Settings → Your own domain.</p>
          </Card>
        )}
      </div>
      {user.is_platform ? <Link href="/admin" className="btn btn-sm mt-3">Super Admin</Link> : null}
    </div>
  );
}
