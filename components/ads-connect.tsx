import Link from "@/components/panel-link";
import { CircleAlert, ExternalLink, RefreshCw, Rocket, Target, Unplug, UsersRound } from "lucide-react";
import { googleScript, META_AUDIENCES, type AdsConfig } from "@/lib/ads";
import { SMART_SEGMENTS } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Field, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Submit } from "@/components/client";
import { Tick } from "@/components/tick";
import { GoogleAdsLogo, MetaLogo } from "@/components/brand-icons";
import { ConnectionWays, MethodPicker } from "@/components/method-picker";

const META_WAYS = [{ key: "facebook", title: "Continue with Facebook", desc: "Log in with Facebook and pick your ad account and Pixel from a list. Login renews about every 60 days." }, { key: "token", title: "System User token", desc: "A token from Meta Business Settings that never expires. Best for long-term use." }];
const GOOGLE_WAYS = [{ key: "login", title: "Continue with Google", desc: "Google login with the free Google Ads API: live report, pause, start and budget control." }, { key: "script", title: "Google Ads script", desc: "A read-only script inside Google Ads that sends your report every hour. No login." }];

// The Meta and Google Ads connection cards, shown on their pages under Integrations.
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
type Act = React.ComponentProps<typeof ActionForm>["action"];
export type Choices = { accounts: { id: string; name: string; currency?: string; active?: boolean }[]; pixels: { id: string; name: string; account: string }[]; notes: string[] } | null;

export const Step = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <li className="flex gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-[11.5px] font-bold text-white">{i}</span><span className="min-w-0 flex-1 pt-0.5">{children}</span></li>
);

/** System User token steps and form, shown on their own or under "Advanced" when Facebook login is set up. */
const TokenSetup = ({ act }: { act: React.ComponentProps<typeof ActionForm>["action"] }) => (
  <>
    <ol className="space-y-2 text-[12.5px]">
      <Step i={1}>Open <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brand underline">Business settings → System users <ExternalLink className="h-3 w-3" /></a> and add a system user (role: Employee is enough).</Step>
      <Step i={2}>Press <b>Assign assets</b>: your <b>Ad account</b> with <b>Manage campaigns</b>, and your <b>Pixel / Dataset</b> (Data sources → Datasets) with <b>Manage</b>.</Step>
      <Step i={3}>Press <b>Generate new token</b>, choose any app, tick <b>ads_read</b> and <b>ads_management</b>, set expiry to <b>Never</b>, and copy the token.</Step>
      <Step i={4}>Copy your ad account ID from <a href="https://adsmanager.facebook.com" target="_blank" rel="noreferrer" className="text-brand underline">Ads Manager</a> (the number in the top account menu, or after <code>act=</code> in the address bar).</Step>
      <Step i={5}>Paste both below and press Connect. The last 30 days come in straight away.</Step>
    </ol>
    <ActionForm action={act} className="mt-3 space-y-2.5">
      <input type="hidden" name="intent" value="meta_connect" />
      <Field label="Ad account ID" name="account" required placeholder="act_1234567890 or 1234567890" autoComplete="off" />
      <Field label="System User access token" hint="Stored encrypted and never shown again. Used only to read results, send sales events and update audiences." name="token" required type="password" placeholder="EAAG…" autoComplete="off" />
      <Submit>Connect Meta</Submit>
    </ActionForm>
  </>
);

/** Facebook's "f" mark for the login buttons. */
export const FacebookMark = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07" /></svg>
);

export function MetaCard({ cfg, act, slug, tz, error, fbReady, choices, choiceError }: { cfg: AdsConfig; act: Act; slug: string; tz: string; error?: string; fbReady: boolean; choices: Choices; choiceError: string }) {
  const sp = { meta_error: error }, fbLink = `/${slug}/ads/facebook`;
  const daysLeft = cfg.meta?.via === "facebook" && cfg.meta.expires ? Math.floor((new Date(cfg.meta.expires).getTime() - Date.now()) / 86_400_000) : null;
  return (
        <Card title="Meta Ads (Facebook & Instagram)" icon={<MetaLogo />}
          actions={cfg.meta ? (cfg.meta.lastError ? <Badge tone="red">needs attention</Badge> : <Badge tone="green">connected</Badge>) : <Badge tone="gray">not connected</Badge>}>
          {sp.meta_error && <p className="mb-3 flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-[12.5px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{sp.meta_error.slice(0, 200)}</p>}
          {cfg.meta ? (
            <div className="space-y-3 text-[12.5px]">
              <ConnectionWays ways={META_WAYS} current={cfg.meta.via === "facebook" ? "facebook" : "token"} />
              <div className="rounded-xl bg-gray-50 p-3">
                <div className="font-semibold text-ink">{cfg.meta.name} <span className="font-normal text-mute">({cfg.meta.account}{cfg.meta.currency ? ` · ${cfg.meta.currency}` : ""})</span></div>
                <div className="mt-0.5 text-mute">Last sync: {cfg.meta.lastSync ? fmtDate(cfg.meta.lastSync, tz, true) : "never"}{cfg.meta.rows != null ? ` · ${n(cfg.meta.rows)} rows` : ""}. Refreshes every hour.</div>
                {cfg.meta.currency && cfg.meta.currency !== "INR" && <div className="mt-1 text-amber-800">This account spends in {cfg.meta.currency}; amounts are stored as they are, not converted to rupees.</div>}
              </div>
              {cfg.meta.lastError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{cfg.meta.lastError}</p>}
              <p className="text-mute">Connected with <b className="text-ink">{cfg.meta.via === "facebook" ? "Facebook login" : "a System User token"}</b>. Only one connection works at a time: to use the other way, disconnect first.</p>
              {cfg.meta.via === "facebook" && !cfg.meta.expires && <p className="text-mute">This connection does not expire.</p>}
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
              <p className="flex items-center gap-1.5 font-semibold text-emerald-700"><Tick className="h-4 w-4" />Logged in with Facebook. Now choose what to connect.</p>
              {choiceError || !choices?.accounts.length ? (
                <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span>{choiceError ? `Facebook said: ${choiceError}` : "This Facebook login has no ad accounts. Log in with the profile that runs your ads, or ask the account owner to add you in Business settings."}{choices?.notes.length ? <span className="mt-1 block text-[11.5px] text-red-700/80">{choices.notes.join(" · ").slice(0, 600)}</span> : null}</span></p>
              ) : (
                <ActionForm action={act} className="space-y-2.5">
                  <input type="hidden" name="intent" value="meta_pick" />
                  <Select label="Ad account" name="account" required defaultValue={choices.accounts.find((x) => x.active)?.id}
                    options={choices.accounts.map((x) => [x.id, `${x.name} (${x.id.slice(4)}${x.currency ? ` · ${x.currency}` : ""})${x.active ? "" : " · not active"}`])} />
                  <Select label="Pixel (dataset)" hint="With a Pixel, purchases from your app go to Meta so it finds more buyers like them." name="pixel" defaultValue={choices.pixels[0]?.id ?? ""}
                    blank="No Pixel, only read spend" options={choices.pixels.map((x) => [x.id, `${x.name} (${x.account})`])} />
                  <Submit>Connect</Submit>
                </ActionForm>
              )}
              <div className="flex flex-wrap gap-2">
                <a href={fbLink} className="btn btn-sm"><FacebookMark />Log in again</a>
                <ActionButton action={act} fields={{ intent: "meta_cancel" }} className="btn btn-sm" confirm="Stop connecting Meta? The login in progress is thrown away.">Cancel</ActionButton>
              </div>
            </div>
          ) : (
            <MethodPicker initial={fbReady ? "facebook" : "token"} methods={[
              { key: "facebook", title: "Continue with Facebook", tag: "Easiest", desc: "Log in with the Facebook profile that runs your ads, then pick your ad account and Pixel from a list.",
                pros: ["About 1 minute, nothing to copy", "Pixel and ad account chosen from a list"], cons: ["Facebook asks you to log in again about every 60 days"],
                off: fbReady ? undefined : "Not switched on for this platform yet. Use the token way, or ask the platform owner.",
                content: (
                  <div className="space-y-3 text-[12.5px]">
                    <ol className="space-y-2">
                      <Step i={1}>Make sure your Facebook profile has access to your ad account in <a href="https://business.facebook.com/settings" target="_blank" rel="noreferrer" className="text-brand underline">Meta Business Settings</a>. For pause and budget control it needs <b>Manage campaigns</b>.</Step>
                      <Step i={2}>Press the button below and approve the permissions.</Step>
                      <Step i={3}>Choose your <b>ad account</b> and your <b>Pixel</b> (if you have one) and press <b>Connect</b>.</Step>
                    </ol>
                    <a href={fbLink} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#166FE5] sm:w-auto"><FacebookMark className="h-5 w-5" />Continue with Facebook</a>
                    <p className="text-mute">Spend for the last 30 days comes in at once, then every hour. The panel only reads, unless you press Pause, Start or Budget yourself.</p>
                  </div>
                ) },
              { key: "token", title: "System User token", tag: "Never expires", desc: "Create a token once in Meta Business Settings and paste it with your ad account number.",
                pros: ["Never expires, no repeat logins", "Best for agencies and long-term use"], cons: ["About 5 minutes in Business Settings"],
                content: <TokenSetup act={act} /> },
            ]} />
          )}
        </Card>
  );
}

/** Google's own "G" mark for the login button. */
const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8H1.3v3.1A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" /><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.7 1.8l3.5-3.5A12 12 0 0 0 1.3 6.6l4 3.1C6.2 6.9 8.9 4.8 12 4.8z" /></svg>
);

export function GoogleCard({ cfg, act, tz, hook, slug, ready, accounts, error, pickError }: { cfg: AdsConfig; act: Act; tz: string; hook: string; slug: string; ready: boolean; accounts: { id: string; name: string; currency: string; login?: string }[] | null; error?: string; pickError?: string }) {
  const g = cfg.google, api = g?.via === "api";
  const badge = api ? (g?.lastError ? <Badge tone="red">needs attention</Badge> : g?.lastSync ? <Badge tone="green">connected</Badge> : <Badge tone="orange">waiting for first sync</Badge>)
    : g?.lastSync ? <Badge tone="green">receiving</Badge> : g ? <Badge tone="orange">waiting for first run</Badge> : <Badge tone="gray">not connected</Badge>;
  const ScriptSetup = () => (
    <div className="space-y-3">
      <p>Connected with a <b className="text-ink">Google Ads script</b> (read-only, hourly). Only one connection works at a time: to use Google login instead, disconnect first.</p>
      {!g || api ? <ActionButton action={act} fields={{ intent: "google_link" }} className="btn btn-sm">Create my Google Ads script</ActionButton> : (
        <>
              <ol className="space-y-2">
            <Step i={1}>In <a href="https://ads.google.com" target="_blank" rel="noreferrer" className="text-brand underline">Google Ads</a>, open <b>Tools → Bulk actions → Scripts</b> and press <b>+</b> (New script).</Step>
            <Step i={2}>Delete what is there, paste the script below, and name it “Marketing panel sync”.</Step>
            <Step i={3}>Press <b>Authorize</b>, then <b>Preview</b>. The log should say “Panel replied 200”.</Step>
            <Step i={4}>Press <b>Save</b>, then set <b>Frequency: Daily</b>. Done: cost arrives every morning.</Step>
          </ol>
          <div className="relative">
            <pre className="max-h-64 overflow-auto rounded-xl bg-gray-900 p-3 pt-11 text-[11px] leading-relaxed text-gray-100">{googleScript(hook)}</pre>
            <div className="absolute right-2 top-2 flex items-center gap-1.5"><Note title="Keep it private">The link inside the script is private to your business. If it leaks, disconnect and create a new one.</Note><CopyButton text={googleScript(hook)} label="Copy script" /></div>
          </div>
          <ActionButton action={act} fields={{ intent: "google_disconnect" }} className="btn btn-sm" confirm="Remove the Google Ads link? The current script will stop working."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>
        </>
      )}
    </div>
  );
  return (
    <Card title="Google Ads" icon={<GoogleAdsLogo />} actions={badge}>
      <div className="space-y-3 text-[12.5px]">
        {(error || pickError) && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{(error || pickError)!.slice(0, 240)}</p>}
        {api ? (
          <>
            <ConnectionWays ways={GOOGLE_WAYS} current="login" />
            <div className="rounded-xl bg-gray-50 p-3">
              <div className="font-semibold text-ink">{g?.name} <span className="font-normal text-mute">(account {g?.customer}{g?.currency ? ` · ${g.currency}` : ""})</span></div>
              <div className="mt-0.5 text-mute">Last sync: {g?.lastSync ? fmtDate(g.lastSync, tz, true) : "never"}{g?.rows != null ? ` · ${n(g.rows)} campaign-days` : ""}. Refreshes by itself every 30 minutes, or press Refresh now.</div>
            </div>
            {g?.lastError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{g.lastError}</p>}
            <p className="text-mute">Connected with <b className="text-ink">Google login</b> (Google Ads API). You can pause, start and change daily budgets from the Google Ads report. Only one connection works at a time: to use the script instead, disconnect first.</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/${slug}/google-ads`} className="btn-primary btn-sm"><Rocket className="h-3.5 w-3.5" />Google Ads report</Link>
              <ActionButton action={act} fields={{ intent: "google_sync" }} className="btn btn-sm"><RefreshCw className="h-3.5 w-3.5" />Refresh now</ActionButton>
              <a href={`/${slug}/ads/google`} className="btn btn-sm">Log in again</a>
              <ActionButton action={act} fields={{ intent: "google_disconnect" }} className="btn btn-sm" confirm="Disconnect Google Ads? Imported spend is kept."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>
            </div>
          </>
        ) : cfg.googlePending ? (
          <>
            <p className="flex items-center gap-1.5 font-semibold text-emerald-700"><Tick className="h-4 w-4" />Logged in with Google. Now choose the ad account.</p>
            {!accounts?.length ? (
              <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />This Google login cannot see any Google Ads account. Log in with the Google profile that has access to your ads, or ask the account owner to invite you in Google Ads → Admin → Access and security.</p>
            ) : (
              <ActionForm action={act} className="space-y-2.5">
                <input type="hidden" name="intent" value="google_pick" />
                <Select label="Ad account" name="account" required options={accounts.map((x) => [`${x.id}|${x.login ?? ""}`, `${x.name} (${x.id}${x.currency ? ` · ${x.currency}` : ""})`] as [string, string])} />
                <Submit>Connect</Submit>
              </ActionForm>
            )}
            <div className="flex flex-wrap gap-2"><a href={`/${slug}/ads/google`} className="btn btn-sm">Log in again</a><ActionButton action={act} fields={{ intent: "google_cancel" }} className="btn btn-sm" confirm="Stop connecting Google Ads? The login in progress is thrown away.">Cancel</ActionButton></div>
          </>
        ) : g ? <><ConnectionWays ways={GOOGLE_WAYS} current="script" /><ScriptSetup /></> : (
          <MethodPicker initial={ready ? "login" : "script"} methods={[
            { key: "login", title: "Continue with Google", tag: "Recommended", desc: "Log in with Google and choose your ad account. Live report, plus pause, start and budget control.",
              pros: ["Refreshes every 30 minutes, or instantly", "Pause, start and change budgets from the panel", "Accounts under a manager (MCC) are listed"], cons: ["Needs a Google profile with access to the ad account"],
              off: ready ? undefined : "Not switched on for this platform yet. Use the script way, or ask the platform owner.",
              content: (
                <div className="space-y-3 text-[12.5px]">
                  <ol className="space-y-2">
                    <Step i={1}>Use the Google profile that can open your account in <a href="https://ads.google.com" target="_blank" rel="noreferrer" className="text-brand underline">Google Ads</a>. For pause and budget control it needs <b>Standard</b> or <b>Admin</b> access.</Step>
                    <Step i={2}>Press the button below and allow access to Google Ads.</Step>
                    <Step i={3}>Choose your <b>ad account</b> from the list and press <b>Connect</b>.</Step>
                  </ol>
                  <a href={`/${slug}/ads/google`} className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-white px-4 text-[14px] font-semibold text-ink shadow-sm transition hover:bg-gray-50 sm:w-auto"><GoogleMark />Continue with Google</a>
                </div>
              ) },
            { key: "script", title: "Google Ads script", tag: "No login", desc: "Paste a small read-only script into Google Ads. It sends your full report every hour.",
              pros: ["No Google login or approval needed", "Read-only: it can never change your ads"], cons: ["Report updates hourly, not live", "No pause, start or budget control"],
              content: (
                <div className="space-y-3 text-[12.5px]">
                  <ol className="space-y-2">
                    <Step i={1}>Press <b>Create my Google Ads script</b>. It makes a private link just for your business.</Step>
                    <Step i={2}>In Google Ads open <b>Tools → Bulk actions → Scripts</b>, press <b>+</b>, paste the script and name it &ldquo;Marketing panel sync&rdquo;.</Step>
                    <Step i={3}>Press <b>Authorize</b>, then <b>Preview</b> (it should say &ldquo;Panel replied 200&rdquo;), then <b>Save</b> and set the frequency to <b>Hourly</b>.</Step>
                  </ol>
                  <ActionButton action={act} fields={{ intent: "google_link" }} className="btn-primary btn-sm">Create my Google Ads script</ActionButton>
                </div>
              ) },
          ]} />
        )}
      </div>
    </Card>
  );
}

export function BoostCard({ cfg, act, tz }: { cfg: AdsConfig; act: Act; tz: string }) {
  if (!cfg.meta) return null;
  return (
              <Card title="Boost Meta results" icon={<Rocket />}
          info={<><p><b>Send sales to Meta</b> (Conversions API): every purchase, signup, demo and cancelled payment from your app is sent to your Pixel, so Meta learns who actually buys and finds more people like them. Optimise your campaigns for “Purchase”.</p><p><b>Audiences</b>: panel audiences are copied to Meta every day as Custom Audiences (hashed email and phone, never in plain text). Use them to retarget students who have not paid, to exclude buyers, and as a base for lookalike audiences.</p></>}>
          <ActionForm action={act} className="space-y-3">
            <input type="hidden" name="intent" value="meta_boost" />
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-line p-3">
                <Check toggle name="capi" value="1" defaultChecked={cfg.meta.capi} label={<b className="text-ink">Send purchases and leads to Meta</b>} />
                <Field label="Pixel (dataset) ID" hint="Events Manager → Data sources → your pixel → the ID under its name." name="pixel" defaultValue={cfg.meta.pixel ?? ""} placeholder="1234567890123456" inputMode="numeric" />
                <p className="text-[12px] text-mute">{cfg.meta.capiSent ? `${n(cfg.meta.capiSent)} events sent${cfg.meta.capiLast ? `, last ${fmtDate(cfg.meta.capiLast, tz, true)}` : ""}.` : "No events sent yet."}</p>
                {cfg.meta.capiError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-[12px] text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{cfg.meta.capiError}</p>}
              </div>
              <div className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink"><UsersRound className="h-4 w-4 text-ink" strokeWidth={2.3} />Copy these audiences to Meta daily</div>
                {Object.entries(META_AUDIENCES).map(([k, use]) => {
                  const a = cfg.meta?.aud?.[k];
                  return (
                    <div key={k} className="flex items-start justify-between gap-2">
                      <Check toggle name={`aud:${k}`} value="1" defaultChecked={cfg.meta?.sync?.includes(k)} label={<><b className="text-ink">{SMART_SEGMENTS[k]?.label}</b><span className="block text-[11.5px] text-mute">{use}</span></>} />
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
  );
}

const Fix = ({ q, children }: { q: string; children: React.ReactNode }) => <li><b className="text-ink">{q}</b><span className="block text-mute">{children}</span></li>;

/** Step-by-step guide for a business connecting Meta Ads, with what it can do afterwards and what to do when something fails. */
export function MetaGuide() {
  return (
    <Card title="Setup guide" icon={<Rocket />} sub="About 3 minutes. No technical knowledge needed." className="mt-3">
      <div className="grid gap-4 text-[12.5px] lg:grid-cols-3 [&>*]:min-w-0">
        <div>
          <div className="mb-2 font-semibold text-ink">Connect</div>
          <ol className="space-y-2">
            <Step i={1}>Use the Facebook profile that runs your ads. It must have access to your ad account in <b>Meta Business Settings</b>. For pause and budget control it needs <b>Manage campaigns</b>.</Step>
            <Step i={2}>Press <b>Continue with Facebook</b> and approve the permissions. If you do not see this button, use the System User token option below it.</Step>
            <Step i={3}>Choose your <b>ad account</b> and, if you have one, your <b>Pixel</b>. Press <b>Connect</b>.</Step>
            <Step i={4}>The last 30 days of spend come in at once. Open <b>Meta Ads report</b> for the live numbers.</Step>
          </ol>
        </div>
        <div>
          <div className="mb-2 font-semibold text-ink">What you can do</div>
          <ul className="list-disc space-y-1.5 pl-4 text-copy">
            <li><b>Live report</b> by campaign, ad set and ad: spend, reach, clicks, leads, purchases, cost per result, hours and placements.</li>
            <li><b>Pause and start</b> any campaign, ad set or ad, from its row in the report.</li>
            <li><b>Change the daily budget</b> of campaigns and ad sets that use a daily budget.</li>
            <li><b>Send purchases to your Pixel</b> so Meta finds more buyers, and copy audiences of your students to Meta.</li>
            <li>Every change is written to your audit log with who made it.</li>
          </ul>
        </div>
        <div>
          <div className="mb-2 font-semibold text-ink">If something goes wrong</div>
          <ul className="space-y-2">
            <Fix q="“No ad accounts”">You logged in with a profile that cannot see your ads. Log in again with the right profile, or ask the account owner to add you.</Fix>
            <Fix q="“Needs attention” or login expired">Facebook asks for a new login about every 60 days. Press Reconnect with Facebook. A System User token never expires.</Fix>
            <Fix q="Pause or budget says no permission">Your profile only has view access. In Business Settings give it <b>Manage campaigns</b> for this ad account.</Fix>
            <Fix q="No Budget button on a row">That item uses a lifetime budget, or the budget is set on the campaign. Edit the item that holds the daily budget.</Fix>
          </ul>
        </div>
      </div>
    </Card>
  );
}

/** Step-by-step guide for a business connecting Google Ads with the free API login. */
export function GoogleGuide({ ready }: { ready: boolean }) {
  return (
    <Card title="Setup guide" icon={<Rocket />} sub="About 3 minutes. The Google Ads API is free." className="mt-3">
      <div className="grid gap-4 text-[12.5px] lg:grid-cols-3 [&>*]:min-w-0">
        <div>
          <div className="mb-2 font-semibold text-ink">Connect</div>
          {ready ? (
            <ol className="space-y-2">
              <Step i={1}>Use the Google profile that can open your account in <a href="https://ads.google.com" target="_blank" rel="noreferrer" className="text-brand underline">Google Ads</a>. For pause and budget control it needs <b>Standard</b> or <b>Admin</b> access.</Step>
              <Step i={2}>Press <b>Continue with Google</b> and allow access to Google Ads.</Step>
              <Step i={3}>Choose your <b>ad account</b> from the list and press <b>Connect</b>. Accounts under a manager (MCC) account are listed too.</Step>
              <Step i={4}>The report fills in within a minute. After that it refreshes every 30 minutes, or press <b>Refresh now</b>.</Step>
            </ol>
          ) : <p className="text-copy">The one-button Google login is not switched on for this platform yet, so use the <b>script</b> option in the card above: it is also free and read-only, and sends the report every hour. Ask the platform owner to enable &ldquo;Continue with Google&rdquo; for live refresh and pause, start and budget control.</p>}
        </div>
        <div>
          <div className="mb-2 font-semibold text-ink">What you can do</div>
          <ul className="list-disc space-y-1.5 pl-4 text-copy">
            <li><b>Full report</b>: campaigns, ad groups, ads, keywords with quality score, search terms, images and videos, locations, devices, networks and conversions.</li>
            <li><b>Refresh now</b> for the latest numbers whenever you open the report.</li>
            <li><b>Pause and start</b> campaigns, ad groups and ads (login connection only).</li>
            <li><b>Change a campaign&apos;s daily budget</b> (login connection only).</li>
            <li>Spend and conversions also feed Ad spend & ROI and Analytics, so you see what each rupee of ads returned in sales.</li>
          </ul>
        </div>
        <div>
          <div className="mb-2 font-semibold text-ink">If something goes wrong</div>
          <ul className="space-y-2">
            <Fix q="“No Google Ads account”">The Google profile you chose has no access. Log in again with the right one, or ask the owner to invite you under Admin → Access and security.</Fix>
            <Fix q="Needs attention, or login expired">Press Log in again. If the platform is still in Google&apos;s Testing mode, logins last 7 days: ask the platform owner to publish the Google app.</Fix>
            <Fix q="“Developer token” or “version” error">This is a platform setting. Tell the platform owner; it does not need anything from you.</Fix>
            <Fix q="Some tabs are empty">Google only returns data for things that ran. Locations, assets and keywords need activity in the last 30 days.</Fix>
          </ul>
        </div>
      </div>
    </Card>
  );
}
