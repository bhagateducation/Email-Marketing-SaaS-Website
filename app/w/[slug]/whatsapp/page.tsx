import Link from "@/components/panel-link";
import { MessageCircle, Workflow } from "@/components/ico";
import { PageHeader } from "@/components/ui";
import { wsPage } from "@/lib/auth";
import { WhatsAppComposer } from "./composer";

export const metadata = { title: "WhatsApp" };

export default async function WhatsAppPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "campaigns.manage");
  const scope = `wa:v1:${ctx.ws.id}:${ctx.user.id}`;
  return <>
    <PageHeader title="WhatsApp" icon={<MessageCircle />} desc="Prepare one message at a time. Review and send it yourself in WhatsApp.">
      {ctx.can("automations.manage") && <Link className="btn" href={`/${slug}/automations`}><Workflow className="size-4" />Email rules</Link>}
    </PageHeader>
    <WhatsAppComposer key={scope} scope={scope} slug={slug} institute={ctx.ws.name}
      canContact={ctx.can("leads.view") && ctx.can("campaigns.send") && !ctx.support} />
  </>;
}
