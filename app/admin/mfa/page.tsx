import { notFound, redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ensureTotpSecret } from "@/lib/tokens";
import { AuthCard } from "@/components/site";
import { Field, PRODUCT } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { logout, mfaVerify } from "@/app/actions/auth";

export const metadata = { title: "Two-step verification" };

export default async function Mfa() {
  const user = await requireUser();
  if (!user.is_platform) notFound();
  if (user.mfa_ok) redirect("/admin");
  const { secret, enabled } = await ensureTotpSecret(user.id);
  const uri = `otpauth://totp/${encodeURIComponent(PRODUCT)}:${encodeURIComponent(user.email)}?secret=${secret}&issuer=${encodeURIComponent(PRODUCT)}`;
  return (
    <AuthCard title={enabled ? "Enter your verification code" : "Set up two-step verification"} desc={enabled ? "Open your authenticator app and enter the 6-digit code." : "Platform staff accounts must use an authenticator app."}>
      {!enabled && (
        <div className="mb-4 space-y-2 rounded-lg border border-line bg-gray-50 p-3 text-[12.5px]">
          <p className="flex items-center gap-1.5 font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-emerald-600" />Add this account to Google Authenticator, Authy or 1Password</p>
          <p>On this device: <a href={uri} className="font-semibold text-brand underline">open in authenticator app</a>. On another device, choose “enter a setup key” and type:</p>
          {/* shortcut: setup key shown as text, no QR image; add a QR renderer if staff ask for scanning */}
          <code className="block select-all break-all rounded bg-white p-2 text-[13px] font-semibold tracking-wider text-ink">{secret.match(/.{1,4}/g)?.join(" ")}</code>
          <p className="text-mute">Type: time based. Then enter the 6-digit code it shows below.</p>
        </div>
      )}
      <ActionForm action={mfaVerify} className="space-y-3">
        <Field label="6-digit code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" required autoFocus maxLength={7} />
        <Submit className="btn-primary btn-lg w-full">Verify</Submit>
      </ActionForm>
      <form action={logout} className="mt-2"><button className="btn w-full">Sign out</button></form>
    </AuthCard>
  );
}
