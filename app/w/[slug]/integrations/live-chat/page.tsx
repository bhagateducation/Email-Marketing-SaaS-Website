import { IntegrationGuide } from "@/components/integration-guide";
import { KeyRound, ListChecks, MessagesSquare, ShieldCheck } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { chatOf } from "@/lib/chat-link";
import { integrationStatus } from "@/lib/integration-status";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionButton, SecretField } from "@/components/client";
import { IntegrationsNav, STATE } from "@/components/integrations-nav";
import { revealSecret, saveChat } from "@/app/actions/account";

export const metadata = { title: "Live chat" };

export default async function LiveChat({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage"), link = chatOf(ctx.ws), save = saveChat.bind(null, slug);
  const status = await integrationStatus(ctx.ws), me = status.find((x) => x.key === "chat")!;
  return (
    <>
      <PageHeader icon={<MessagesSquare />} tone="teal" title="Live chat" desc="Show a student's courses, payments and refunds inside your chat panel.">
        <IntegrationGuide k="chat" label="Live chat" href={`/${slug}/integrations/live-chat`} />
      </PageHeader>
      <IntegrationsNav slug={slug} current="chat" status={status} />
      <div className="insight-grid">
        <Card title="Your private link" icon={<KeyRound />} actions={<Badge tone={STATE[me.state][1]}>{STATE[me.state][0]}</Badge>}>
          {!link ? (
            <div className="space-y-3 text-[13px]"><p>Create a link and a secret, then paste both once in your chat panel. You can remove them at any time.</p><ActionButton action={save} fields={{ intent: "create" }} className="btn-primary">Create link</ActionButton></div>
          ) : (
            <div className="space-y-3 text-[13px]">
              <div><span className="label">Link</span><SecretField reveal={revealSecret.bind(null, slug, "chat")} label="Copy link" hint="Link hidden for safety" /></div>
              <div><span className="label">Secret (sent in the X-Chat-Secret header)</span><SecretField reveal={revealSecret.bind(null, slug, "chat_secret")} label="Copy secret" hint="Secret hidden for safety" /></div>
              <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Keep both private. Anyone with them can look up a student by mobile number or email.</p>
              <div className="flex flex-wrap gap-1.5">
                <ActionButton action={save} fields={{ intent: "rotate" }} confirm="Create a new link and secret? The current ones stop working immediately.">New link and secret</ActionButton>
                <ActionButton action={save} fields={{ intent: "remove" }} className="btn btn-sm btn-danger" confirm="Remove the link? Your chat panel can no longer see student details.">Remove link</ActionButton>
              </div>
            </div>
          )}
        </Card>
        <Card title="What the chat panel can see" icon={<ShieldCheck />}>
          <ul className="divide-y divide-line text-[13px] [&>li]:py-2">
            <li><b className="text-ink">Courses and batches</b> a student bought, with date, amount and payment ID.</li>
            <li><b className="text-ink">Failed and cancelled payments</b> with date, and how many times.</li>
            <li><b className="text-ink">Refunds</b> and when they happened, and the signup date.</li>
            <li><b className="text-ink">Only one student per request,</b> found by mobile number, email or both. It cannot list students, change anything or send email.</li>
          </ul>
        </Card>
        <Card title="How to connect" icon={<ListChecks />}>
          <ol className="list-decimal space-y-1 pl-5 text-[13px]">
            <li>Press Create link, then copy the link and the secret.</li>
            <li>In your chat panel open any student&apos;s chat and find the <b>Course &amp; payments</b> card.</li>
            <li>Press Connect, paste the link and the secret, and choose <b>Fetch on click</b> (lightest on your server) or <b>Automatic</b>.</li>
            <li>Press Save. Then press Fetch details on a student.</li>
          </ol>
        </Card>
      </div>
    </>
  );
}
