import Link from "next/link";
import { LabelIcon } from "@/components/icons";
import { BadgeIndianRupee, CircleCheck, CircleAlert, ExternalLink, RefreshCw, Rocket, Unplug, UsersRound } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money, APP_URL } from "@/lib/billing";
import { campaignResults, googleScript, META_AUDIENCES, metaChoices, readAds } from "@/lib/ads";
import { metaApp } from "@/lib/meta-oauth";
import { decrypt } from "@/lib/mail";
import { SMART_SEGMENTS } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Stat, Table, Note, Upgrade } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Submit, InfoTip } from "@/components/client";
import { adsAction } from "@/app/actions/growth";

export const metadata = { title: "Ads: Meta & Google" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

const Step = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <li className="flex gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11.5px] font-bold text-brand">{i}</span><span className="min-w-0 flex-1 pt-0.5">{children}</span></li>
);

/** Facebook's "f" mark for the login buttons. */
const FacebookMark = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07" /></svg>
);

export default async function Ads({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Ads setup & ROI" points={["Connect Meta and Google Ads", "Real return per campaign", "Send purchases back to Meta"]} />;
  const tz = ctx.ws.timezone, cfg = readAds(ctx.ws.ads);
  const act = adsAction.bind(null, slug);
  const sum = await q(`SELECT source, COALESCE(SUM(amount),0) spend, COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(leads),0) leads, COUNT(DISTINCT campaign) campaigns
    FROM ad_spend WHERE workspace_id=? AND spent_on > DATE_SUB(CURDATE(), INTERVAL 30 DAY) GROUP BY source`, [ctx.ws.id]);
  const by = (src: string) => sum.find((r) => r.source === src) ?? { spend: 0, clicks: 0, leads: 0, campaigns: 0 };
  const results = await campaignResults(ctx.ws.id, tz, 30);
  const fbReady = !!(await metaApp());
  const fbLink = `/${slug}/ads/facebook`;
  // After "Continue with Facebook": list what the login can reach, so the institute only picks from a list.
  let choices: Awaited<ReturnType<typeof metaChoices>> | null = null, choiceError = "";
  if (cfg.metaPending) { try { choices = await metaChoices(decrypt(cfg.metaPending.token)); } catch (e) { choiceError = (e as Error).message; } }
  const daysLeft = cfg.meta?.via === "facebook" && cfg.meta.expires ? Math.floor((new Date(cfg.meta.expires).getTime() - Date.now()) / 86_400_000) : null;
  const hook = cfg.google ? `${APP_URL()}/api/integrations/ads/${cfg.google.token}` : "";

  return (
    <>
      <PageHeader title="Ads: Meta & Google" icon={<BadgeIndianRupee />} tone="orange" desc="Bring in your ad spend automatically, so Analytics shows what each rupee of ads returns in course sales."
        info={<><p>Connect once; spend updates by itself.</p><ul><li><b>Meta</b>: log in with Facebook once (or use a System User token); the panel reads your ad account every hour.</li><li><b>Google Ads</b>: a small script inside your Google Ads account sends cost to the panel every day. No Google approval needed.</li><li>Each campaign is matched to a course when the campaign name contains the course name, for example “NDA Foundation - Leads”.</li></ul><p>See the results in Analytics → Ads &amp; ROI.</p></>}>
        <Link href={`/${slug}/appx-analytics?tab=ads`} className="btn btn-sm">See ROI in Analytics</Link>
      </PageHeader>

      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={<BadgeIndianRupee />} tone="blue" label="Meta spend (30 days)" value={money(Number(by("meta").spend))} sub={`${n(by("meta").clicks)} clicks · ${n(by("meta").leads)} leads`} />
        <Stat icon={<BadgeIndianRupee />} tone="green" label="Google spend (30 days)" value={money(Number(by("google").spend))} sub={`${n(by("google").clicks)} clicks · ${n(by("google").leads)} conversions`} />
        <Stat icon={<BadgeIndianRupee />} tone="orange" label="Entered by hand (30 days)" value={money(Number(by("manual").spend))} />
        <Stat icon={<RefreshCw />} tone="purple" label="Campaigns tracked" value={n(Number(by("meta").campaigns) + Number(by("google").campaigns))} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Meta Ads (Facebook & Instagram)" icon={<span className="text-[11px] font-bold">f</span>}
          actions={cfg.meta ? (cfg.meta.lastError ? <Badge tone="red">needs attention</Badge> : <Badge tone="green">connected</Badge>) : <Badge tone="gray">not connected</Badge>}>
          {sp.meta_error && <p className="mb-3 flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-[12.5px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{sp.meta_error.slice(0, 200)}</p>}
          {cfg.meta ? (
            <div className="space-y-3 text-[12.5px]">
              <div className="rounded-xl bg-gray-50 p-3">
                <div className="font-semibold text-ink">{cfg.meta.name} <span className="font-normal text-mute">({cfg.meta.account}{cfg.meta.currency ? ` · ${cfg.meta.currency}` : ""})</span></div>
                <div className="mt-0.5 text-mute">Last sync: {cfg.meta.lastSync ? fmtDate(cfg.meta.lastSync, tz, true) : "never"}{cfg.meta.rows != null ? ` · ${n(cfg.meta.rows)} rows` : ""}. Refreshes every hour.</div>
                {cfg.meta.currency && cfg.meta.currency !== "INR" && <div className="mt-1 text-amber-800">This account spends in {cfg.meta.currency}; amounts are stored as they are, not converted to rupees.</div>}
              </div>
              {cfg.meta.lastError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{cfg.meta.lastError}</p>}
              {cfg.meta.via === "facebook" && !cfg.meta.expires && <p className="text-mute">Connected with Facebook. This connection does not expire.</p>}
              {daysLeft != null && (daysLeft <= 10
                ? <p className="flex gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{daysLeft < 0 ? "Your Facebook login has expired." : `Your Facebook login expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}.`} Press Reconnect with Facebook to keep spend syncing.</p>
                : <p className="text-mute">Connected with Facebook login, valid until {fmtDate(cfg.meta.expires!, tz)}. Facebook asks you to log in again every 60 days; we remind you here.</p>)}
              <div className="flex flex-wrap gap-2">
                <Link href={`/${slug}/meta-ads`} className="btn-primary btn-sm"><Rocket className="h-3.5 w-3.5" />Meta Ads report</Link>
                <ActionButton action={act} fields={{ intent: "meta_sync" }} className="btn btn-sm"><RefreshCw className="h-3.5 w-3.5" />Sync now</ActionButton>
                {fbReady && <a href={fbLink} className="btn btn-sm"><FacebookMark />Reconnect with Facebook</a>}
                <ActionButton action={act} fields={{ intent: "meta_disconnect" }} className="btn btn-sm" confirm="Disconnect Meta? Imported spend stays."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>
              </div>
            </div>
          ) : cfg.metaPending ? (
            <div className="space-y-3 text-[12.5px]">
              <p className="flex items-center gap-1.5 font-semibold text-emerald-700"><CircleCheck className="h-4 w-4" />Logged in with Facebook. Now choose what to connect.</p>
              {choiceError || !choices?.accounts.length ? (
                <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span>{choiceError ? `Facebook said: ${choiceError}` : "This Facebook login has no ad accounts. Log in with the profile that runs your ads, or ask the account owner to add you in Business settings."}{choices?.notes.length ? <span className="mt-1 block text-[11.5px] text-red-700/80">{choices.notes.join(" · ").slice(0, 600)}</span> : null}</span></p>
              ) : (
                <ActionForm action={act} className="space-y-2.5">
                  <input type="hidden" name="intent" value="meta_pick" />
                  <label className="block"><span className="label"><LabelIcon text="Ad account" />Ad account</span>
                    <select name="account" className="input" defaultValue={choices.accounts.find((x) => x.active)?.id}>{choices.accounts.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.id.slice(4)}{x.currency ? ` · ${x.currency}` : ""}){x.active ? "" : " · not active"}</option>)}</select></label>
                  <label className="block"><span className="label"><LabelIcon text="Pixel" />Pixel (dataset) <Note title="Pixel">With a Pixel, purchases from your app go to Meta so it finds more buyers like them.</Note></span>
                    <select name="pixel" className="input" defaultValue={choices.pixels[0]?.id ?? ""}><option value="">No Pixel, only read spend</option>{choices.pixels.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.account})</option>)}</select></label>
                  <Submit>Connect</Submit>
                </ActionForm>
              )}
              <div className="flex flex-wrap gap-2">
                <a href={fbLink} className="btn btn-sm"><FacebookMark />Log in again</a>
                <ActionButton action={act} fields={{ intent: "meta_cancel" }} className="btn btn-sm">Cancel</ActionButton>
              </div>
            </div>
          ) : fbReady ? (
            <div className="space-y-3 text-[12.5px]">
              <p>Log in with the Facebook profile that runs your ads and press <b>Continue</b>. Then pick your ad account and Pixel from a list. That&apos;s all.</p>
              <a href={fbLink} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#166FE5] sm:w-auto"><FacebookMark className="h-5 w-5" />Continue with Facebook</a>
              <ul className="space-y-1 text-mute">
                <li className="flex gap-1.5"><CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />Spend for the last 30 days comes in straight away, then every hour.</li>
                <li className="flex gap-1.5"><CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />We read your ads and send purchases to your Pixel. We never change your campaigns or budgets.</li>
              </ul>
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer font-semibold text-ink">Advanced: connect with a System User token instead</summary>
                <p className="mb-2 mt-2 text-mute">A token never expires, so you don&apos;t need to log in again every 60 days. It takes about 5 minutes in Business settings.</p>
              <ol className="space-y-2 text-[12.5px]">
                <Step i={1}>Open <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brand underline">Business settings → System users <ExternalLink className="h-3 w-3" /></a> and add a system user (role: Employee is enough).</Step>
                <Step i={2}>Press <b>Assign assets</b>: your <b>Ad account</b> with <b>Manage campaigns</b>, and your <b>Pixel / Dataset</b> (Data sources → Datasets) with <b>Manage</b>.</Step>
                <Step i={3}>Press <b>Generate new token</b>, choose any app, tick <b>ads_read</b> and <b>ads_management</b>, set expiry to <b>Never</b>, and copy the token.</Step>
                <Step i={4}>Copy your ad account ID from <a href="https://adsmanager.facebook.com" target="_blank" rel="noreferrer" className="text-brand underline">Ads Manager</a> (the number in the top account menu, or after <code>act=</code> in the address bar).</Step>
                <Step i={5}>Paste both below and press Connect. The last 30 days come in straight away.</Step>
              </ol>
              <ActionForm action={act} className="mt-3 space-y-2.5">
                <input type="hidden" name="intent" value="meta_connect" />
                <label className="block"><span className="label"><LabelIcon text="Ad account ID" />Ad account ID</span><input name="account" required placeholder="act_1234567890 or 1234567890" className="input" autoComplete="off" /></label>
                <label className="block"><span className="label"><LabelIcon text="System User access token" />System User access token <InfoTip title="System User access token">Stored encrypted and never shown again. Used only to read results, send sales events and update audiences.</InfoTip></span><input name="token" required type="password" placeholder="EAAG…" className="input" autoComplete="off" /></label>
                <Submit>Connect Meta</Submit>
              </ActionForm>
              </details>
            </div>
          ) : (
            <>
              {ctx.user.is_platform ? <p className="mb-3 rounded-lg bg-indigo-50 px-2.5 py-2 text-[12.5px] text-indigo-900">Want one-click <b>Continue with Facebook</b> instead of a token? Set it up once in <Link href="/admin/settings" className="underline">Super Admin → Site settings</Link>.</p> : null}
              <ol className="space-y-2 text-[12.5px]">
                <Step i={1}>Open <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brand underline">Business settings → System users <ExternalLink className="h-3 w-3" /></a> and add a system user (role: Employee is enough).</Step>
                <Step i={2}>Press <b>Assign assets</b>: your <b>Ad account</b> with <b>Manage campaigns</b>, and your <b>Pixel / Dataset</b> (Data sources → Datasets) with <b>Manage</b>.</Step>
                <Step i={3}>Press <b>Generate new token</b>, choose any app, tick <b>ads_read</b> and <b>ads_management</b>, set expiry to <b>Never</b>, and copy the token.</Step>
                <Step i={4}>Copy your ad account ID from <a href="https://adsmanager.facebook.com" target="_blank" rel="noreferrer" className="text-brand underline">Ads Manager</a> (the number in the top account menu, or after <code>act=</code> in the address bar).</Step>
                <Step i={5}>Paste both below and press Connect. The last 30 days come in straight away.</Step>
              </ol>
              <ActionForm action={act} className="mt-3 space-y-2.5">
                <input type="hidden" name="intent" value="meta_connect" />
                <label className="block"><span className="label"><LabelIcon text="Ad account ID" />Ad account ID</span><input name="account" required placeholder="act_1234567890 or 1234567890" className="input" autoComplete="off" /></label>
                <label className="block"><span className="label"><LabelIcon text="System User access token" />System User access token <InfoTip title="System User access token">Stored encrypted and never shown again. Used only to read results, send sales events and update audiences.</InfoTip></span><input name="token" required type="password" placeholder="EAAG…" className="input" autoComplete="off" /></label>
                <Submit>Connect Meta</Submit>
              </ActionForm>
            </>
          )}
        </Card>

        <Card title="Google Ads" icon={<span className="text-[11px] font-bold">G</span>}
          actions={cfg.google?.lastSync ? <Badge tone="green">receiving</Badge> : cfg.google ? <Badge tone="orange">waiting for first run</Badge> : <Badge tone="gray">not connected</Badge>}>
          {!cfg.google ? (
            <div className="space-y-3 text-[12.5px]">
              <p>Google needs no token here: you add a small script to your Google Ads account and it sends cost per campaign every day. Press the button to create your private script.</p>
              <ActionButton action={act} fields={{ intent: "google_link" }} className="btn-primary btn-sm">Create my Google Ads script</ActionButton>
            </div>
          ) : (
            <div className="space-y-3 text-[12.5px]">
              {cfg.google.lastSync && <div className="rounded-xl bg-gray-50 p-3"><div className="flex items-center gap-1.5 font-semibold text-ink"><CircleCheck className="h-4 w-4 text-emerald-600" />Last received {fmtDate(cfg.google.lastSync, tz, true)}</div><div className="text-mute">{n(cfg.google.rows)} rows{cfg.google.account ? ` · account ${cfg.google.account}` : ""}{cfg.google.currency ? ` · ${cfg.google.currency}` : ""}</div></div>}
              <ol className="space-y-2">
                <Step i={1}>In <a href="https://ads.google.com" target="_blank" rel="noreferrer" className="text-brand underline">Google Ads</a>, open <b>Tools → Bulk actions → Scripts</b> and press <b>+</b> (New script).</Step>
                <Step i={2}>Delete what is there, paste the script below, and name it “Marketing panel sync”.</Step>
                <Step i={3}>Press <b>Authorize</b>, then <b>Preview</b>. The log should say “Panel replied 200”.</Step>
                <Step i={4}>Press <b>Save</b>, then set <b>Frequency: Daily</b>. Done: cost arrives every morning.</Step>
              </ol>
              <div className="relative">
                <pre className="max-h-64 overflow-auto rounded-xl bg-gray-900 p-3 pt-11 text-[11px] leading-relaxed text-gray-100">{googleScript(hook)}</pre>
                <div className="absolute right-2 top-2 flex items-center gap-1.5"><Note title="Keep it private">The link inside the script is private to your institute. If it leaks, disconnect and create a new one.</Note><CopyButton text={googleScript(hook)} label="Copy script" /></div>
              </div>
              <ActionButton action={act} fields={{ intent: "google_disconnect" }} className="btn btn-sm" confirm="Remove the Google Ads link? The current script will stop working."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>
            </div>
          )}
        </Card>
      </div>

      {cfg.meta && (
        <Card title="Boost Meta results" icon={<Rocket />} className="mt-3"
          info={<><p><b>Send sales to Meta</b> (Conversions API): every purchase, signup, demo and cancelled payment from your app is sent to your Pixel, so Meta learns who actually buys and finds more people like them. Optimise your campaigns for “Purchase”.</p><p><b>Audiences</b>: panel audiences are copied to Meta every day as Custom Audiences (hashed email and phone, never in plain text). Use them to retarget students who have not paid, to exclude buyers, and as a base for lookalike audiences.</p></>}>
          <ActionForm action={act} className="space-y-3">
            <input type="hidden" name="intent" value="meta_boost" />
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-line p-3">
                <Check toggle name="capi" value="1" defaultChecked={cfg.meta.capi} label={<b className="text-ink">Send purchases and leads to Meta</b>} />
                <label className="block"><span className="label"><LabelIcon text="Pixel (dataset) ID" />Pixel (dataset) ID <InfoTip title="Pixel (dataset) ID">Events Manager → Data sources → your pixel → the ID under its name.</InfoTip></span><input name="pixel" defaultValue={cfg.meta.pixel ?? ""} placeholder="1234567890123456" inputMode="numeric" className="input" /></label>
                <p className="text-[12px] text-mute">{cfg.meta.capiSent ? `${n(cfg.meta.capiSent)} events sent${cfg.meta.capiLast ? `, last ${fmtDate(cfg.meta.capiLast, tz, true)}` : ""}.` : "No events sent yet."}</p>
                {cfg.meta.capiError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-[12px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{cfg.meta.capiError}</p>}
              </div>
              <div className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink"><UsersRound className="h-4 w-4 text-brand" />Copy these audiences to Meta daily</div>
                {Object.entries(META_AUDIENCES).map(([k, use]) => {
                  const a = cfg.meta?.aud?.[k];
                  return (
                    <div key={k} className="flex items-start justify-between gap-2">
                      <Check name={`aud:${k}`} value="1" defaultChecked={cfg.meta?.sync?.includes(k)} label={<><b className="text-ink">{SMART_SEGMENTS[k]?.label}</b><span className="block text-[11.5px] text-mute">{use}</span></>} />
                      {a && <span className="shrink-0 text-right text-[11px]">{a.error ? <Badge tone="red">failed</Badge> : <Badge tone="green">{n(a.count)} people</Badge>}</span>}
                    </div>
                  );
                })}
                {cfg.meta.audSync && <p className="text-[11.5px] text-mute">Last copied {fmtDate(cfg.meta.audSync, tz, true)}. Students who unsubscribed are left out.</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2"><Submit>Save</Submit></div>
          </ActionForm>
          {cfg.meta.sync?.length ? <div className="mt-2"><ActionButton action={act} fields={{ intent: "meta_audiences" }} className="btn btn-sm"><RefreshCw className="h-3.5 w-3.5" />Sync audiences now</ActionButton></div> : null}
        </Card>
      )}

      {(() => {
        const t = results.reduce((a, r) => ({ spend: a.spend + r.spend, claimed: a.claimed + r.claimed, app: a.app + r.appSales, rev: a.rev + r.appRevenue, tag: a.tag + r.tagBuyers }), { spend: 0, claimed: 0, app: 0, rev: 0, tag: 0 });
        const missed = Math.round(t.app - t.claimed);
        return (
          <Card title="What your ads really sold (30 days)" icon={<BadgeIndianRupee />} pad={false} className="mt-3"
            sub="Meta's own count next to the sales your app recorded"
            info={<><p>Meta misses many sales: iPhone privacy, ad blockers, and students who see the ad and buy later inside the app. This table puts the sales your app <b>really</b> recorded next to what Meta claims.</p><ul><li><b>Meta says</b>: purchases Meta reports for the campaign.</li><li><b>App recorded</b>: sales of the campaign&apos;s course on the days the ad ran (or the day after), split between campaigns by spend. It also counts students who would have bought anyway, so treat it as the upper limit.</li><li><b>Tracked exactly</b>: students who came through a link tagged with the campaign name and then bought. This is the most accurate number.</li><li>The course comes from the campaign name, so put the course name in each campaign&apos;s name. A campaign without a course name counts as promoting the whole app and gets the sales no course campaign claimed.</li></ul></>}>
            {results.length === 0 ? <Empty title="No ad campaigns synced yet" desc="Connect Meta or Google above. Sales from your app are matched to campaigns automatically." /> : (
              <>
                <div className="grid grid-cols-2 gap-3 border-b border-line p-3 md:grid-cols-5">
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Spend" />Spend</div><div className="text-[17px] font-bold text-ink">{money(t.spend)}</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Meta says" />Meta says</div><div className="text-[17px] font-bold text-ink">{n(t.claimed)} sales</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="App recorded" />App recorded</div><div className="text-[17px] font-bold text-emerald-700">{n(Math.round(t.app))} sales · {money(Math.round(t.rev))}</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Real cost per sale" />Real cost per sale</div><div className="text-[17px] font-bold text-ink">{t.app >= 1 ? money(Math.round(t.spend / t.app)) : "—"}</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Real return" />Real return</div><div className="text-[17px] font-bold text-ink">{t.spend ? `${(t.rev / t.spend).toFixed(1)}×` : "—"}</div></div>
                </div>
                {missed > 0 && t.claimed >= 0 && <p className="mx-3 mt-3 flex gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[12.5px] text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />Meta reported {n(t.claimed)} sales, but your app recorded about {n(Math.round(t.app))} while these ads ran. Judge campaigns by the App recorded column, not Meta&apos;s count.</p>}
                <Table head={["Campaign", "Platform", "Course", "Spend", "Clicks", "Leads", "Meta says", "App recorded", "Tracked exactly", "Cost per sale", "Return"]}>
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td className="max-w-[240px] truncate font-semibold text-ink" title={r.campaign}>{r.campaign || "—"}</td>
                      <td><Badge tone={r.platform === "Meta" ? "blue" : "green"}>{r.platform}</Badge></td>
                      <td className="max-w-[180px] truncate">{r.course || <span className="text-mute" title="No course name in the campaign, so it counts as promoting the whole app">Whole app</span>}</td>
                      <td className="tabular-nums font-semibold text-ink">{money(r.spend)}</td><td className="tabular-nums">{n(r.clicks)}</td><td className="tabular-nums">{n(r.leads)}</td>
                      <td className="tabular-nums">{r.platform === "Meta" ? <>{n(r.claimed)}{r.claimedValue ? <span className="text-mute"> · {money(r.claimedValue)}</span> : null}</> : "—"}</td>
                      <td className="tabular-nums font-semibold text-emerald-700">{n(Math.round(r.appSales))} · {money(Math.round(r.appRevenue))}</td>
                      <td className="tabular-nums">{r.tagLeads ? <>{n(r.tagBuyers)} of {n(r.tagLeads)} · {money(r.tagRevenue)}</> : <span className="text-mute">no tagged link</span>}</td>
                      <td className="tabular-nums">{r.appSales >= 1 ? money(Math.round(r.spend / r.appSales)) : "—"}</td>
                      <td className="tabular-nums">{r.spend && r.appRevenue ? `${(r.appRevenue / r.spend).toFixed(1)}×` : "—"}</td>
                    </tr>
                  ))}
                </Table>
              </>
            )}
          </Card>
        );
      })()}

      <Card title="Track every sale exactly" icon={<CircleCheck />} className="mt-3">
        <ol className="space-y-2 text-[12.5px]">
          <Step i={1}>Name each campaign with its course, for example <b>Navy MR Foundation Batch - Nov</b>. Spend and sales then match to that course on their own.</Step>
          <Step i={2}>In Ads Manager, open each ad → <b>Tracking</b> → <b>URL parameters</b> and paste:
            <div className="mt-1 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5"><code className="min-w-0 flex-1 truncate text-[11.5px]">{"utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}"}</code><CopyButton text="utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}" label="Copy" /></div>
            Students who open the ad then carry the campaign name, and the &ldquo;Tracked exactly&rdquo; column counts who bought. This works when the ad opens one of your panel&apos;s landing pages.</Step>
          <Step i={3}>Turn on the Pixel above. Every purchase in your app goes to Meta through the Conversions API, so Meta counts more sales and finds more buyers like them.</Step>
        </ol>
      </Card>
    </>
  );
}
