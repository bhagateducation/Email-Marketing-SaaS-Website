import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, getPlans } from "@/components/site";
import { Check, Field, Select } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { signup } from "@/app/actions/auth";
import { currentUser } from "@/lib/auth";

export const metadata = { title: "Create your workspace" };
export default async function Signup({ searchParams }: { searchParams: Promise<{ plan?: string; interval?: string }> }) {
  if (await currentUser()) redirect("/app");
  const sp = await searchParams;
  const plans = await getPlans();
  return (
    <AuthCard title="Create your workspace" desc="One account per person. You can invite your team after setup." footer={<>Already have an account? <Link href="/login" className="font-semibold text-brand">Sign in</Link></>}>
      <ActionForm action={signup} className="space-y-3">
        <Field label="Your name" name="name" required autoComplete="name" maxLength={120} />
        <Field label="Institute name" name="institute" required maxLength={120} />
        <Field label="Work email" name="email" type="email" required autoComplete="email" />
        <Field label="Password" name="password" type="password" required autoComplete="new-password" minLength={10} hint="At least 10 characters with letters and numbers." />
        {plans.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Select label="Plan" name="plan" defaultValue={sp.plan ?? plans[0].code} options={plans.map((p) => [p.code, p.name] as [string, string])} />
            <Select label="Billing" name="interval" defaultValue={["annual", "lifetime"].includes(sp.interval ?? "") ? sp.interval : "monthly"} options={[["monthly", "Monthly"], ["annual", "Yearly"], ["lifetime", "Lifetime (one-time)"]]} />
          </div>
        )}
        <Check name="terms" required label="I agree to the terms of service and privacy policy." />
        <Submit className="btn-primary btn-lg w-full">Create account</Submit>
      </ActionForm>
    </AuthCard>
  );
}
