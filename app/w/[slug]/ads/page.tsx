import Link from "next/link";
import { LabelIcon } from "@/components/icons";
import { BadgeIndianRupee, CircleCheck, CircleAlert, ExternalLink, RefreshCw, Rocket, Unplug, UsersRound } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money, APP_URL } from "@/lib/billing";
import { googleScript, META_AUDIENCES, readAds } from "@/lib/ads";
import { SMART_SEGMENTS } from "@/lib/domain";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Check, Empty, PageHeader, Stat, Table } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Submit } from "@/components/client";
import { adsAction } from "@/app/actions/growth";

export const metadata = { title: "Ads: Meta & Google" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

const Step = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <li className="flex gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11.5px] font-bold text-brand">{i}</span><span className="min-w-0 flex-1 pt-0.5">{children}</span></li>
);

export default async function Ads({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const tz = ctx.ws.timezone, cfg = readAds(ctx.ws.ads);
  const act = adsAction.bind(null, slug);
  const sum = await q(`SELECT source, COALESCE(SUM(amount),0) spend, COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(leads),0) leads, COUNT(DISTINCT campaign) campaigns
    FROM ad_spend WHERE workspace_id=? AND spent_on > DATE_SUB(CURDATE(), INTERVAL 30 DAY) GROUP BY source`, [ctx.ws.id]);
  const by = (src: string) => sum.find((r) => r.source === src) ?? { spend: 0, clicks: 0, leads: 0, campaigns: 0 };
  const recent = await q(`SELECT campaign, channel, course, SUM(amount) spend, SUM(clicks) clicks, SUM(leads) leads, MAX(spent_on) last FROM ad_spend
    WHERE workspace_id=? AND source IN ('meta','google') AND spent_on > DATE_SUB(CURDATE(), INTERVAL 30 DAY) GROUP BY campaign, channel, course ORDER BY spend DESC LIMIT 50`, [ctx.ws.id]);
  const hook = cfg.google ? `${APP_URL()}/api/integrations/ads/${cfg.google.token}` : "";

  return (
    <>
      <PageHeader title="Ads: Meta & Google" icon={<BadgeIndianRupee />} tone="orange" desc="Bring in your ad spend automatically, so Analytics shows what each rupee of ads returns in course sales."
        info={<><p>Connect once; spend updates by itself.</p><ul><li><b>Meta</b>: the panel reads your ad account every 6 hours with a permanent System User token.</li><li><b>Google Ads</b>: a small script inside your Google Ads account sends cost to the panel every day. No Google approval needed.</li><li>Each campaign is matched to a course when the campaign name contains the course name, for example “NDA Foundation - Leads”.</li></ul><p>See the results in Analytics → Ads &amp; ROI.</p></>}>
        <Link href={`/w/${slug}/appx-analytics?tab=ads`} className="btn btn-sm">See ROI in Analytics</Link>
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
          {cfg.meta ? (
            <div className="space-y-3 text-[12.5px]">
              <div className="rounded-xl bg-gray-50 p-3">
                <div className="font-semibold text-ink">{cfg.meta.name} <span className="font-normal text-mute">({cfg.meta.account}{cfg.meta.currency ? ` · ${cfg.meta.currency}` : ""})</span></div>
                <div className="mt-0.5 text-mute">Last sync: {cfg.meta.lastSync ? fmtDate(cfg.meta.lastSync, tz, true) : "never"}{cfg.meta.rows != null ? ` · ${n(cfg.meta.rows)} rows` : ""}. Refreshes every 6 hours.</div>
                {cfg.meta.currency && cfg.meta.currency !== "INR" && <div className="mt-1 text-amber-800">This account spends in {cfg.meta.currency}; amounts are stored as they are, not converted to rupees.</div>}
              </div>
              {cfg.meta.lastError && <p className="flex gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-red-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{cfg.meta.lastError}</p>}
              <div className="flex flex-wrap gap-2">
                <ActionButton action={act} fields={{ intent: "meta_sync" }} className="btn-primary btn-sm"><RefreshCw className="h-3.5 w-3.5" />Sync now</ActionButton>
                <ActionButton action={act} fields={{ intent: "meta_disconnect" }} className="btn btn-sm" confirm="Disconnect Meta? Imported spend stays."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>
              </div>
            </div>
          ) : (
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
                <label className="block"><span className="label"><LabelIcon text="Ad account ID" />Ad account ID</span><input name="account" required placeholder="act_1234567890 or 1234567890" className="input" autoComplete="off" /></label>
                <label className="block"><span className="label"><LabelIcon text="System User access token" />System User access token</span><input name="token" required type="password" placeholder="EAAG…" className="input" autoComplete="off" /><span className="hint block">Stored encrypted and never shown again. Used only to read results, send sales events and update audiences.</span></label>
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
                <div className="absolute right-2 top-2"><CopyButton text={googleScript(hook)} label="Copy script" /></div>
              </div>
              <p className="hint">The link inside the script is private to your institute. If it leaks, disconnect and create a new one.</p>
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
                <label className="block"><span className="label"><LabelIcon text="Pixel (dataset) ID" />Pixel (dataset) ID</span><input name="pixel" defaultValue={cfg.meta.pixel ?? ""} placeholder="1234567890123456" inputMode="numeric" className="input" /><span className="hint block">Events Manager → Data sources → your pixel → the ID under its name.</span></label>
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

      <Card title="Campaigns in the last 30 days" icon={<BadgeIndianRupee />} pad={false} className="mt-3" sub="Course is found from the campaign name; edit names in your ad account to match a course">
        {recent.length === 0 ? <Empty title="No ad campaigns synced yet" desc="Connect Meta or Google above. You can still add spend by hand in Analytics → Ads & ROI." /> : (
          <Table head={["Campaign", "Platform", "Course", "Spend", "Clicks", "Leads", "Cost per lead", "Last day"]}>
            {recent.map((r, i) => (
              <tr key={i}>
                <td className="max-w-[260px] truncate font-semibold text-ink" title={r.campaign}>{r.campaign || "—"}</td>
                <td><Badge tone={String(r.channel).startsWith("Meta") ? "blue" : "green"}>{String(r.channel).startsWith("Meta") ? "Meta" : "Google"}</Badge></td>
                <td className="max-w-[200px] truncate">{r.course || <span className="text-mute">Not matched</span>}</td>
                <td className="tabular-nums font-semibold text-ink">{money(Number(r.spend))}</td><td className="tabular-nums">{n(r.clicks)}</td><td className="tabular-nums">{n(r.leads)}</td>
                <td className="tabular-nums">{Number(r.leads) ? money(Math.round(Number(r.spend) / Number(r.leads))) : "—"}</td>
                <td className="whitespace-nowrap">{fmtDate(r.last, "UTC")}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
