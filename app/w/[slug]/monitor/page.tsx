import Link from "next/link";
import { Activity } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one } from "@/lib/db";
import { isTab } from "@/lib/monitor";
import { loadMonitor } from "@/lib/monitor-db";
import { Empty, PageHeader } from "@/components/ui";
import { MonitorFeed } from "./feed";

export const metadata = { title: "Live Monitor" };

export default async function Monitor({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const base = `/${slug}`, tab = isTab(sp.event) ? sp.event : "signup", demo = tab === "video-watched" && sp.demo === "1";
  // A new institute with no webhook yet: say where data comes from instead of five empty tabs.
  if (!(await one("SELECT 1 FROM inbound_events WHERE workspace_id=? LIMIT 1", [ctx.ws.id]))) {
    return (
      <>
        <PageHeader title="Live Monitor" desc="Raw webhook feed · auto-refresh 15s" icon={<Activity />} />
        <div className="card">
          <Empty title="No webhooks received yet" desc="Data appears here once Appx webhooks start arriving.">
            {ctx.can("settings.manage") && <Link href={`${base}/integrations/appx`} className="btn-primary btn-sm">Set up Appx webhooks</Link>}
          </Empty>
        </div>
      </>
    );
  }
  const data = await loadMonitor(ctx.ws, tab, { canExport: ctx.can("leads.export"), demo });
  return <MonitorFeed key={`${tab}:${demo}`} slug={slug} base={base} tab={tab} demo={demo} tz={ctx.ws.timezone || "Asia/Kolkata"} initial={data} canSetup={ctx.can("settings.manage")} />;
}
