import Link from "next/link";
import { Globe, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { requireUser, myWorkspaces } from "@/lib/auth";
import { one } from "@/lib/db";
import { Card, Field, Note, PRODUCT } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { changePassword, twoFactorDisable, twoFactorEnable } from "@/app/actions/auth";
import { ensureTotpSecret } from "@/lib/tokens";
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
  const twoStep = !!user.totp_enabled, secret = twoStep ? "" : (await ensureTotpSecret(user.id)).secret;
  const uri = `otpauth://totp/${encodeURIComponent(PRODUCT)}:${encodeURIComponent(user.email)}?secret=${secret}&issuer=${encodeURIComponent(PRODUCT)}`;
  const to = pending ? String(JSON.parse(pending.data || "{}").to ?? "") : "";
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 py-8">
      <h1 className="flex items-center justify-center gap-2.5 text-[20px] font-bold sm:justify-start"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-sm"><UserRound className="h-[18px] w-[18px]" strokeWidth={2.3} /></span>My account</h1>
      <p className="mb-4 text-center text-[13px] text-mute sm:text-left">{user.name ? `${user.name} · ` : ""}{user.email}</p>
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

        <Card title="Two-step sign-in" icon={<ShieldCheck />}>
          {twoStep ? (
            <ActionForm action={twoFactorDisable} reset className="space-y-3">
              <p className="text-[12.5px]"><b className="text-ink">On.</b> Signing in asks for a 6-digit code from your authenticator app.</p>
              <Field label="Current 6-digit code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required />
              <Submit className="btn">Turn off</Submit>
            </ActionForm>
          ) : (
            <ActionForm action={twoFactorEnable} reset className="space-y-3">
              <p className="text-[12.5px]">Optional. Adds a code from Google Authenticator, Authy or 1Password after your password. Add this account once, then enter the code it shows.</p>
              <p className="text-[12.5px]"><a href={uri} className="font-semibold text-brand underline">Open in authenticator app</a>, or choose “enter a setup key” (time based):</p>
              <code className="block select-all break-all rounded bg-gray-50 p-2 text-[13px] font-semibold tracking-wider text-ink">{secret.match(/.{1,4}/g)?.join(" ")}</code>
              <Field label="6-digit code from the app" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required />
              <Submit className="btn-primary">Turn on</Submit>
            </ActionForm>
          )}
        </Card>

        {spaces.length > 0 && (
          <Card title="Your panel" icon={<Globe />} className="md:col-span-2">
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
    </div>
  );
}
