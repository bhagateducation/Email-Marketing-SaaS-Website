import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { ensureTotpSecret } from "@/lib/tokens";
import { AuthCard } from "@/components/site";
import { Field, PRODUCT } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { logout, mfaEmailStart, mfaSendEmail, mfaVerify } from "@/app/actions/auth";

export const metadata = { title: "Two-step verification" };

// Step 1 asks how to get the code (email or authenticator app); step 2 asks for the code.
export default async function Mfa({ searchParams }: { searchParams: Promise<{ via?: string }> }) {
  const user = await currentUser();
  if (!user?.is_platform) notFound();
  if (user.mfa_ok) redirect("/admin");
  const via = (await searchParams).via;
  const { secret, enabled } = await ensureTotpSecret(user.id);
  const masked = user.email.replace(/^(.).*(@.*)$/, "$1•••$2");
  const back = <Link href="/admin/mfa" className="mb-3 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />Choose another way</Link>;
  const code = (label: string) => (
    <ActionForm action={mfaVerify} className="space-y-3">
      <Field label={label} name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" required autoFocus maxLength={7} />
      <Submit className="btn-primary btn-lg w-full">Verify and continue</Submit>
    </ActionForm>
  );

  if (via === "email") return (
    <AuthCard title="Check your email" desc={`We sent a 6-digit code to ${masked}. It works once and expires in 10 minutes.`}>
      {back}{code("Code from the email")}
      <div className="mt-3 [&>form]:flex [&>form]:w-full"><ActionButton action={mfaSendEmail} className="btn w-full"><Mail className="h-4 w-4" />Send a new code</ActionButton></div>
    </AuthCard>
  );

  if (via === "app") {
    const uri = `otpauth://totp/${encodeURIComponent(PRODUCT)}:${encodeURIComponent(user.email)}?secret=${secret}&issuer=${encodeURIComponent(PRODUCT)}`;
    return (
      <AuthCard title={enabled ? "Enter the app code" : "Set up your authenticator app"} desc={enabled ? "Open Google Authenticator, Authy or 1Password and type the 6-digit code it shows." : "Add this account once, then type the 6-digit code it shows."}>
        {back}
        {!enabled && (
          <div className="mb-4 space-y-2 rounded-lg border border-line bg-gray-50 p-3 text-[12.5px]">
            <p className="flex items-center gap-1.5 font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-emerald-600" />Google Authenticator, Authy or 1Password</p>
            <p>On this device: <a href={uri} className="font-semibold text-brand underline">open in authenticator app</a>. On another device choose “enter a setup key” and type:</p>
            {/* shortcut: setup key shown as text, no QR image; add a QR renderer if staff ask for scanning */}
            <code className="block select-all break-all rounded bg-white p-2 text-[13px] font-semibold tracking-wider text-ink">{secret.match(/.{1,4}/g)?.join(" ")}</code>
            <p className="text-mute">Type: time based.</p>
          </div>
        )}
        {code("6-digit code from the app")}
      </AuthCard>
    );
  }

  return (
    <AuthCard title="How do you want your code?" desc="One more step keeps the admin panel safe. Pick where to get your 6-digit sign-in code.">
      <div className="space-y-2.5">
        <ActionForm action={mfaEmailStart}>
          <button className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3.5 text-left transition hover:border-brand hover:shadow-md">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white"><Mail className="h-5 w-5" /></span>
            <span className="min-w-0"><b className="block text-[14px] text-ink">Email me a code</b><span className="block text-[12px] text-mute">Sent to {masked}</span></span>
          </button>
        </ActionForm>
        <Link href="/admin/mfa?via=app" className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3.5 transition hover:border-brand hover:shadow-md">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><Smartphone className="h-5 w-5" /></span>
          <span className="min-w-0"><b className="block text-[14px] text-ink">Authenticator app</b><span className="block text-[12px] text-mute">{enabled ? "Google Authenticator, Authy or 1Password" : "Set it up now (takes a minute)"}</span></span>
        </Link>
      </div>
      <form action={logout} className="mt-3"><button className="btn w-full">Sign out</button></form>
    </AuthCard>
  );
}
