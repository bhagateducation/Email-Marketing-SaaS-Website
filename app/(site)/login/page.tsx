import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeIndianRupee, ChartPie, Flame, Lock, Mail, Megaphone, ShieldCheck, Workflow } from "lucide-react";
import { Field } from "@/components/ui";
import { ActionForm, Notice, Submit } from "@/components/client";
import { login } from "@/app/actions/auth";
import { currentUser } from "@/lib/auth";
import { platformBrand, pj } from "@/lib/db";
import { hostWorkspace } from "@/lib/host";

export const metadata = { title: "Sign in" };

const POINTS: [typeof ChartPie, string, string, string][] = [
  [ChartPie, "from-violet-500 to-purple-600", "Live app analytics", "Sales, signups and tests from your app, as they happen."],
  [Flame, "from-rose-500 to-red-600", "Who to call today", "Every student scored, hottest unpaid ones first."],
  [Workflow, "from-emerald-500 to-teal-600", "Automatic follow-ups", "Welcome, demo, payment recovery and renewal emails."],
  [Megaphone, "from-amber-500 to-orange-600", "Real ad returns", "Meta and Google spend next to the sales they brought."],
];

export default async function Login({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await currentUser()) redirect("/app");
  const sp = await searchParams;
  // On an institute's own domain the page carries the institute's name and logo.
  const [ws, brand] = await Promise.all([hostWorkspace(), platformBrand()]);
  const name = ws ? String(ws.name) : brand.name;
  const logo = ws ? pj<{ logo?: string }>(ws.brand, {}).logo : brand.logo;
  return (
    <div className="mx-auto grid w-full max-w-[1040px] items-stretch gap-6 px-4 py-8 lg:grid-cols-[1.05fr_1fr] lg:py-14">
      {/* Left: what the panel does */}
      <section className="relative hidden overflow-hidden rounded-[28px] bg-gradient-to-br from-indigo-600 via-violet-600 to-pink-500 p-8 text-white shadow-2xl lg:block">
        <span className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-white/10" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[12px] font-semibold backdrop-blur"><ShieldCheck className="h-3.5 w-3.5" />Admissions &amp; marketing panel</span>
          <h2 className="mt-4 text-[28px] font-bold leading-tight tracking-tight">Every student, sale and campaign in one place.</h2>
          <p className="mt-2 max-w-[400px] text-[14px] text-white/85">Sign in to see today&apos;s sales, follow up hot students and run the emails and ads that bring the next batch.</p>
          <ul className="mt-6 space-y-3">
            {POINTS.map(([Icon, tone, title, text]) => (
              <li key={title} className="flex items-start gap-3 rounded-2xl bg-white/10 p-3 backdrop-blur">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tone} shadow-md`}><Icon className="h-[18px] w-[18px]" /></span>
                <span><span className="block text-[13.5px] font-semibold">{title}</span><span className="block text-[12.5px] text-white/80">{text}</span></span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex items-center gap-3 rounded-2xl bg-white p-3 text-ink shadow-xl">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><BadgeIndianRupee className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block text-[11.5px] text-mute">Sales today</span><span className="block text-[18px] font-bold leading-tight">Live from your app</span></span>
            <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">● Live</span>
          </div>
        </div>
      </section>

      {/* Right: sign in */}
      <section className="flex flex-col justify-center">
        <div className="card mx-auto w-full max-w-[420px] p-6 shadow-xl sm:p-7">
          <div className="flex items-center gap-3">
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} alt="" className="h-11 w-11 max-w-none object-contain" />
              : <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-[18px] font-bold text-white shadow-md">{name.slice(0, 1).toUpperCase()}</span>}
            <div className="min-w-0"><div className="truncate text-[13px] font-semibold text-mute">{name}</div><h1 className="text-[22px] font-bold leading-tight tracking-tight">Welcome back</h1></div>
          </div>
          <p className="mt-2 text-[13px] text-mute">Sign in with your work email to open your panel.</p>
          <div className="mt-3"><Notice r={sp.reset ? { ok: "Password updated. Sign in with your new password." } : undefined} /></div>
          <ActionForm action={login} className="mt-3 space-y-3.5">
            <Field label="Email" name="email" type="email" required autoComplete="email" placeholder="you@institute.com" />
            <Field label="Password" name="password" type="password" required autoComplete="current-password" placeholder="Your password" />
            <div className="flex justify-end text-[12.5px]"><Link href="/forgot" className="font-semibold text-brand">Forgot password?</Link></div>
            <Submit className="btn-primary btn-lg w-full">Sign in</Submit>
          </ActionForm>
          <div className="mt-5 grid grid-cols-2 gap-2 text-[11.5px] text-mute">
            <span className="flex items-center gap-1.5 rounded-xl bg-gray-50 px-2.5 py-2"><Lock className="h-3.5 w-3.5 text-emerald-600" />Encrypted connection</span>
            <span className="flex items-center gap-1.5 rounded-xl bg-gray-50 px-2.5 py-2"><Mail className="h-3.5 w-3.5 text-indigo-600" />Email code for admins</span>
          </div>
        </div>
        {!ws && <p className="mt-4 text-center text-[13px]">New here? <Link href="/signup" className="font-semibold text-brand">Create a workspace</Link></p>}
      </section>
    </div>
  );
}
