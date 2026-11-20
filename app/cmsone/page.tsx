import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { hostWorkspace } from "@/lib/host";
import { ShieldCheck } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { Field } from "@/components/ui";
import { ActionForm, Notice, Submit } from "@/components/client";
import { ownerLogin } from "@/app/actions/auth";

// Owner (Super Admin) sign-in. Clients sign in at /login; owner accounts are refused there.
export const metadata = { title: "Owner sign in", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function OwnerLogin({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await hostWorkspace()) notFound(); // never on an institute's own domain
  const u = await currentUser();
  if (u?.is_platform) redirect(u.mfa_ok ? "/admin" : "/admin/mfa");
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10">
      <div className="card w-full max-w-[380px] p-6 shadow-xl">
        <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:gap-3 sm:text-left">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ink text-white"><ShieldCheck className="h-5 w-5" /></span>
          <div><div className="text-[12px] font-semibold text-mute">Owner panel</div><h1 className="text-[20px] font-bold leading-tight">Sign in</h1></div>
        </div>
        <p className="mt-2 text-center text-[12.5px] text-mute sm:text-left">For the platform owner and staff only. After your password you confirm with a code from your email or authenticator app.</p>
        <div className="mt-3"><Notice r={sp.reset ? { ok: "Password updated. Sign in with your new password." } : undefined} /></div>
        <ActionForm action={ownerLogin} className="mt-3 space-y-3.5">
          <Field label="Email" name="email" type="email" required autoComplete="username" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <Submit className="btn-primary btn-lg w-full">Continue</Submit>
        </ActionForm>
        <div className="mt-3 text-right text-[12px]"><Link href="/forgot" className="font-semibold text-brand">Forgot password?</Link></div>
      </div>
    </main>
  );
}
