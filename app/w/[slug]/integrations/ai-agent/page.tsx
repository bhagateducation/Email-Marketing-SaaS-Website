import Link from "next/link";
import { IntegrationGuide } from "@/components/integration-guide";
import { Bot, History, KeyRound, ListChecks, MessageSquareText, ShieldCheck } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { agentOf, agentTools } from "@/lib/agent-tools";
import { integrationStatus } from "@/lib/integration-status";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Table } from "@/components/ui";
import { ActionButton, CopyButton, SecretField, SwitchToggle } from "@/components/client";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { revealSecret, saveAgent } from "@/app/actions/account";

export const metadata = { title: "AI agent" };

const CAN: Record<string, [string, string]> = {
  get_business_summary: ["Read sales and signups", "How were my sales in the last 7 days, and which day was weakest?"],
  get_email_performance: ["Read email results", "Which numbers of my emails got worse this week?"],
  get_recommendations: ["Say what to do next", "What are the three things I should do today to get more sales?"],
  list_audiences: ["Count each student group", "Which group of students should I email first, and why?"],
  list_campaigns: ["Compare campaigns", "Which subject lines got the most clicks?"],
  get_delivery_problems: ["Explain failed emails", "Why did my emails fail, and how do I fix it?"],
  create_campaign_draft: ["Prepare a campaign draft", "Write an email in Hindi for students who cancelled a payment and save it as a draft."],
};

export default async function AiAgent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage"), agent = agentOf(ctx.ws), save = saveAgent.bind(null, slug);
  const [status, log] = await Promise.all([integrationStatus(ctx.ws), q("SELECT id, action, created_at FROM audit_logs WHERE workspace_id=? AND action LIKE 'agent.%' ORDER BY id DESC LIMIT 20", [ctx.ws.id])]);
  const me = status.find((x) => x.key === "agent")!;
  return (
    <>
      <PageHeader icon={<Bot />} tone="indigo" title="AI agent" desc="Ask Claude, ChatGPT or another AI agent about your business. It reads your numbers here and prepares campaign drafts for you.">

        <IntegrationGuide k="agent" label="AI agent" href={`/${slug}/integrations/ai-agent`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="agent" status={status} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Your private link" icon={<KeyRound />} actions={<Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge>}>
          {!agent ? (
            <div className="space-y-3 text-[12.5px]"><p>Create a link, then add it once in your AI agent. You can remove it at any time.</p><ActionButton action={save} fields={{ intent: "create" }} className="btn-primary">Create link</ActionButton></div>
          ) : (
            <div className="space-y-3 text-[12.5px]">
              <SecretField reveal={revealSecret.bind(null, slug, "agent")} label="Copy link" hint="Link hidden for safety" />
              <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Keep this link secret, like a password. Anyone who has it can read your business numbers.</p>
              <label className="flex items-center gap-2 font-semibold text-ink"><SwitchToggle action={save} fields={{ intent: agent.drafts ? "drafts_off" : "drafts_on" }} on={agent.drafts} label="Let the agent prepare drafts" />Let the agent prepare campaign drafts</label>
              <div className="flex flex-wrap gap-1.5">
                <ActionButton action={save} fields={{ intent: "rotate" }} confirm="Create a new link? The current one stops working immediately.">New link</ActionButton>
                <ActionButton action={save} fields={{ intent: "remove" }} className="btn btn-sm btn-danger" confirm="Remove the link? Your AI agent can no longer read anything.">Remove link</ActionButton>
              </div>
            </div>
          )}
        </Card>
        <Card title="What it can never do" icon={<ShieldCheck />}>
          <ul className="list-disc space-y-1.5 pl-5 text-[12.5px]">
            <li><b className="text-ink">Send an email.</b> A draft goes out only when a person opens it here and presses Send.</li>
            <li><b className="text-ink">See a student&apos;s name, email or phone.</b> It gets totals only.</li>
            <li><b className="text-ink">Change or delete</b> students, payments, ads or settings.</li>
            <li><b className="text-ink">See another business.</b> The link works for {ctx.ws.name} only.</li>
          </ul>
        </Card>
        <Card title="How to connect" icon={<ListChecks />}>
          <div className="space-y-3 text-[12.5px]">
            <div><b className="text-ink">Claude</b><ol className="mt-1 list-decimal space-y-0.5 pl-5"><li>On claude.ai open Customize, then Connectors.</li><li>Press Add custom connector and paste your link.</li><li>If it asks about sign-in, choose No sign-in, then press Add.</li></ol></div>
            <div><b className="text-ink">ChatGPT</b> (a paid plan, on the web)<ol className="mt-1 list-decimal space-y-0.5 pl-5"><li>Open Settings, then Apps, then Advanced settings, and switch on Developer mode.</li><li>Press Create app and paste your link as the server URL.</li><li>Set authentication to No authentication, then create it.</li></ol></div>
            <div><b className="text-ink">Any other agent</b><p className="mt-1">Add it as a remote MCP server (streamable HTTP) with no authentication.</p></div>
            <p className="hint">These menus belong to Claude and ChatGPT, so their names can change.</p>
          </div>
        </Card>
        <Card title="What to ask it" icon={<MessageSquareText />} pad={false}>
          <ul>{agentTools(agent ?? { token: "", drafts: true }).map((t) => CAN[t.name] && (
            <li key={t.name} className="flex items-center gap-3 border-t border-line/70 px-4 py-2.5 text-[12.5px]"><span className="min-w-0 flex-1"><b className="block text-ink">{CAN[t.name][0]}</b><span className="block text-copy">“{CAN[t.name][1]}”</span></span><CopyButton text={CAN[t.name][1]} label="Copy" /></li>
          ))}</ul>
        </Card>
      </div>
      <Card title="What your agent did" icon={<History />} sub="Latest 20" pad={false} className="mt-3">
        {log.length === 0 ? <Empty title="Not used yet" desc="Every time the agent reads numbers or saves a draft, it shows here." /> : (
          <Table head={["Action", "When"]}>{log.map((r) => { const k = String(r.action).slice(6); return <tr key={r.id}><td className="font-semibold text-ink">{CAN[k]?.[0] ?? k}</td><td>{fmtDate(r.created_at as Date, ctx.ws.timezone, true)}</td></tr>; })}</Table>
        )}
      </Card>
    </>
  );
}
