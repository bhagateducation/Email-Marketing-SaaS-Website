import Link from "next/link";
import { LabelIcon } from "@/components/icons";
import { LayoutTemplate, PartyPopper, Rocket as RocketIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { Tick } from "@/components/tick";
import { wsPage } from "@/lib/auth";
import { one } from "@/lib/db";
import { ROLES, TIMEZONES } from "@/lib/perm";
import { Card, Field, PageHeader, Select, cx } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { inviteMember, onboardingStep, saveSender, saveSettings } from "@/app/actions/account";

export const metadata = { title: "Set up your workspace" };
const STEPS = ["Branding", "Team", "Email sender", "First landing page", "First workflow"];

export default async function Onboarding({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand, sender } = ctx;
  if (ctx.access === "blocked") redirect(`/${slug}/billing`);
  // Steps: 0 branding, 1 team, 2 sender, 3 page, 4-5 workflow, 6 done
  const step = ws.onboarding_step >= 6 ? 5 : Math.min(4, ws.onboarding_step >= 4 ? 4 : ws.onboarding_step);
  const made = Number((await searchParams).page) || 0;
  const page = made ? await one("SELECT id, title FROM pages WHERE id=? AND workspace_id=?", [made, ws.id]) : null;
  const next = onboardingStep.bind(null, slug);
  const Skip = ({ to, label = "Skip for now" }: { to: number; label?: string }) => <ActionButton action={next} fields={{ to }} className="btn">{label}</ActionButton>;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader icon={<RocketIcon />} tone="purple" title="Set up your workspace" desc="Five short steps. You can change everything later in Settings." />
      <ol className="mb-3 flex gap-1.5 overflow-x-auto" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cx("chip h-7 shrink-0 px-2.5", i < step ? "bg-emerald-50 text-emerald-700" : i === step ? "bg-ink text-white" : "border border-line bg-white text-mute")}>
            {i < step ? <Tick className="h-3.5 w-3.5" /> : <span>{i + 1}</span>}{s}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <Card title="1. Branding and timezone">
          <ActionForm action={saveSettings.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Institute name" name="name" required defaultValue={ws.name} wrap="sm:col-span-2" />
            <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} />
            <label className="block"><span className="label"><LabelIcon text="Brand colour" />Brand colour</span><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line bg-white p-0.5" /></label>
            <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} wrap="sm:col-span-2" maxLength={120} />
            {/* saveSettings rewrites the whole brand, so the fields this short form does not show are passed through unchanged. */}
            {(["logo", "icon", "phone", "email", "website", "address", "about"] as const).map((k) => <input key={k} type="hidden" name={k} value={brand[k] ?? ""} />)}
            <div className="sm:col-span-2"><Submit>Save and continue</Submit></div>
          </ActionForm>
        </Card>
      )}
      {step === 1 && (
        <Card title="2. Invite your team">
          <ActionForm action={inviteMember.bind(null, slug)} reset className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
            <Field label="Colleague's email" name="email" type="email" required />
            <Select label="Role" name="role" defaultValue="admissions" options={Object.entries(ROLES).filter(([k]) => !["owner", "custom"].includes(k)).map(([k, v]) => [k, v.label] as [string, string])} />
            <Submit>Send invite</Submit>
          </ActionForm>
          <div className="mt-3 flex gap-2"><Skip to={2} label="Continue" /></div>
        </Card>
      )}
      {step === 2 && (
        <Card title="3. Email sender">
          <ActionForm action={saveSender.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Field label="From name" name="from_name" defaultValue={sender.from_name ?? ws.name} />
            <Field label="Reply-to email" name="reply_to" type="email" defaultValue={sender.reply_to ?? ctx.user.email} hint="Student replies land here." />
            <input type="hidden" name="from_email" value={sender.from_email ?? ""} /><input type="hidden" name="smtp_host" value={sender.smtp_host ?? ""} /><input type="hidden" name="smtp_user" value={sender.smtp_user ?? ""} /><input type="hidden" name="smtp_port" value={sender.smtp_port ?? 465} />
            <div className="flex gap-2 sm:col-span-2"><Submit>Save and continue</Submit></div>
          </ActionForm>
          <div className="mt-2"><Skip to={3} /></div>
        </Card>
      )}
      {step === 3 && (
        <Card title="4. Your first landing page" icon={<LayoutTemplate />}>
          <ActionForm action={next} className="grid gap-3 sm:grid-cols-[1fr_160px] sm:items-end">
            <input type="hidden" name="intent" value="page" />
            <Field label="A course you offer" name="course" required maxLength={160} placeholder="NDA Foundation" />
            <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={0} />
            <div className="sm:col-span-2"><Submit>Create course and draft page</Submit></div>
          </ActionForm>
          <div className="mt-2"><Skip to={4} /></div>
        </Card>
      )}
      {step === 4 && (
        <Card title="5. Your first workflow">
          {page && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800">Draft page “{page.title}” created. <Link className="font-semibold underline" href={`/${slug}/pages/${page.id}`}>Edit and publish it</Link> after setup.</p>}
          <p className="text-[13px]">Turn on <b className="text-ink">Enquiry follow-up</b>: a thank-you email straight away, a nudge after 2 days and a last note 4 days later. It stops automatically when the student enrolls. You can edit every email under Automations.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton action={next} fields={{ intent: "workflow" }} className="btn-primary">Turn it on and finish</ActionButton>
            <Skip to={6} label="Finish without it" />
          </div>
        </Card>
      )}
      {step === 5 && (
        <Card title="Setup complete" icon={<PartyPopper />}><p className="text-[13px]">Your workspace is ready.</p><Link href={`/${slug}`} className="btn-primary mt-3">Go to dashboard</Link></Card>
      )}
    </div>
  );
}
