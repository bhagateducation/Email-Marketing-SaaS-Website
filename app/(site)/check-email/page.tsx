import Link from "next/link";
import { MailCheck } from "@/components/ico";
import { AuthCard } from "@/components/site";
import { ActionForm, Submit } from "@/components/client";
import { resendVerification } from "@/app/actions/auth";
import { DevLink } from "@/components/devlink";

export const metadata = { title: "Check your email" };
export default function CheckEmail() {
  return (
    <AuthCard title="Check your email" footer={<Link href="/login" className="font-semibold text-brand">Back to sign in</Link>}>
      <div className="flex gap-3 text-[13px]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><MailCheck className="h-4 w-4" /></span>
        <p>We sent a confirmation link to your email address. Open it to activate your account and continue to plan selection.</p>
      </div>
      <ActionForm action={resendVerification} className="mt-4 space-y-2"><Submit className="btn w-full">Send the link again</Submit></ActionForm>
      <DevLink kind="verify" />
    </AuthCard>
  );
}
