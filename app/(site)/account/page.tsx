import Link from "next/link";
import { requireUser, myWorkspaces } from "@/lib/auth";
import { AuthCard } from "@/components/site";
import { Field, Note } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { changePassword } from "@/app/actions/auth";

export const metadata = { title: "My account", robots: { index: false } };

export default async function Account() {
  const user = await requireUser();
  const spaces = await myWorkspaces(user.id);
  return (
    <AuthCard title="My account" desc={`${user.name ? `${user.name} · ` : ""}${user.email}`}>
      <h2 className="mb-2 text-[14px]">Change password</h2>
      <ActionForm action={changePassword} reset className="space-y-3">
        <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
        <Field label="New password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
        <Field label="Confirm new password" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
        <div className="flex items-center gap-2"><Submit className="btn-primary btn-lg flex-1">Change password</Submit><Note title="Change password">Other devices are signed out and you get an email confirming the change.</Note></div>
      </ActionForm>
      <Link href="/forgot" className="mt-2 inline-block text-[12px] font-semibold text-brand">Forgot your current password?</Link>
      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
        {spaces.map((w) => <Link key={w.slug} href={`/w/${w.slug}`} className="btn btn-sm">Back to {w.name}</Link>)}
        {user.is_platform ? <Link href="/admin" className="btn btn-sm">Super Admin</Link> : null}
      </div>
    </AuthCard>
  );
}
