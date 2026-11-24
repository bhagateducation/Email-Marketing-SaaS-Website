import Link from "next/link";
import { CircleAlert, ExternalLink, RefreshCw, Rocket, Target, Unplug, UsersRound } from "lucide-react";
import { googleScript, META_AUDIENCES, type AdsConfig } from "@/lib/ads";
import { SMART_SEGMENTS } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Field, Select, Note } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Submit } from "@/components/client";
import { Tick } from "@/components/tick";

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
        <Card title="Meta Ads (Facebook & Instagram)" icon={<FacebookMark />}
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
                <ActionButton action={act} fields={{ intent: "meta_cancel" }} className="btn btn-sm">Cancel</ActionButton>
              </div>
            </div>
          ) : fbReady ? (
            <div className="space-y-3 text-[12.5px]">
              <p>Log in with the Facebook profile that runs your ads and press <b>Continue</b>. Then pick your ad account and Pixel from a list. That&apos;s all.</p>
              <a href={fbLink} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#166FE5] sm:w-auto"><FacebookMark className="h-5 w-5" />Continue with Facebook</a>
              <ul className="space-y-1 text-mute">
                <li className="flex gap-1.5"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />Spend for the last 30 days comes in straight away, then every hour.</li>
                <li className="flex gap-1.5"><Tick className="mt-0.5 h-3.5 w-3.5 shrink-0" />We read your ads and send purchases to your Pixel. We never change your campaigns or budgets.</li>
              </ul>
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer font-semibold text-ink">Advanced: connect with a System User token instead</summary>
                <p className="mb-2 mt-2 text-mute">A token never expires, so you don&apos;t need to log in again every 60 days. It takes about 5 minutes in Business settings.</p>
                <TokenSetup act={act} />
              </details>
            </div>
          ) : <TokenSetup act={act} />}
        </Card>
  );
}

export function GoogleCard({ cfg, act, tz, hook }: { cfg: AdsConfig; act: Act; tz: string; hook: string }) {
  return (
        <Card title="Google Ads" icon={<Target />}
          actions={cfg.google?.lastSync ? <Badge tone="green">receiving</Badge> : cfg.google ? <Badge tone="orange">waiting for first run</Badge> : <Badge tone="gray">not connected</Badge>}>
          {!cfg.google ? (
            <div className="space-y-3 text-[12.5px]">
              <p>Google needs no token here: you add a small script to your Google Ads account and it sends cost per campaign every day. Press the button to create your private script.</p>
              <ActionButton action={act} fields={{ intent: "google_link" }} className="btn-primary btn-sm">Create my Google Ads script</ActionButton>
            </div>
          ) : (
            <div className="space-y-3 text-[12.5px]">
              {cfg.google.lastSync && <div className="rounded-xl bg-gray-50 p-3"><div className="flex items-center gap-1.5 font-semibold text-ink"><Tick className="h-4 w-4" />Last received {fmtDate(cfg.google.lastSync, tz, true)}</div><div className="text-mute">{n(cfg.google.rows)} rows{cfg.google.account ? ` · account ${cfg.google.account}` : ""}{cfg.google.currency ? ` · ${cfg.google.currency}` : ""}</div></div>}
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
