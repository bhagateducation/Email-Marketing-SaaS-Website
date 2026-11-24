import Link from "next/link";
import { Target } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { APP_URL } from "@/lib/billing";
import { readAds } from "@/lib/ads";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, PageHeader, Upgrade } from "@/components/ui";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { GoogleCard } from "@/components/ads-connect";
import { adsAction } from "@/app/actions/growth";

export const metadata = { title: "Google Ads connection" };

export default async function GoogleIntegration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Google Ads connection" points={["Connect Meta and Google Ads", "Real return per campaign"]} />;
  const cfg = readAds(ctx.ws.ads), act = adsAction.bind(null, slug);
  const status = await integrationStatus(ctx.ws), me = status.find((x) => x.key === "google")!;
  const hook = cfg.google ? `${APP_URL()}/api/integrations/ads/${cfg.google.token}` : "";
  return (
    <>
      <PageHeader icon={<Target />} tone="emerald" title="Google Ads" desc="Daily cost per campaign, sent by a small script inside your Google Ads account.">
        <Link href={`/${slug}/google-ads`} className="btn">Google Ads report</Link>
        <Link href={`/${slug}/integrations`} className="btn">All integrations</Link>
      </PageHeader>
      <IntegrationsNav slug={slug} current="google" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span></div>
      <div className="max-w-3xl"><GoogleCard cfg={cfg} act={act} tz={ctx.ws.timezone} hook={hook} /></div>
    </>
  );
}
