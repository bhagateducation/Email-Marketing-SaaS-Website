import Link from "@/components/panel-link";
import { ArrowLeft, Hand, Send, Workflow as WorkflowIcon } from "@/components/ico";
import { notFound } from "next/navigation";
import { wsPage } from "@/lib/auth";
import { layoutOverrides } from "@/lib/email-layouts";
import { one, q, pj } from "@/lib/db";
import { TRIGGERS, WORKFLOW_TEMPLATES, type Step } from "@/lib/domain";
import { spanOf } from "@/lib/range";
import { autoMailAllowed, sha256 } from "@/lib/pure";
import { Badge, Card, Check, PageHeader, Upgrade } from "@/components/ui";
import { ActionButton, ActionForm, Submit, SwitchToggle } from "@/components/client";
import { WorkflowEditor } from "@/components/workflow-editor";
import { applyStyleToAll, manualSend, saveWorkflow, toggleWorkflow, uploadEmailImage, useRecommendedEmails, workflowMode } from "@/app/actions/email";

export const metadata = { title: "Workflow editor" };

export default async function Workflow({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automations" points={["Welcome, follow-up and win-back emails", "Runs by itself on app events"]} />;
  const [wf, layouts, courseRows] = await Promise.all([
    one("SELECT * FROM workflows WHERE id=? AND workspace_id=?", [Number(id) || 0, ctx.ws.id]),
    layoutOverrides(),
    q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [ctx.ws.id]),
  ]);
  if (!wf) notFound();
  const cfg = pj<{ course_id?: number; kind?: string; days_before?: number; manual?: number; timer_hours?: number }>(wf.trigger_config, {});
  const manual = !!cfg.manual, tz = ctx.ws.timezone;
  // Students collected while "Send by hand" is on, per period, and how many of them already got each email.
  const periods = (["today", "yesterday", "7", "30"] as const).map((k) => spanOf({ range: k }, tz)!);
  const held = (await one(`SELECT COUNT(*) total, ${periods.map((_, i) => `SUM(created_at >= ? AND created_at < ?) c${i}`).join(", ")} FROM workflow_runs WHERE workspace_id=? AND workflow_id=? AND status='manual'`,
    [...periods.flatMap((p) => [p.from, p.to]), ctx.ws.id, wf.id])) ?? {};
  const got = new Map((Number(held.total) > 0 ? await q("SELECT SUBSTRING_INDEX(m.dedupe, ':', -1) k, COUNT(*) n FROM messages m JOIN workflow_runs r ON r.id=m.run_id WHERE m.workspace_id=? AND r.workflow_id=? AND r.status='manual' GROUP BY k", [ctx.ws.id, wf.id]) : []).map((r) => [String(r.k), Number(r.n)]));
  const emails = pj<Step[]>(wf.steps, []).map((st, i) => [i, st] as const).filter(([, st]) => st.type === "email") as (readonly [number, Extract<Step, { type: "email" }>])[];
  const courses = courseRows.map((c) => [c.id, c.name] as [number, string]);
  const action = saveWorkflow.bind(null, slug);
  // Same rule as the list: active but its email type or the main switch is off means nothing sends.
  const on = wf.status === "active" && autoMailAllowed(ctx.ws.automail, wf.trigger_type);
  // Sending by hand is the exception: its card leads only while it is in use, otherwise the steps come first.
  const first = manual || Number(held.total) > 0;
  const byHand = (
      <Card className={first ? "mb-3" : "mt-3"} title="How emails go out" icon={<Hand />}
        actions={<label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink"><SwitchToggle action={workflowMode.bind(null, slug)} fields={{ id: wf.id }} on={manual} label="Send by hand" confirmOn="Switch to sending by hand? New students are collected here and nobody is emailed until you press Send." confirmOff="Go back to automatic sending? New events will email students on this workflow's own timing." />Send by hand</label>}
        sub={manual ? "By hand: new students are collected here. Pick an email and a period, then press Send." : "Automatic (default): every email goes out by itself, on the waits set in the steps below."}>
        {(manual || Number(held.total) > 0) ? (
          <div className="space-y-3">
            <div className="metric-grid">
              {periods.map((p, i) => <div key={p.key} className="min-w-0 rounded-xl border border-line bg-page p-2.5"><div className="text-[11.5px] text-mute">Collected · {p.label}</div><div className="text-[18px] font-bold tabular-nums text-ink">{Number(held[`c${i}`] ?? 0).toLocaleString("en-IN")}</div></div>)}
            </div>
            {!manual && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-900">{Number(held.total).toLocaleString("en-IN")} students were collected while sending by hand was on. Send them their emails below; new events now go automatically.</p>}
            {emails.length === 0 ? <p className="text-[12.5px] text-mute">Publish this workflow first: manual sends use its published emails.</p> : (
              <ActionForm action={manualSend.bind(null, slug)} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <input type="hidden" name="id" value={wf.id} />
                <label className="block sm:col-span-2"><span className="label">Email to send</span>
                  <select name="step" className="input">{emails.map(([i, st], k) => <option key={i} value={i}>Email {k + 1}: {st.subject.slice(0, 70)} · sent to {(got.get(String(i)) ?? 0).toLocaleString("en-IN")} so far</option>)}</select>
                </label>
                <label className="block"><span className="label">Students collected</span>
                  <select name="range" defaultValue="today" className="input"><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
                </label>
                <div className="grid grid-cols-2 gap-1.5"><label className="block"><span className="label">Or dates (used instead): from</span><input name="from" type="date" className="input" /></label><label className="block"><span className="label">to</span><input name="to" type="date" className="input" /></label></div>
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
                  <Check name="skip_bought" defaultChecked label="Skip students who have bought since" />
                  <Submit className="btn-primary ml-auto" confirm="Send this email now to every collected student in that period? Each student gets each email only once."><Send className="h-3.5 w-3.5" />Send now</Submit>
                </div>
              </ActionForm>
            )}
            <p className="text-[11.5px] text-mute">Each student gets each email once, even if you press Send again. The account switch on Live sending, consent and unsubscribes still apply.</p>
          </div>
        ) : <p className="text-[12.5px] text-copy">Switch on <b className="text-ink">Send by hand</b> to decide yourself when this workflow&apos;s emails go: at a fixed time, for students from a day or several days. You can use it for any workflow, for example one for test series and another for courses.</p>}
      </Card>
  );
  return (
    <>
      <Link href={`/${slug}/automations`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All automations</Link>
      <PageHeader icon={<WorkflowIcon />} tone="violet" title={wf.name} desc={wf.category === "welcome" ? "Keeps running after the student buys." : "Stops for a student as soon as they buy the course."}>
        <Badge>{on ? "active" : wf.status === "draft" ? "draft" : "paused"}</Badge>
        {wf.status !== "draft" && wf.steps !== wf.draft_steps && <Badge tone="orange">unpublished changes</Badge>}
        {(() => {
          // Switch: on = the draft holds the recommended steps and emails (new Soft Pastel designs); off = back to the published version.
          const rec = WORKFLOW_TEMPLATES.find((t) => t.name === wf.name && t.trigger_type === wf.trigger_type);
          return rec && <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink"><SwitchToggle action={useRecommendedEmails.bind(null, slug)} fields={{ id: wf.id }} on={wf.draft_steps === JSON.stringify(rec.steps)} label="Recommended emails" confirmOn="इस workflow के draft में recommended steps और emails (नया Soft Pastel design, payment link button) डालें? Publish करने तक students के लिए कुछ नहीं बदलेगा।" confirmOff="Draft को published version पर वापस ले आएँ?" />Recommended emails</label>;
        })()}
        {(wf.status === "active" || wf.status === "paused") && <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: wf.id }} on={on} label={`${wf.name}: ${on ? "on" : "off"}`} confirmOn="Switch this automation on? It will email students for new events." />}
        <ActionButton action={action} fields={{ id: wf.id, intent: "delete" }} confirm="Delete this workflow? Runs in progress are cancelled." className="btn-danger">Delete</ActionButton>
      </PageHeader>
      {first && byHand}
      <Card>
        <WorkflowEditor
          key={sha256(String(wf.draft_steps))}
          action={action}
          restyle={ctx.can("automations.manage") ? applyStyleToAll.bind(null, slug) : undefined}
          canPublish={ctx.access === "full"} upload={uploadEmailImage.bind(null, slug)} color={ctx.brand.color} brand={{ name: ctx.ws.name, logo: ctx.brand.logo || ctx.brand.icon, phone: ctx.brand.phone, website: ctx.brand.website, tagline: ctx.brand.mail?.foot?.tagline || ctx.brand.tagline }} layouts={layouts}
          triggers={Object.entries(TRIGGERS).map(([k, v]) => [k, v.label, v.hint] as [string, string, string])}
          courses={courses}
          wf={{ id: wf.id, name: wf.name, trigger_type: wf.trigger_type, status: wf.status, steps: pj(wf.draft_steps, []), course_id: cfg.course_id ?? "", kind: cfg.kind ?? "", days_before: cfg.days_before ?? 7, timer_hours: cfg.timer_hours ?? 2 }}
        />
      </Card>
      {!first && byHand}
    </>
  );
}
