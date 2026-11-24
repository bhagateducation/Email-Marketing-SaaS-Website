import Link from "next/link";
import { MetaMono } from "@/components/brand-icons";
import { wsPage } from "@/lib/auth";
import { metaChoices, readAds } from "@/lib/ads";
import { metaApp } from "@/lib/meta-oauth";
import { decrypt } from "@/lib/mail";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, PageHeader, Upgrade } from "@/components/ui";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { BoostCard, MetaCard, MetaGuide, type Choices } from "@/components/ads-connect";
import { adsAction } from "@/app/actions/growth";

export const metadata = { title: "Meta Ads connection" };

export default async function MetaIntegration({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Meta Ads connection" points={["Connect Meta and Google Ads", "Real return per campaign", "Send purchases back to Meta"]} />;
  const tz = ctx.ws.timezone, cfg = readAds(ctx.ws.ads), act = adsAction.bind(null, slug);
  const status = await integrationStatus(ctx.ws), me = status.find((x) => x.key === "meta")!;
  const fbReady = !!(await metaApp());
  // After "Continue with Facebook": list what the login can reach, so your business only picks from a list.
  let choices: Choices = null, choiceError = "";
  if (cfg.metaPending) { try { choices = await metaChoices(decrypt(cfg.metaPending.token)); } catch (e) { choiceError = (e as Error).message; } }
  return (
    <>
      <PageHeader icon={<MetaMono />} tone="meta" title="Meta Ads" desc="Facebook and Instagram ads: live report, pause, start and budget control, and purchases sent back to your Pixel.">
        <Link href={`/${slug}/meta-ads`} className="btn">Meta Ads report</Link>
        <Link href={`/${slug}/integrations`} className="btn">All integrations</Link>
      </PageHeader>
      <IntegrationsNav slug={slug} current="meta" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span></div>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <MetaCard cfg={cfg} act={act} slug={slug} tz={tz} error={sp.meta_error} fbReady={fbReady} choices={choices} choiceError={choiceError} />
        <BoostCard cfg={cfg} act={act} tz={tz} />
      </div>
      <MetaGuide />
    </>
  );
}
