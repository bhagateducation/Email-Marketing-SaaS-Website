import Link from "next/link";
import { IntegrationGuide } from "@/components/integration-guide";
import { Unplug } from "lucide-react";
import { ActionButton } from "@/components/client";
import { GoogleAdsLogo } from "@/components/brand-icons";
import { wsPage } from "@/lib/auth";
import { APP_URL } from "@/lib/billing";
import { readAds } from "@/lib/ads";
import { decrypt } from "@/lib/mail";
import { googleApp, listAccounts } from "@/lib/google-api";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, PageHeader, Upgrade } from "@/components/ui";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { GoogleCard, GoogleGuide } from "@/components/ads-connect";
import { adsAction } from "@/app/actions/growth";

export const metadata = { title: "Google Ads connection" };

export default async function GoogleIntegration({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "settings.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Google Ads connection" points={["Connect Meta and Google Ads", "Real return per campaign"]} />;
  const cfg = readAds(ctx.ws.ads), act = adsAction.bind(null, slug);
  const status = await integrationStatus(ctx.ws), me = status.find((x) => x.key === "google")!;
  // After "Continue with Google": what that login can reach, so the business only picks from a list.
  const app = await googleApp();
  let accounts: Awaited<ReturnType<typeof listAccounts>> | null = null, pickError = "";
  if (cfg.googlePending && app) { try { accounts = await listAccounts(app, decrypt(cfg.googlePending.refresh)); } catch (e) { pickError = (e as Error).message; } }
  const hook = cfg.google?.token ? `${APP_URL()}/api/integrations/ads/${cfg.google.token}` : "";
  return (
    <>
      <PageHeader icon={<GoogleAdsLogo />} tone="gads" title="Google Ads" desc="Live report from the free Google Ads API: campaigns, keywords, search terms and more. Pause, start and change budgets from here.">
        <Link href={`/${slug}/google-ads`} className="btn">Google Ads report</Link>

        <IntegrationGuide k="google" label="Google Ads" href={`/${slug}/integrations/google`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="google" status={status} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[12.5px]"><b className="text-ink">Connection status</b><Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge><span className="text-mute">{me.detail}</span>{(cfg.google || cfg.googlePending) && <ActionButton action={act} fields={{ intent: "google_disconnect" }} className="btn btn-sm btn-danger ml-auto" confirm="Disconnect Google Ads? Imported spend is kept, and you can connect again any way you like."><Unplug className="h-3.5 w-3.5" />Disconnect</ActionButton>}</div>
      <div className="max-w-3xl"><GoogleCard cfg={cfg} act={act} tz={ctx.ws.timezone} hook={hook} slug={slug} ready={!!app} accounts={accounts} error={sp.google_error} pickError={pickError} /></div>
      <GoogleGuide ready={!!app} />
    </>
  );
}
