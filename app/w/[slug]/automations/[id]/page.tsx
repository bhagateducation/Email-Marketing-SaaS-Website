import Link from "next/link";
import { ArrowLeft, Workflow as WorkflowIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { wsPage } from "@/lib/auth";
import { one, q, pj } from "@/lib/db";
import { TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { autoMailAllowed } from "@/lib/pure";
import { Badge, Card, PageHeader, Upgrade } from "@/components/ui";
import { ActionButton, SwitchToggle } from "@/components/client";
import { WorkflowEditor } from "@/components/workflow-editor";
import { saveWorkflow, toggleWorkflow, uploadEmailImage, useRecommendedEmails } from "@/app/actions/email";

export const metadata = { title: "Workflow editor" };

export default async function Workflow({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automations" points={["Welcome, follow-up and win-back emails", "Runs by itself on app events"]} />;
  const wf = await one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [Number(id) || 0, ctx.ws.id]);
  if (!wf) notFound();
  const cfg = pj<{ course_id?: number; kind?: string; days_before?: number }>(wf.trigger_config, {});
  const courses = (await q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [ctx.ws.id])).map((c) => [c.id, c.name] as [number, string]);
  const action = saveWorkflow.bind(null, slug);
  // Same rule as the list: active but its email type or the main switch is off means nothing sends.
  const on = wf.status === "active" && autoMailAllowed(ctx.ws.automail, wf.trigger_type);
  return (
    <>
      <Link href={`/${slug}/automations`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All workflows</Link>
      <PageHeader icon={<WorkflowIcon />} tone="purple" title={wf.name} desc={wf.category === "welcome" ? "Welcome flow: keeps running after enrollment." : "Admissions flow: stops for a lead as soon as they enroll in the course."}>
        <Badge>{on ? "active" : wf.status === "draft" ? "draft" : "paused"}</Badge>
        {wf.status !== "draft" && wf.steps !== wf.draft_steps && <Badge tone="orange">unpublished changes</Badge>}
        {WORKFLOW_TEMPLATES.some((t) => t.name === wf.name && t.trigger_type === wf.trigger_type) && <ActionButton action={useRecommendedEmails.bind(null, slug)} fields={{ id: wf.id }} confirm="Replace this workflow's draft with the recommended steps and emails (payment link button, conversion message)? Your live version does not change until you publish." className="btn">Use recommended emails</ActionButton>}
        {(wf.status === "active" || wf.status === "paused") && <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: wf.id }} on={on} label={`${wf.name}: ${on ? "on" : "off"}`} confirmOn="Switch this automation on? It will email students for new events." />}
        <ActionButton action={action} fields={{ id: wf.id, intent: "delete" }} confirm="Delete this workflow? Runs in progress are cancelled." className="btn-danger">Delete</ActionButton>
      </PageHeader>
      <Card>
        <WorkflowEditor
          key={String(wf.draft_steps)}
          action={action}
          canPublish={ctx.access === "full"} upload={uploadEmailImage.bind(null, slug)} color={ctx.brand.color}
          triggers={Object.entries(TRIGGERS).map(([k, v]) => [k, v.label, v.hint] as [string, string, string])}
          courses={courses}
          wf={{ id: wf.id, name: wf.name, trigger_type: wf.trigger_type, status: wf.status, steps: pj(wf.draft_steps, []), course_id: cfg.course_id ?? "", kind: cfg.kind ?? "", days_before: cfg.days_before ?? 7 }}
        />
      </Card>
    </>
  );
}
