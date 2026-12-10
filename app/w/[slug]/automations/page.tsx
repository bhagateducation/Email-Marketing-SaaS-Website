import Link from "next/link";
import { EmailNav } from "@/components/email-nav";
import { HELP } from "@/components/help";
import { Workflow as WorkflowIcon, BookOpen, ClipboardCheck, FileText, Layers, Package, Plus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { pj, q } from "@/lib/db";
import { limitsFor, usageFor, fmtLimit } from "@/lib/billing";
import { TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { autoMailAllowed, fmtDate, KINDS } from "@/lib/pure";
import { Chart, RankBars } from "@/components/charts";
import { daysOf } from "@/lib/range";
import { Mail as MailIcon } from "lucide-react";
import { zoneOffsetSql } from "@/lib/pure";
import { memo } from "@/lib/memo";
import { Badge, Card, Empty, Field, PageHeader, Select, Table, Tabs, Tile, Upgrade } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit, SwitchToggle, FilterMenu } from "@/components/client";
import { addRevenuePack, createWorkflow, retryJob, toggleWorkflow } from "@/app/actions/email";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Automations" };

export default async function Automations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; kind?: string }> }) {
  const { slug } = await params;
  const spx = await searchParams, tab = spx.tab ?? "";
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automations" points={["Welcome, follow-up and win-back emails", "Runs by itself on app events"]} />;
  const id = ctx.ws.id, base = `/${slug}/automations`, tz = ctx.ws.timezone;
  const flows = await q(
    `SELECT w.*, (SELECT COUNT(*) FROM workflow_runs r WHERE r.workflow_id=w.id AND r.is_test=0) runs,
       (SELECT COUNT(*) FROM workflow_runs r WHERE r.workflow_id=w.id AND r.status='running' AND r.is_test=0) running
     FROM workflows w WHERE w.workspace_id=? ORDER BY w.id`, [id]);
  const failed = await q("SELECT * FROM jobs WHERE workspace_id=? AND status='failed' ORDER BY id DESC LIMIT 50", [id]);
  const runs = tab === "runs" ? await q("SELECT r.*, w.name wf, l.email FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id LEFT JOIN leads l ON l.id=r.lead_id WHERE r.workspace_id=? ORDER BY r.id DESC LIMIT 100", [id]) : [];
  const kindOf = (w: Record<string, unknown>) => pj<{ kind?: string }>(w.trigger_config as string, {}).kind ?? "";
  const scope = await readScope();
  const want = spx.kind ?? (scope || "all"); // all | general | course | test | digital | other
  const shown = flows.filter((w) => want === "all" || (want === "general" ? !kindOf(w) : kindOf(w) === want));
  const TILE_ICON: Record<string, typeof Layers> = { all: Layers, general: WorkflowIcon, course: BookOpen, test: ClipboardCheck, digital: FileText, other: Package };
  const TILE_TONE: Record<string, string> = { all: "indigo", general: "slate", course: "emerald", test: "violet", digital: "amber", other: "sky" };
  const tiles: [string, string][] = [["all", "All"], ["general", "General (all products)"], ...KINDS];
  const [lim, use] = [await limitsFor(id), await usageFor(id)];
  // What the automations sent in the last 30 days: per day, and per workflow (test runs left out).
  const to30 = new Date(), from30 = new Date(+to30 - 30 * 864e5), d30 = daysOf(from30, to30, tz);
  const [perDay, perFlow] = !tab ? await memo(`ac|${id}|${d30[0]}`, 60_000, () => Promise.all([
    q(`SELECT DATE_FORMAT(CONVERT_TZ(m.created_at, '+00:00', ${zoneOffsetSql(tz, "m.created_at", from30, to30)}), '%Y-%m-%d') d, COALESCE(SUM(m.status='sent'),0) sent, COALESCE(SUM(m.status IN ('failed','bounced')),0) failed FROM messages m JOIN workflow_runs r ON r.id=m.run_id
       WHERE m.workspace_id=? AND r.is_test=0 AND m.created_at >= ? AND m.created_at < ? GROUP BY d`, [id, from30, to30]),
    q(`SELECT w.name label, COUNT(*) total, COALESCE(SUM(m.status='sent'),0) sent, COALESCE(SUM(m.opened_at IS NOT NULL),0) opened, COALESCE(SUM(m.clicked_at IS NOT NULL),0) clicked FROM messages m JOIN workflow_runs r ON r.id=m.run_id JOIN workflows w ON w.id=r.workflow_id
       WHERE m.workspace_id=? AND r.is_test=0 AND m.created_at >= ? AND m.created_at < ? GROUP BY w.id, w.name ORDER BY sent DESC LIMIT 8`, [id, from30, to30]),
  ])) : [[], []];
  const dayMap = new Map(perDay.map((r) => [String(r.d), r]));

  return (
    <>
      <PageHeader info={HELP.automations} icon={<WorkflowIcon />} tone="purple" title="Email campaigns · Workflows" desc={`${use.workflows} of ${fmtLimit(lim.workflows)} active workflows used`}>
        <ActionButton action={addRevenuePack.bind(null, slug)} className="btn" confirm="Add the ready-made sales automations as drafts? Nothing runs until you switch each one on.">Add revenue automations</ActionButton>
        <Modal label={<><Plus className="h-3.5 w-3.5" />New workflow</>} title="New workflow" className="btn-primary">
          <ActionForm action={createWorkflow.bind(null, slug)} className="space-y-3">
            <Select label="Start from" name="template" blank="Blank workflow" options={WORKFLOW_TEMPLATES.map((t) => [t.key, `${t.name} (${TRIGGERS[t.trigger_type].label})`] as [string, string])} />
            <Field label="Name" name="name" maxLength={160} hint="Leave empty to use the template name." />
            <Submit>Create draft</Submit>
          </ActionForm>
        </Modal>
              <FilterMenu bare />
      </PageHeader>
      <EmailNav slug={slug} section="campaigns" current={tab === "runs" ? "runs" : tab === "failed" ? "failed" : "workflows"} can={ctx.can} note={failed.length ? { failed: `(${failed.length}${failed.length === 50 ? "+" : ""})` } : undefined} />
      {!tab && (
        <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6" role="tablist" aria-label="Product type">
          {tiles.map(([k, label]) => {
            const mine = flows.filter((w) => k === "all" || (k === "general" ? !kindOf(w) : kindOf(w) === k)), on = mine.filter((w) => w.status === "active" && autoMailAllowed(ctx.ws.automail, w.trigger_type)).length;
            return (
              <Tile key={k} href={`${base}?kind=${k}`} on={want === k} label={label} icon={TILE_ICON[k] ?? Layers} tone={TILE_TONE[k] ?? "indigo"} count={mine.length} sub={`${on} switched on`} />
            );
          })}
        </div>
      )}
      {!tab && (perDay.length > 0 || perFlow.length > 0) && (
        <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
          <Card title="Emails sent by automations" icon={<MailIcon />} sub="Last 30 days, test runs left out">
            <Chart kind="stacked" per="day" labels={d30.map((d) => `${d.slice(8)}/${d.slice(5, 7)}`)} series={[{ name: "Delivered", color: "#10b981", values: d30.map((d) => Number(dayMap.get(d)?.sent ?? 0)) }, { name: "Failed", color: "#ef4444", values: d30.map((d) => Number(dayMap.get(d)?.failed ?? 0)) }]} />
          </Card>
          <Card title="Busiest automations" icon={<WorkflowIcon />} sub="Delivered in 30 days, with opens and clicks">
            {perFlow.length === 0 ? <Empty title="Nothing sent yet" /> : <RankBars share color="#2f56d6" data={perFlow.map((r) => ({ key: String(r.label), label: String(r.label), value: Number(r.sent), sub: `· ${Number(r.sent) ? Math.round((Number(r.opened) / Number(r.sent)) * 100) : 0}% opened · ${Number(r.sent) ? ((Number(r.clicked) / Number(r.sent)) * 100).toFixed(1) : 0}% clicked` }))} />}
          </Card>
        </div>
      )}
      <Card pad={false}>
        {tab === "runs" ? (
          runs.length === 0 ? <Empty title="No runs yet" desc="Runs appear here when a trigger fires for a lead." /> : (
            <Table head={["Workflow", "Lead", "Status", "Steps done", "Note", "Started"]}>
              {runs.map((r) => (
                <tr key={r.id}><td className="max-w-[200px]"><Link href={`${base}/${r.workflow_id}`} className="block truncate font-semibold text-ink hover:text-brand" title={r.wf}>{r.wf}</Link></td><td className="max-w-[200px] truncate" title={r.email ?? undefined}>{r.is_test ? "Test run" : r.email ?? "(removed)"}</td><td>{r.status === "manual" ? <Badge tone="orange">waiting for you</Badge> : <Badge>{r.status}</Badge>}</td><td>{r.step_index}</td><td className="max-w-[240px] truncate" title={r.note}>{r.note || "—"}</td><td className="whitespace-nowrap">{fmtDate(r.created_at, tz, true)}</td></tr>
              ))}
            </Table>
          )
        ) : tab === "failed" ? (
          failed.length === 0 ? <Empty title="No failed jobs" desc="Jobs that still fail after 4 attempts are listed here for review." /> : (
            <Table head={["Job", "Attempts", "Last error", "When", ""]}>
              {failed.map((j) => (
                <tr key={j.id}><td className="font-semibold text-ink">{String(j.type).replace(".", " ")}</td><td>{j.attempts}</td><td className="max-w-[320px] truncate" title={j.last_error}>{j.last_error}</td><td className="whitespace-nowrap">{fmtDate(j.created_at, tz, true)}</td>
                  <td><div className="flex justify-end gap-1.5"><ActionButton action={retryJob.bind(null, slug)} fields={{ id: j.id, intent: "retry" }}>Retry</ActionButton><ActionButton action={retryJob.bind(null, slug)} fields={{ id: j.id, intent: "dismiss" }}>Dismiss</ActionButton></div></td></tr>
              ))}
            </Table>
          )
        ) : shown.length === 0 ? <Empty title={flows.length ? "No automations in this group" : "No workflows yet"} desc="Start from a template: enquiry follow-up, demo reminders, batch launch, offer expiry or enrollment welcome." /> : (
          <Table head={["Workflow", "Trigger", "Product", "Runs now?", "Runs", "In progress", ""]}>
            {shown.map((w) => (
              <tr key={w.id}>
                <td className="max-w-[260px]"><Link href={`${base}/${w.id}`} className="block truncate font-semibold text-ink hover:text-brand" title={w.name}>{w.name}</Link>{w.status !== "draft" && w.steps !== w.draft_steps && <span className="text-[11px] text-amber-700">unpublished changes</span>}{pj<{ manual?: number }>(w.trigger_config as string, {}).manual ? <span className="block text-[11px] font-semibold text-amber-800">Send by hand</span> : null}</td>
                <td>{TRIGGERS[w.trigger_type]?.label}</td>
                <td>{kindOf(w) ? <Badge tone="gray">{KINDS.find(([k]) => k === kindOf(w))?.[1]}</Badge> : <span title="Runs for every product: courses, test series, digital and other. Open the editor and pick one product to limit it."><Badge tone="orange">All products (incl. test series)</Badge></span>}</td>
                <td>{(() => { const on = w.status === "active" && autoMailAllowed(ctx.ws.automail, w.trigger_type); return (
                  <div className="flex items-center gap-2"><SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: w.id }} on={on} label={`${w.name}: ${on ? "on" : "off"}`} confirmOn={kindOf(w) ? "Switch this automation on? It will email students for new events from now on." : "Switch this automation on? It runs for ALL products (courses, test series, digital, other). To email only course students, open the editor and set Product to Courses first."} />
                    <span className={`text-[12px] font-semibold ${on ? "text-emerald-700" : "text-mute"}`}>{on ? "ON" : w.status === "draft" ? "Draft" : "OFF"}</span></div>); })()}</td>
                <td>{w.runs}</td><td>{w.running}</td>
                <td className="text-right"><Link href={`${base}/${w.id}`} className="btn btn-sm">Open editor</Link></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
