import Link from "@/components/panel-link";
import { LabelIcon } from "@/components/icons";
import { BadgeIndianRupee, ChartPie, CircleAlert, Target } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { campaignResults } from "@/lib/ads";
import { AD_CHANNELS } from "@/lib/insights";
import { saveAdSpend } from "@/app/actions/growth";
import { integrationStatus } from "@/lib/integration-status";
import { STATE } from "@/components/integrations-nav";
import { fmtDate, todayIn } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat, Table, Upgrade } from "@/components/ui";
import { ActionButton, ActionForm, CopyButton, Modal, Submit } from "@/components/client";
import { Tick, TickIcon } from "@/components/tick";

export const metadata = { title: "Ads: Meta & Google" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

const Step = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <li className="flex gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-[11.5px] font-bold text-white">{i}</span><span className="min-w-0 flex-1 pt-0.5">{children}</span></li>
);

export default async function Ads({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Ads setup & ROI" points={["Connect Meta and Google Ads", "Real return per campaign", "Send purchases back to Meta"]} />;
  const tz = ctx.ws.timezone;
  const sum = await q(`SELECT source, COALESCE(SUM(amount),0) spend, COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(leads),0) leads, COUNT(DISTINCT campaign) campaigns
    FROM ad_spend WHERE workspace_id=? AND spent_on > DATE_SUB(?, INTERVAL 30 DAY) GROUP BY source`, [ctx.ws.id, todayIn(tz)]);
  const by = (src: string) => sum.find((r) => r.source === src) ?? { spend: 0, clicks: 0, leads: 0, campaigns: 0 };
  const results = await campaignResults(ctx.ws.id, tz, 30);
  const conn = await integrationStatus(ctx.ws);
  // Spend typed in by hand: listed here so it can be added, corrected or removed.
  const manual = await q("SELECT id, DATE_FORMAT(spent_on, '%Y-%m-%d') d, spent_on, channel, course, amount, leads, note FROM ad_spend WHERE workspace_id=? AND source='manual' ORDER BY spent_on DESC, id DESC LIMIT 200", [ctx.ws.id]);
  const courseNames = (await q("SELECT name FROM courses WHERE workspace_id=? ORDER BY name", [ctx.ws.id])).map((r) => String(r.name));
  const SpendForm = ({ r }: { r?: Record<string, unknown> }) => (
    <ActionForm action={saveAdSpend.bind(null, slug)} reset={!r} className="space-y-2.5">
      {r && <input type="hidden" name="id" value={String(r.id)} />}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date" type="date" name="spent_on" required defaultValue={r ? String(r.d) : todayIn(tz)} />
        <Field label="Amount (₹)" type="number" name="amount" required min={1} defaultValue={r ? Number(r.amount) : undefined} />
      </div>
      <Select label="Channel" name="channel" required defaultValue={r ? String(r.channel) : undefined} options={[...AD_CHANNELS]} />
      <Select label="Course (optional)" name="course" blank="Whole brand" defaultValue={r ? String(r.course ?? "") : ""} options={courseNames.map((x) => [x, x] as [string, string])} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Leads (optional)" type="number" name="leads" min={0} defaultValue={r?.leads != null ? Number(r.leads) : undefined} />
        <Field label="Note" name="note" maxLength={255} placeholder="Campaign name" defaultValue={r ? String(r.note ?? "") : ""} />
      </div>
      <Submit>{r ? "Save entry" : "Add spend"}</Submit>
    </ActionForm>
  );
  return (
    <>
      <PageHeader title="Ad spend & ROI" icon={<BadgeIndianRupee />} tone="orange" desc="Bring in your ad spend automatically, so Analytics shows what each rupee of ads returns in course sales."
        info={<><p>Spend and results from your connected ad accounts, plus spend you type in yourself.</p><ul><li>The tiles add up the last 30 days of spend per source, with the clicks and leads (Google: conversions) the platforms report. Click Meta or Google for its full report.</li><li>Connect Meta and Google Ads under <b>Integrations</b>; their spend then syncs by itself.</li><li>Each campaign is matched to a course when the campaign name contains the course name, for example “NDA Foundation - Leads”.</li></ul><p>See the return in Analytics → Ads &amp; ROI.</p></>}>
        <Link href={`/${slug}/appx-analytics?tab=ads`} className="btn"><ChartPie className="h-3.5 w-3.5" />See ROI in Analytics</Link>
      </PageHeader>

      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat href={`/${slug}/meta-ads`} icon={<BadgeIndianRupee />} tone="blue" label="Meta spend (30 days)" value={money(Number(by("meta").spend))} sub={`${n(by("meta").clicks)} clicks · ${n(by("meta").leads)} leads`} />
        <Stat href={`/${slug}/google-ads`} icon={<BadgeIndianRupee />} tone="green" label="Google spend (30 days)" value={money(Number(by("google").spend))} sub={`${n(by("google").clicks)} clicks · ${n(by("google").leads)} conversions`} />
        <Stat href="#manual" icon={<BadgeIndianRupee />} tone="orange" label="Entered by hand (30 days)" value={money(Number(by("manual").spend))} />
        <Stat icon={<Target />} tone="purple" label="Campaigns tracked" value={n(Number(by("meta").campaigns) + Number(by("google").campaigns))} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]">
        <b className="text-ink">Connections</b>
        {([["meta", "Meta Ads"], ["google", "Google Ads"]] as const).map(([k, l]) => { const st = conn.find((x) => x.key === k)!; return <Link key={k} href={`/${slug}/integrations/${k}`} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 hover:bg-gray-50">{l}<Badge tone={STATE[st.state][1]}>{STATE[st.state][0]}</Badge></Link>; })}
        <Link href={`/${slug}/integrations`} className="ml-auto font-semibold text-brand">Manage in Integrations</Link>
      </div>

      <div id="manual" className="scroll-mt-20" />
      <Card title="Spend entered by hand" icon={<BadgeIndianRupee />} pad={false} className="mb-3" sub={`${manual.length} ${manual.length === 1 ? "entry" : "entries"}`}
        actions={<Modal label="Add spend" title="Add ad spend" className="btn-primary btn-sm"><SpendForm /></Modal>}
        info={<p>Ad spend you typed in yourself, for channels the panel does not sync (WhatsApp, offline, influencers...). Edit a mistake or delete an entry here. Spend that comes from Meta or Google is not listed: it updates by itself.</p>}>
        {manual.length === 0 ? <Empty title="Nothing entered by hand" desc="Press Add spend to record money spent outside Meta and Google." /> : (
          <Table head={["Date", "Channel", "Course", "Amount", "Leads", "Note", ""]}>
            {manual.map((r) => (
              <tr key={String(r.id)}>
                <td className="whitespace-nowrap">{fmtDate(r.spent_on as Date, "UTC")}</td><td>{String(r.channel)}</td>
                <td className="max-w-[180px] break-words">{String(r.course || "") || "Whole brand"}</td>
                <td className="tabular-nums font-semibold text-ink">{money(Number(r.amount))}</td><td className="tabular-nums">{r.leads ?? "—"}</td>
                <td className="max-w-[220px] break-words" title={String(r.note ?? "")}>{String(r.note ?? "") || "—"}</td>
                <td className="text-right"><div className="flex justify-end gap-1.5"><Modal label="Edit" title="Edit ad spend"><SpendForm r={r} /></Modal><ActionButton action={saveAdSpend.bind(null, slug)} fields={{ intent: "delete", id: Number(r.id) }} className="btn btn-sm btn-danger" confirm="Delete this spend entry?">Delete</ActionButton></div></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {(() => {
        const t = results.reduce((a, r) => ({ spend: a.spend + r.spend, app: a.app + r.appSales, rev: a.rev + r.appRevenue }), { spend: 0, app: 0, rev: 0 });
        // Meta's claim is compared with the sales of Meta campaigns only, not Google's too.
        const mt = results.filter((r) => r.platform === "Meta").reduce((a, r) => ({ claimed: a.claimed + r.claimed, app: a.app + r.appSales }), { claimed: 0, app: 0 });
        const missed = Math.round(mt.app - mt.claimed);
        return (
          <Card title="What your ads really sold (30 days)" icon={<BadgeIndianRupee />} pad={false} className="mt-3"
            sub="Meta's own count next to the sales your app recorded"
            info={<><p>Meta misses many sales: iPhone privacy, ad blockers, and students who see the ad and buy later inside the app. This table puts the sales your app <b>really</b> recorded next to what Meta claims.</p><ul><li><b>Meta says</b>: purchases Meta reports for the campaign.</li><li><b>App recorded</b>: sales of the campaign&apos;s course on the days the ad ran (or the day after), split between campaigns by spend. It also counts students who would have bought anyway, so treat it as the upper limit.</li><li><b>Tracked exactly</b>: students who came through a link tagged with the campaign name and then bought. This is the most accurate number.</li><li>The course comes from the campaign name, so put the course name in each campaign&apos;s name. A campaign without a course name counts as promoting the whole app and gets the sales no course campaign claimed.</li></ul></>}>
            {results.length === 0 ? <Empty title="No ad campaigns synced yet" desc="Connect Meta or Google above. Sales from your app are matched to campaigns automatically." /> : (
              <>
                <div className="grid grid-cols-2 gap-3 border-b border-line p-3 md:grid-cols-5">
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Spend" />Spend</div><div className="text-[17px] font-bold text-ink">{money(t.spend)}</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Meta says" />Meta says</div><div className="text-[17px] font-bold text-ink">{n(mt.claimed)} sales</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="App recorded" />App recorded</div><div className="text-[17px] font-bold text-emerald-700">{n(Math.round(t.app))} sales · {money(Math.round(t.rev))}</div></div>
                  <div><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Real cost per sale" />Real cost per sale</div><div className="text-[17px] font-bold text-ink">{t.app >= 1 ? money(Math.round(t.spend / t.app)) : "—"}</div></div>
                  <div className="col-span-2 md:col-span-1"><div className="flex items-center gap-1 text-[11.5px] text-mute"><LabelIcon text="Real return" />Real return</div><div className="text-[17px] font-bold text-ink">{t.spend ? `${(t.rev / t.spend).toFixed(1)}×` : "—"}</div></div>
                </div>
                {missed > 0 && <p className="mx-3 mt-3 flex gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[12.5px] text-amber-900"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />Meta reported {n(mt.claimed)} sales, but your app recorded about {n(Math.round(mt.app))} while these ads ran. Judge campaigns by the App recorded column, not Meta&apos;s count.</p>}
                <Table head={["Campaign", "Platform", "Course", "Spend", "Clicks", "Leads", "Meta says", "App recorded", "Tracked exactly", "Cost per sale", "Return"]}>
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td className="max-w-[240px] break-words font-semibold text-ink" title={r.campaign}>{r.campaign || "—"}</td>
                      <td><Badge tone={r.platform === "Meta" ? "blue" : "green"}>{r.platform}</Badge></td>
                      <td className="max-w-[180px] break-words">{r.course || <span className="text-mute" title="No course name in the campaign, so it counts as promoting the whole app">Whole app</span>}</td>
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

      <Card title="Track every sale exactly" icon={<TickIcon />} className="mt-3" info={<p>Three steps so sales match the right campaign: a course name in the campaign name, UTM tags on each ad link, and the Pixel sending purchases back to Meta. Tagged students fill the “Tracked exactly” column above.</p>}>
        <ol className="space-y-2 text-[12.5px]">
          <Step i={1}>Name each campaign with its course, for example <b>Foundation Batch - Nov</b>. Spend and sales then match to that course on their own.</Step>
          <Step i={2}>In Ads Manager, open each ad → <b>Tracking</b> → <b>URL parameters</b> and paste:
            <div className="mt-1 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5"><code className="min-w-0 flex-1 break-words text-[11.5px]">{"utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}"}</code><CopyButton text="utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}" label="Copy" /></div>
            Students who open the ad then carry the campaign name, and the &ldquo;Tracked exactly&rdquo; column counts who bought. This works when the ad opens one of your panel&apos;s landing pages.</Step>
          <Step i={3}>Turn on the Pixel above. Every purchase in your app goes to Meta through the Conversions API, so Meta counts more sales and finds more buyers like them.</Step>
        </ol>
      </Card>
    </>
  );
}
