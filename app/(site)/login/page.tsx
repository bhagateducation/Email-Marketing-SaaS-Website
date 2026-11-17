import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionForm, Notice, Submit } from "@/components/client";
import { login } from "@/app/actions/auth";
import { currentUser } from "@/lib/auth";

export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await currentUser()) redirect("/app");
  const sp = await searchParams;
  return (
    <AuthCard title="Sign in" desc="Welcome back." footer={<>New here? <Link href="/signup" className="font-semibold text-brand">Create a workspace</Link></>}>
      <div className="mb-3"><Notice r={sp.reset ? { ok: "Password updated. Sign in with your new password." } : undefined} /></div>
      <ActionForm action={login} className="space-y-3">
        <Field label="Email" name="email" type="email" required autoComplete="email" />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
        <Submit className="btn-primary btn-lg w-full">Sign in</Submit>
        <p className="text-center text-[12.5px]"><Link href="/forgot" className="font-semibold text-brand">Forgot your password?</Link></p>
      </ActionForm>
    </AuthCard>
  );
}
