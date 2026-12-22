import { Suspense } from "react";
import { memo } from "@/lib/memo";
import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { AlertTriangle, CheckCircle2, Info, ToggleRight as ToggleRightIcon } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { EmailNav } from "@/components/email-nav";
import { q } from "@/lib/db";
import { TRIGGERS } from "@/lib/domain";
import { readAutoMail } from "@/lib/pure";
import { Badge, Card, Check, PageHeader, Stat, Table, Upgrade } from "@/components/ui";
import { ActionForm, Submit, SwitchToggle } from "@/components/client";
import { saveAutoMail, toggleWorkflow } from "@/app/actions/email";

export const metadata = { title: "Email automation" };

export default async function EmailAutomation({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automatic emails" points={["Switch each automatic email on or off"]} />;
  const am = readAutoMail(ctx.ws.automail);
  const flows = await q("SELECT id, name, trigger_type, status FROM workflows WHERE workspace_id=? ORDER BY name", [ctx.ws.id]);
  const sent = memo(`auto-email-counts|${ctx.ws.id}`, 30_000, async () => new Map((await q(
    `SELECT w.trigger_type t, COUNT(*) n FROM messages m JOIN workflow_runs r ON r.id=m.run_id JOIN workflows w ON w.id=r.workflow_id
     WHERE m.workspace_id=? AND m.status='sent' AND r.is_test=0 AND m.sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) GROUP BY w.trigger_type`, [ctx.ws.id])).map((r) => [String(r.t), Number(r.n)])), 60_000);
  const live = am.on && Object.values(am.types).some(Boolean);

  return (
    <>
      <PageHeader info={HELP.emailAutomation} icon={<ToggleRightIcon />} tone="green" title="Email campaigns · Automatic email switches" desc="Choose which emails go out automatically. Nothing is sent automatically until you switch it on here." />
      <EmailNav slug={slug} section="campaigns" current="switches" can={ctx.can} />
      <div className="metric-grid mb-3">
        <Stat label="Email sending" value={live ? "On" : "Off"} tone={live ? "green" : "orange"} />
        <Stat label="Enabled types" value={Object.values(am.types).filter(Boolean).length} />
        <Stat label="Workflows" value={flows.length} tone="purple" />
        <Suspense fallback={<Stat label="Sent in 30 days" value="…" tone="green" />}><SentTotal sent={sent} /></Suspense>
      </div>
      <ActionForm action={saveAutoMail.bind(null, slug)} className="space-y-3">
        <Card title="Main switch" actions={<Badge tone={live ? "green" : "orange"}>{live ? "Emails ON" : "Emails OFF"}</Badge>}>
          <Check toggle name="on" value="1" defaultChecked={am.on} label={<><b className="text-ink">Send automatic emails</b> for the types switched on below. Switch off to stop every automatic email at once.</>} />
          <p className={`mt-2 flex items-center gap-1.5 text-[12px] font-medium ${live ? "text-emerald-700" : "text-amber-800"}`} role="status">
            {live ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            {live ? "Automatic emails are ON for the types switched on below." : "Automatic emails are OFF. No student receives an automatic email until you turn them on and switch on a type."}
          </p>
        </Card>
        <Card title="Email types" pad={false} info={<ul><li>One switch per kind of event that can start a workflow, such as a signup or a cancelled payment. Press Save after changing switches.</li><li><b>Automations</b>: the workflows of that kind; the word beside each says if it is really sending now.</li><li><b>Sent (30 days)</b>: emails delivered by those workflows in the last 30 days, test runs left out.</li></ul>}>
          <Table head={["Send", "When it sends", "Automations", "Sent (30 days)"]}>
            {Object.entries(TRIGGERS).map(([key, t]) => {
              const mine = flows.filter((f) => f.trigger_type === key);
              return (
                <tr key={key}>
                  <td className="w-[70px]"><input type="checkbox" role="switch" name={`t:${key}`} value="1" defaultChecked={am.types[key] === true} aria-label={`Send ${t.label} emails`} className="switch" /></td>
                  <td><div className="font-semibold text-ink">{t.label}</div><div className="text-[11.5px] text-mute">{t.hint}</div></td>
                  <td className="min-w-[160px]">
                    {mine.length === 0 ? <span className="text-mute">None set up</span> : mine.map((f) => (
                      // Each automation has its own switch here too (it saves at once); the row's type switch above still needs Save.
                      <div key={f.id} className="flex items-center gap-2 py-0.5">{(() => { const on = f.status === "active" && am.on && am.types[key] === true; return (<>
                        {ctx.can("automations.manage") && <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: f.id }} on={f.status === "active"} label={`${f.name}: ${f.status === "active" ? "on" : "off"}`} />}
                        <Link href={`/${slug}/automations/${f.id}`} className="break-words text-brand hover:underline">{f.name}</Link>
                        <span className={`shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold ${on ? "bg-emerald-50 text-emerald-700" : f.status === "active" ? "bg-amber-50 text-amber-800" : "text-mute"}`} title={f.status === "active" && !on ? "Automation on है, पर ऊपर इसका email type या main switch off है" : undefined}>{on ? "● Active" : f.status === "active" ? "Type off" : f.status === "draft" ? "Draft" : "OFF"}</span>
                      </>); })()}</div>
                    ))}
                  </td>
                  <td className="tabular-nums"><Suspense fallback="…"><SentCount sent={sent} type={key} /></Suspense></td>
                </tr>
              );
            })}
          </Table>
        </Card>
        <Submit>Save</Submit>
      </ActionForm>
      <Card title="Good to know" icon={<Info />} className="mt-3">
        <ul className="list-disc space-y-1 pl-5 text-[12.5px]">
          <li>Each automation&apos;s own switch (beside its name) saves at once. The main switch and the email type switches need Save.</li>
          <li>An email goes out only when the main switch is on, its type is switched on, <b>and</b> its automation is active.</li>
          <li>Events that arrive while a type is off do not start that automation later. Turning a type off also stops runs already waiting and cancels their queued emails.</li>
          <li>Campaigns are never automatic: they send only when you press Send or schedule them. “Send test” always works.</li>
          <li>Account emails (verify email, password reset, team invite, password changed) are always sent, because sign-in needs them.</li>
        </ul>
      </Card>
    </>
  );
}

async function SentTotal({ sent }: { sent: Promise<Map<string, number>> }) {
  const counts = await sent;
  return <Stat label="Sent in 30 days" value={[...counts.values()].reduce((a, b) => a + b, 0).toLocaleString("en-IN")} tone="green" />;
}

async function SentCount({ sent, type }: { sent: Promise<Map<string, number>>; type: string }) {
  return (await sent).get(type)?.toLocaleString("en-IN") ?? "0";
}
