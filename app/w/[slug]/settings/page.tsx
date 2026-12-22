import { Suspense } from "react";
import Link from "@/components/panel-link";
import { wsPage } from "@/lib/auth";
import { LabelIcon } from "@/components/icons";
import { HELP } from "@/components/help";
import { Settings as SettingsIcon } from "@/components/ico";
import { TIMEZONES } from "@/lib/perm";
import { Area, Badge, Card, Check, Field, ImagePick, PageHeader, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, Submit } from "@/components/client";
import { customDomain, saveScoring, saveSettings } from "@/app/actions/account";
import { readScoring, SCORING_LIMITS, type Scoring } from "@/lib/intent";
import { domainLive, mainHost, targetIps } from "@/lib/host";
import { ChevronRight, CreditCard, Flame, Globe, HardDrive, Palette, Plug, Rocket, UsersRound } from "@/components/ico";

export const metadata = { title: "Settings" };

const SCORE_FIELDS: [keyof Scoring, string, string?][] = [
  ["video", "Video watched"], ["demo", "Demo class"], ["test", "Test given", "70% or more adds 10 extra."], ["cancelled", "Payment cancelled"], ["contact", "Contact form"],
  ["looking", "Demo, test and video together, at most", "Looking around adds no more than this, however many they open."],
  ["halfLife", "Points halve after (days)"], ["accessVideos", "Classes watched = has the course", "Different classes of one course, demos not counted. 0 turns this off."],
];

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const { ws, brand } = ctx;
  const own = String(ws.custom_domain ?? ""), verified = !!ws.domain_verified_at;
  const scoring = readScoring(ws.scoring);
  const apex = own && own.split(".").length === 2;
  return (
    <>
      <PageHeader info={HELP.settings} icon={<SettingsIcon />} tone="gray" title="Settings" desc="Your business name, branding, timezone and own domain. Email look is under Email settings; connections are under Integrations.">
        <Link href={`/${slug}/onboarding`} className="btn"><Rocket className="h-3.5 w-3.5" />Setup guide</Link>
      </PageHeader>
      {/* Two columns on wide screens: the business form beside the domain card. Inside, each field gets the width its
          content needs (a colour picker or a phone number never spans the whole card). */}
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-2.5">
        <Card title="Business and branding">
          <ActionForm action={saveSettings.bind(null, slug)} className="grid grid-cols-2 gap-x-2.5 gap-y-2.5 sm:grid-cols-6 sm:gap-x-3 sm:gap-y-3">
            <Field label="Business name" name="name" required defaultValue={ws.name} maxLength={120} wrap="col-span-2 sm:col-span-4" />
            <label className="block col-span-2 sm:col-span-2"><span className="label"><LabelIcon text="Brand colour" />Brand colour</span>
              <span className="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-1.5"><input type="color" name="color" defaultValue={brand.color ?? "#4f46e5"} aria-label="Brand colour" className="h-6 w-9 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0" /><span className="break-words text-[12px] text-mute">Buttons, links and pages</span></span>
            </label>
            <Field label="Tagline" name="tagline" defaultValue={brand.tagline ?? ""} maxLength={120} wrap="col-span-2 sm:col-span-4" hint="Shown under your name on landing pages." />
            <Select label="Timezone" name="timezone" defaultValue={ws.timezone} options={TIMEZONES.includes(ws.timezone) ? TIMEZONES : [ws.timezone, ...TIMEZONES]} hint="Used for schedules, reminders and dates." wrap="col-span-2 sm:col-span-2" />
            <ImagePick label="Logo" name="logo" value={brand.logo} wrap="col-span-1 sm:col-span-3" hint="Square PNG, JPG or WebP, up to 500 KB. Shown in the sidebar and on landing pages." />
            <ImagePick label="Browser tab icon" name="icon" value={brand.icon} wrap="col-span-1 sm:col-span-3" hint="Small square image (64 × 64 works well). Shown in the browser tab." />
            <div className="col-span-2 sm:col-span-6 mt-1 border-t border-line pt-3 text-[12.5px] font-semibold text-ink"><LabelIcon text="Institute" />Business details</div>
            <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} wrap="col-span-1 sm:col-span-2" />
            <Field label="Support email" name="email" type="email" defaultValue={brand.email ?? ""} wrap="col-span-1 sm:col-span-2" />
            <Field label="Website" name="website" type="url" defaultValue={brand.website ?? ""} placeholder="https://" wrap="col-span-2 sm:col-span-2" />
            <Area label="Address" name="address" defaultValue={brand.address ?? ""} rows={3} maxLength={300} wrap="col-span-2 sm:col-span-3" hint="Added to the footer of marketing emails, which helps them reach the inbox." />
            <Area label="About your business" name="about" defaultValue={brand.about ?? ""} rows={3} maxLength={600} wrap="col-span-2 sm:col-span-3" />
            <div className="col-span-2 sm:col-span-6"><Submit>Save</Submit></div>
          </ActionForm>
        </Card>
        <div id="score" className="scroll-mt-20"><Card title="Lead score" icon={<Flame />} info={<><p>How many points each thing a student does in your app adds to their lead score. <b>50 or more is hot</b>, 25 to 49 is warm.</p><ul><li>Points fade: after the number of days you choose, they are worth half.</li><li>A cancelled payment or contact form counts once per course, the newest one.</li><li>Demos, tests and videos count together up to the limit you set, so looking around alone does not make a student hot.</li><li>A course the student already has adds nothing.</li><li>Joining this week adds 10, and opening or clicking your emails up to 20.</li></ul></>}>
          <ActionForm action={saveScoring.bind(null, slug)} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
            {SCORE_FIELDS.map(([k, label, hint]) => <Field key={k} label={label} name={k} type="number" required min={SCORING_LIMITS[k][0]} max={SCORING_LIMITS[k][1]} defaultValue={scoring[k]} hint={hint} />)}
            <div className="col-span-full"><Submit>Save points</Submit></div>
          </ActionForm>
        </Card></div>
        </div>
        <Suspense fallback={<Card title="Your own domain"><p role="status" className="text-sm text-mute">Checking domain status…</p></Card>}>
          <DomainSettings slug={slug} own={own} verified={verified} apex={!!apex} />
        </Suspense>
        <div id="more-settings"><Card title="More settings" icon={<SettingsIcon />} className="mt-3">
          <ul className="grid gap-1.5 text-[12.5px] sm:grid-cols-2 xl:grid-cols-1">
            {([["/team", "Team & roles", "Invite people and choose what each can do", UsersRound, "team.manage"], ["/billing", "Plan & billing", "Your plan, usage and invoices", CreditCard, "billing.manage"], ["/storage", "Storage & data", "Space used, year-wise download and clean-up", HardDrive, "settings.manage"], ["/emails?tab=design", "Email design & footer", "How every email looks", Palette, "settings.manage"], ["/integrations", "Integrations", "Appx, Razorpay, email sending, AI agent", Plug, "settings.manage"]] as const).filter(([, , , , p]) => ctx.can(p)).map(([h, l, d, I]) => (
              <li key={h}><Link href={`/${slug}${h}`} className="group flex items-center gap-2.5 rounded-xl border border-line px-2.5 py-2 transition hover:border-indigo-200 hover:bg-indigo-50/50"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full ico ico-royal"><I className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{l}</span><span className="block break-words text-[11.5px] text-mute">{d}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-mute transition group-hover:translate-x-0.5" /></Link></li>
            ))}
          </ul>
        </Card></div>
      </div>
    </>
  );
}

async function DomainSettings({ slug, own, verified, apex }: { slug: string; own: string; verified: boolean; apex: boolean }) {
  const [live, ips] = await Promise.all([own && verified ? domainLive(own) : false, targetIps()]);
  return (
        <div id="domain" className="scroll-mt-20"><Card title="Your own domain" icon={<Globe />}
          actions={own ? <Badge tone={live ? "green" : verified ? "blue" : "orange"}>{live ? "live" : verified ? "DNS ok · SSL pending" : "waiting for DNS"}</Badge> : undefined}
          info={<><p>Open this panel on your business&apos;s own address, for example <b>panel.yourinstitute.com</b>, instead of {mainHost()}.</p><ul><li>Save the domain, then add the DNS record shown at your domain provider (GoDaddy, Hostinger, Cloudflare…).</li><li>Press <b>Check now</b>. When DNS is right, the secure connection (SSL) is set up for you, usually within an hour.</li><li>Logins, emails and links keep working on the main address too.</li><li>On Cloudflare, set the record to <b>DNS only</b> (grey cloud).</li></ul></>}>
          <ActionForm action={customDomain.bind(null, slug)} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="intent" value="save" />
            <Field label="Domain" name="domain" defaultValue={own} placeholder="panel.yourinstitute.com" autoComplete="off" spellCheck={false} required wrap="min-w-0 flex-1 sm:min-w-[240px]" />
            <Submit>Save domain</Submit>
          </ActionForm>
          {own && (
            <>
              <div className="mt-3 overflow-x-auto rounded-lg bg-gray-50 p-2.5 text-[12px]">
                <div className="mb-1 font-semibold text-ink">Add this DNS record for {own}</div>
                <div className="grid grid-cols-[auto_70px_1fr] gap-x-3 gap-y-1">
                  <span className="text-mute">Subdomain{!apex && " (yours)"}</span><code>CNAME</code><code className="break-all">{apex ? "panel" : own.split(".")[0]} → {mainHost()}</code>
                  <span className="text-mute">Root domain{apex && " (yours)"}</span><code>A</code><code className="break-all">@ → {ips.join(", ") || "the server IP"}</code>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <ActionButton action={customDomain.bind(null, slug)} fields={{ intent: "check" }} className="btn">Check now</ActionButton>
                {live && <a href={`https://${own}/${slug}`} target="_blank" rel="noopener" className="btn">Open https://{own}</a>}
                <ActionButton action={customDomain.bind(null, slug)} fields={{ intent: "remove" }} confirm={`Stop using ${own}?`} className="btn-danger">Remove</ActionButton>
              </div>
            </>
          )}
        </Card></div>
  );
}
