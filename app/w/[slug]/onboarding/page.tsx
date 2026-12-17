import Link from "@/components/panel-link";
import { LabelIcon } from "@/components/icons";
import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, Building2, CalendarClock, Check as CheckIcon, FileUp, Mail, Megaphone, PartyPopper, Phone, Plug, Rocket as RocketIcon, Sparkles, Users, Webhook, Workflow } from "lucide-react";
import { redirect } from "next/navigation";
import { wsPage } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { ROLES, TIMEZONES } from "@/lib/perm";
import { KINDS } from "@/lib/kinds";
import { canSend } from "@/lib/mail";
import { integrationStatus } from "@/lib/integration-status";
import { money } from "@/lib/billing";
import { Area, Badge, Card, Check, Field, ImagePick, Select, cx } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { StepForm } from "@/components/setup-form";
import { FooterEditor } from "@/components/footer-editor";
import { inviteMember, onboardingStep, saveSender, saveSettings } from "@/app/actions/account";
import { saveCourse } from "@/app/actions/content";
import { addRevenuePack, addStarterTemplates, saveEmailFooter } from "@/app/actions/email";

export const metadata = { title: "Setup guide" };

// [key, title, minutes, one line shown in the list]
const STEPS = [
  ["business", "Your business", 2, "Name, logo and colour"],
  ["contact", "Contact details", 1, "Shown in your emails"],
  ["products", "What you sell", 2, "Courses, test series or products"],
  ["data", "Bring in your students", 2, "Connect your app, forms or a file"],
  ["email", "Email sending", 2, "The mailbox your emails go from"],
  ["footer", "Email footer", 1, "Links and social icons"],
  ["team", "Your team", 1, "Invite colleagues"],
  ["ads", "Ads", 1, "Optional: Meta and Google"],
  ["automate", "Automations", 1, "Follow-ups that run by themselves"],
  ["done", "All set", 0, "Check and start"],
] as const;

export default async function Onboarding({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ step?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand, sender } = ctx;
  if (ctx.access === "blocked") redirect(`/${slug}/billing`);
  const want = (await searchParams).step, at = Math.max(0, STEPS.findIndex(([k]) => k === want));
  const [key, title] = STEPS[at];
  const go = (i: number) => `/${slug}/onboarding?step=${STEPS[Math.max(0, Math.min(STEPS.length - 1, i))][0]}`;

  // What is already in place, from real data: each step shows a tick when its job is done.
  const [courses, members, tpl, wf, status, leads] = await Promise.all([
    q("SELECT name, fee FROM courses WHERE workspace_id=? ORDER BY id DESC LIMIT 12", [ws.id]),
    q("SELECT u.name, u.email, m.role, m.status FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? AND m.status IN ('active','invited') ORDER BY m.id", [ws.id]),
    one("SELECT COUNT(*) n FROM templates WHERE workspace_id=?", [ws.id]),
    one("SELECT COUNT(*) n, COALESCE(SUM(status='active'),0) active FROM workflows WHERE workspace_id=?", [ws.id]),
    integrationStatus(ws),
    one("SELECT COUNT(*) n FROM leads WHERE workspace_id=?", [ws.id]),
  ]);
  const foot = brand.mail?.foot, ownMail = !!(sender.smtp_host && sender.smtp_user && sender.smtp_pass), sent = canSend(ws as never);
  const connected = (k: string) => status.find((x) => x.key === k)?.state === "connected";
  const done: Record<string, boolean> = {
    business: !!(brand.logo || brand.icon) && !!brand.color, contact: !!(brand.phone || brand.email || brand.website), products: courses.length > 0,
    data: connected("appx") || connected("webhooks") || Number(leads?.n) > 0, email: sent, footer: !!(foot?.links?.length || foot?.socials?.length),
    team: members.length > 1, ads: connected("meta") || connected("google"), automate: Number(wf?.n) > 0 || Number(tpl?.n) > 0,
  };
  const left = STEPS.slice(at).reduce((a, [, , m]) => a + m, 0), pctDone = Math.round((at / (STEPS.length - 1)) * 100);
  const brandHidden = (keys: readonly string[]) => keys.map((k) => <input key={k} type="hidden" name={k} value={String((brand as Record<string, unknown>)[k] ?? "")} />);
  const next = go(at + 1), skip = (label = "Skip this step") => <Link href={next} className="btn">{label}</Link>;
  const Nav = ({ children }: { children?: React.ReactNode }) => (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      {at > 0 && <Link href={go(at - 1)} className="btn"><ArrowLeft className="h-3.5 w-3.5" />Back</Link>}
      <span className="ml-auto flex flex-wrap items-center gap-2">{children}{at < STEPS.length - 1 && <Link href={next} className="btn-primary">{done[key] ? "Continue" : "Continue"}<ArrowRight className="h-3.5 w-3.5" /></Link>}</span>
    </div>
  );
  const Tip = ({ children }: { children: React.ReactNode }) => <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-[12.5px] text-sky-900">{children}</p>;
  const finish = onboardingStep.bind(null, slug);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ink text-white shadow-soft"><RocketIcon className="h-[22px] w-[22px]" /></span>
          <div><h1 className="text-[18px] leading-tight tracking-tight">Set up {ws.name}</h1><p className="text-[12.5px] text-mute">Step {at + 1} of {STEPS.length}{left > 0 ? ` · about ${left} min left` : ""}. Everything can be changed later.</p></div>
        </div>
        <ActionButton action={finish} fields={{ to: 6 }} confirm="Skip the setup for now? You can open the Setup guide again from Settings." className="btn">Skip setup, I will do it later</ActionButton>
      </div>
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={pctDone} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${Math.max(4, pctDone)}%` }} /></div>

      <div className="grid items-start gap-4 lg:grid-cols-[250px_1fr]">
        <ol className="card space-y-0.5 p-2" aria-label="Setup steps">
          {STEPS.map(([k, t, m, d], i) => (
            <li key={k}>
              <Link href={go(i)} aria-current={i === at ? "step" : undefined} className={cx("flex items-center gap-2.5 rounded-xl px-2 py-2 text-[12.5px] transition", i === at ? "bg-ink text-white" : "hover:bg-gray-50")}>
                <span className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", done[k] ? "bg-emerald-600 text-white" : i === at ? "bg-white text-ink" : "bg-gray-100 text-copy")}>{done[k] ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{t}</span><span className={cx("block break-words text-[11px]", i === at ? "text-white/70" : "text-mute")}>{d}</span></span>
                {m > 0 && <span className={cx("shrink-0 text-[10.5px]", i === at ? "text-white/70" : "text-mute")}>{m} min</span>}
              </Link>
            </li>
          ))}
        </ol>

        <div className="min-w-0">
          {key === "business" && (
            <Card title={title} icon={<Building2 />} sub="This is how your business looks in the panel, on landing pages and in emails.">
              <StepForm action={saveSettings.bind(null, slug)} next={next} className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <Field label="Business name" name="name" required defaultValue={ws.name} wrap="sm:col-span-2" />
                <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} hint="Used for schedules, reminders and dates." />
                <label className="block"><span className="label"><LabelIcon text="Brand colour" />Brand colour</span><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line bg-white" /></label>
                <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} wrap="sm:col-span-2" maxLength={120} placeholder="A short line about your business" />
                <ImagePick label="Logo" name="logo" value={brand.logo} hint="Square PNG, JPG or WebP, up to 500 KB. Shown in the menu, landing pages and emails." />
                <ImagePick label="Small icon" name="icon" value={brand.icon} hint="A small square image. Shown in the browser tab and at the top left of every email." />
                {brandHidden(["phone", "email", "website", "address", "about"])}
                <div className="sm:col-span-2"><Submit>Save and continue</Submit></div>
              </StepForm>
              <Nav>{skip()}</Nav>
            </Card>
          )}

          {key === "contact" && (
            <Card title={title} icon={<Phone />} sub="Shown at the bottom of every email you send, so students can reach you.">
              <StepForm action={saveSettings.bind(null, slug)} next={next} className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} />
                <Field label="Support email" name="email" type="email" defaultValue={brand.email ?? ""} />
                <Field label="Website" name="website" type="url" defaultValue={brand.website ?? ""} placeholder="https://" wrap="sm:col-span-2" />
                <Area label="Address" name="address" defaultValue={brand.address ?? ""} rows={2} maxLength={300} wrap="sm:col-span-2" hint="Added to marketing emails. This also helps them reach the inbox instead of spam." />
                <Area label="About your business" name="about" defaultValue={brand.about ?? ""} rows={3} maxLength={600} wrap="sm:col-span-2" />
                {brandHidden(["logo", "icon", "tagline"])}<input type="hidden" name="name" value={ws.name} /><input type="hidden" name="timezone" value={ws.timezone} /><input type="hidden" name="color" value={brand.color ?? "#4f46e5"} />
                <div className="sm:col-span-2"><Submit>Save and continue</Submit></div>
              </StepForm>
              <Nav>{skip()}</Nav>
            </Card>
          )}

          {key === "products" && (
            <Card title={title} icon={<BookOpen />} sub="Add the courses, test series or products you sell. Add the main ones now; the rest can follow later.">
              {courses.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{courses.map((c) => <span key={String(c.name)} className="chip border border-line bg-white text-ink"><BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />{String(c.name)}{Number(c.fee) > 0 && <span className="text-mute">{money(Number(c.fee))}</span>}</span>)}</div>}
              <StepForm action={saveCourse.bind(null, slug)} next={go(at)} reset className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <Field label="Name" name="name" required maxLength={160} placeholder="For example Foundation Course" wrap="sm:col-span-2" />
                <Field label="Fee (₹)" name="fee" type="number" min={0} defaultValue={0} />
                <Select label="Type" name="kind" blank="Detect from the name" options={KINDS} />
                <Field label="Where students buy it" name="purchase_url" type="url" placeholder="https://" wrap="sm:col-span-2" hint="The payment or checkout link. Used in landing pages and the {{purchase_link}} email field." />
                <div className="sm:col-span-2"><Submit>{courses.length ? "Add another" : "Add product"}</Submit></div>
              </StepForm>
              <Nav>{!done[key] && skip()}</Nav>
            </Card>
          )}

          {key === "data" && (
            <Card title={title} icon={<Plug />} sub="Choose how students and sales reach the panel. You can use more than one.">
              <div className="grid gap-2.5 sm:grid-cols-3">
                {([["appx", "Appx app", "Signups, purchases and tests flow in by webhook.", Plug, `/${slug}/integrations/appx`], ["webhooks", "Any other tool", "A form builder, payment gateway, CRM or Zapier can send events.", Webhook, `/${slug}/integrations/webhooks`], ["file", "Upload a file", "Import students from a CSV or Excel sheet.", FileUp, `/${slug}/leads/import`]] as const).map(([k, l, d, I, href]) => {
                  const on = k !== "file" && connected(k);
                  return (
                    <Link key={k} href={href} className="card flex flex-col gap-2 p-3.5 transition hover:shadow-md">
                      <span className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white"><I className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1 font-semibold text-ink">{l}</span>{k !== "file" && <Badge tone={on ? "green" : "gray"}>{on ? "Connected" : "Not connected"}</Badge>}</span>
                      <span className="text-[12.5px] text-copy">{d}</span><span className="mt-auto text-[12.5px] font-semibold text-brand">Open setup</span>
                    </Link>
                  );
                })}
              </div>
              <p className="mt-3 text-[12.5px] text-mute">{Number(leads?.n) > 0 ? `You already have ${Number(leads?.n).toLocaleString("en-IN")} students in the panel.` : "No students yet."} When you are done there, come back with Settings → Setup guide.</p>
              <Nav>{!done[key] && skip()}</Nav>
            </Card>
          )}

          {key === "email" && (
            <Card title={title} icon={<Mail />} sub="Emails go out from your own mailbox, so they come from your own address and reach the inbox." actions={<Badge tone={sent ? "green" : "orange"}>{sent ? "Connected" : "Not connected"}</Badge>}>
              <Tip>Create a mailbox on your own domain first (for example <b>admissions@yourbusiness.com</b>) at your hosting or email provider, then paste its sending (SMTP) details below. On Hostinger the host is <b>smtp.hostinger.com</b> and the port <b>465</b>.</Tip>
              <StepForm action={saveSender.bind(null, slug)} next={next} className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <Field label="From name" name="from_name" defaultValue={sender.from_name ?? ws.name} maxLength={80} />
                <Field label="Reply-to email" name="reply_to" type="email" defaultValue={sender.reply_to ?? ctx.user.email} hint="Where student replies go." />
                <Field label="From email" name="from_email" type="email" defaultValue={sender.from_email ?? ""} wrap="sm:col-span-2" placeholder="admissions@yourbusiness.com" />
                <Field label="SMTP host" name="smtp_host" defaultValue={sender.smtp_host ?? ""} placeholder="smtp.hostinger.com" />
                <Field label="Port" name="smtp_port" type="number" defaultValue={sender.smtp_port ?? 465} />
                <Field label="Mailbox username" name="smtp_user" defaultValue={sender.smtp_user ?? ""} autoComplete="off" />
                <Field label="Mailbox password" name="smtp_pass" type="password" autoComplete="new-password" placeholder={sender.smtp_pass ? "Saved. Leave empty to keep" : ""} hint="Stored encrypted. Never shown again." />
                <div className="sm:col-span-2"><Submit>Save and continue</Submit></div>
              </StepForm>
              <p className="mt-2 text-[12px] text-mute">{ownMail ? "Emails go out through your mailbox." : sent ? "Emails go out through the platform mailbox for now." : "Until a mailbox is connected, emails cannot be sent. You can finish the rest of the setup first."}</p>
              <Nav>{skip()}</Nav>
            </Card>
          )}

          {key === "footer" && (
            <Card title={title} icon={<Sparkles />} sub="The bottom of every email: your links (Privacy Policy, Refund Policy, Terms) and social icons.">
              <StepForm action={saveEmailFooter.bind(null, slug)} next={next} className="space-y-3">
                <Field label="Tagline" name="tagline" defaultValue={foot?.tagline ?? brand.tagline ?? ""} maxLength={120} />
                <FooterEditor foot={foot ?? {}} />
                <Field label="Copyright line" name="copy" defaultValue={foot?.copy ?? ""} maxLength={160} placeholder="© {year} {name}. All rights reserved." hint="{year} and {name} fill in by themselves." />
                <input type="hidden" name="contact" value="1" />{brandHidden(["phone", "email", "website"])}
                <Submit>Save and continue</Submit>
              </StepForm>
              <Nav>{skip()}</Nav>
            </Card>
          )}

          {key === "team" && (
            <Card title={title} icon={<Users />} sub="Invite the people who will work with students: admissions, marketing or accounts.">
              <ul className="mb-3 divide-y divide-line/70 rounded-xl border border-line text-[12.5px]">
                {members.map((m) => <li key={String(m.email)} className="flex items-center gap-2 px-3 py-2"><span className="min-w-0 flex-1 break-words"><b className="text-ink">{String(m.name || m.email)}</b><span className="ml-2 text-mute">{String(m.email)}</span></span><Badge tone={m.status === "active" ? "green" : "orange"}>{String(m.status)}</Badge><span className="text-mute">{ROLES[String(m.role)]?.label ?? String(m.role)}</span></li>)}
              </ul>
              <StepForm action={inviteMember.bind(null, slug)} next={go(at)} reset className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
                <Field label="Colleague's email" name="email" type="email" required />
                <Select label="Role" name="role" defaultValue="admissions" options={Object.entries(ROLES).filter(([k]) => !["owner", "custom"].includes(k)).map(([k, v]) => [k, v.label] as [string, string])} />
                <Submit>Send invite</Submit>
              </StepForm>
              <Nav>{members.length <= 1 && skip("Just me for now")}</Nav>
            </Card>
          )}

          {key === "ads" && (
            <Card title={title} icon={<Megaphone />} sub="Optional. Connect your ad accounts to see spend, results and the real return of every campaign, and to pause or change budgets from here.">
              <div className="grid gap-2.5 sm:grid-cols-2">
                {([["meta", "Meta Ads", "Facebook and Instagram. Log in with Facebook once.", `/${slug}/integrations/meta`], ["google", "Google Ads", "Search, YouTube and Display. A short guided connection.", `/${slug}/integrations/google`]] as const).map(([k, l, d, href]) => (
                  <Link key={k} href={href} className="card flex flex-col gap-2 p-3.5 transition hover:shadow-md"><span className="flex items-center gap-2"><span className="flex-1 font-semibold text-ink">{l}</span><Badge tone={connected(k) ? "green" : "gray"}>{connected(k) ? "Connected" : "Not connected"}</Badge></span><span className="text-[12.5px] text-copy">{d}</span><span className="text-[12.5px] font-semibold text-brand">Open setup guide</span></Link>
                ))}
              </div>
              {ctx.access === "free" && <p className="mt-3 text-[12px] text-amber-800">Ads connections are part of the paid plans.</p>}
              <Nav>{!done[key] && skip("Not now")}</Nav>
            </Card>
          )}

          {key === "automate" && (
            <Card title={title} icon={<Workflow />} sub="Follow-ups that go out by themselves, so no enquiry is forgotten. Nothing is sent until you switch automatic emails on.">
              <div className="grid gap-2.5 sm:grid-cols-3">
                {([["Ready-made email templates", `${Number(tpl?.n)} saved`, addStarterTemplates, {}, "Add templates", Mail], ["Sales automations", `${Number(wf?.n)} workflows`, addRevenuePack, {}, "Add as drafts", CalendarClock], ["Enquiry follow-up", Number(wf?.active) > 0 ? "On" : "Off", finish, { intent: "enquiry" }, "Turn it on", Workflow]] as const).map(([l, st, action, fields, btn, I]) => (
                  <div key={l} className="card flex flex-col gap-2 p-3.5"><span className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white"><I className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1 font-semibold text-ink">{l}</span></span><span className="text-[12px] text-mute">{st}</span><ActionButton action={action as never} fields={fields as Record<string, string>} className="btn mt-auto">{btn}</ActionButton></div>
                ))}
              </div>
              <p className="mt-3 text-[12.5px] text-mute">Templates are in Hindi and English (Hinglish), in three designs each. Automations stay as drafts until you review and switch them on under Automations.</p>
              <Nav />
            </Card>
          )}

          {key === "done" && (
            <Card title="You are ready" icon={<PartyPopper />} sub="Here is where things stand. Anything not ticked can be done later from the menu.">
              <ul className="divide-y divide-line/70 rounded-xl border border-line text-[13px]">
                {STEPS.slice(0, -1).map(([k, t], i) => (
                  <li key={k} className="flex items-center gap-3 px-3 py-2.5">
                    <span className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", done[k] ? "bg-emerald-600 text-white" : "bg-gray-100 text-mute")}>{done[k] ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}</span>
                    <span className="min-w-0 flex-1 font-semibold text-ink">{t}</span>
                    {done[k] ? <Badge tone="green">Done</Badge> : <Link href={go(i)} className="btn btn-sm">Set up</Link>}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link href={go(at - 1)} className="btn"><ArrowLeft className="h-3.5 w-3.5" />Back</Link>
                <ActionForm action={finish} className="ml-auto"><input type="hidden" name="to" value="6" /><Submit className="btn-primary btn-lg">Go to my dashboard</Submit></ActionForm>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
