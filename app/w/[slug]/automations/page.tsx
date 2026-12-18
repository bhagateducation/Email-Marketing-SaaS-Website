import Link from "@/components/panel-link";
import { EmailNav } from "@/components/email-nav";
import { HELP } from "@/components/help";
import { Workflow as WorkflowIcon, BookOpen, ClipboardCheck, FileText, Layers, Package, Plus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, pj, q, type Row } from "@/lib/db";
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
import { addRevenuePack, bulkWorkflows, createWorkflow, retryJob, toggleWorkflow } from "@/app/actions/email";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Automations" };

export default async function Automations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; kind?: string; trigger?: string; view?: string; page?: string }> }) {
  const { slug } = await params;
  const spx = await searchParams, tab = spx.tab ?? "";
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automations" points={["Welcome, follow-up and win-back emails", "Runs by itself on app events"]} />;
  const id = ctx.ws.id, base = `/${slug}/automations`, tz = ctx.ws.timezone;
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(spx.page) || 1))), per = 50;
  const insights = !tab && spx.view === "insights";
  // Run counts in one grouped pass over this business's runs, not two sub-queries per automation.
  const [workflows, runTotals] = tab === "runs" || tab === "failed" ? [[], []] : await Promise.all([
    q(`SELECT id, name, status, trigger_type, trigger_config, NOT (steps <=> draft_steps) changed
       FROM workflows WHERE workspace_id=? ORDER BY id`, [id]),
    memo(`workflow-counts|${id}`, 10_000, () => q(
      "SELECT workflow_id, COUNT(*) runs, SUM(status='running') running FROM workflow_runs WHERE workspace_id=? AND is_test=0 GROUP BY workflow_id", [id]), 30_000),
  ]);
  const totalsByWorkflow = new Map(runTotals.map((r) => [r.workflow_id, r]));
  const flows: Row[] = workflows.map((w) => ({ ...w, runs: totalsByWorkflow.get(w.id)?.runs ?? 0, running: totalsByWorkflow.get(w.id)?.running ?? 0 }));
  const [failed, runs, failedCount, runCount] = await Promise.all([
    tab === "failed" ? q("SELECT id, type, attempts, last_error, created_at FROM jobs WHERE workspace_id=? AND status='failed' ORDER BY id DESC LIMIT ? OFFSET ?", [id, per, (page - 1) * per]) : [],
    tab === "runs" ? q("SELECT r.id, r.workflow_id, r.is_test, r.status, r.step_index, r.note, r.created_at, w.name wf, l.email FROM workflow_runs r JOIN workflows w ON w.id=r.workflow_id LEFT JOIN leads l ON l.id=r.lead_id AND l.workspace_id=r.workspace_id WHERE r.workspace_id=? ORDER BY r.id DESC LIMIT ? OFFSET ?", [id, per, (page - 1) * per]) : [],
    one("SELECT COUNT(*) n FROM jobs WHERE workspace_id=? AND status='failed'", [id]),
    tab === "runs" ? one("SELECT COUNT(*) n FROM workflow_runs WHERE workspace_id=?", [id]) : null,
  ]);
  const kindOf = (w: Record<string, unknown>) => pj<{ kind?: string }>(w.trigger_config as string, {}).kind ?? "";
  const scope = await readScope();
  const want = spx.kind ?? (scope || "all"); // all | general | course | test | digital | other
  const inKind = flows.filter((w) => want === "all" || (want === "general" ? !kindOf(w) : kindOf(w) === want));
  // What starts them: a chip per trigger (with how many and how many are on), so a long list is filtered in one tap.
  const isOn = (w: Record<string, unknown>) => w.status === "active" && autoMailAllowed(ctx.ws.automail, String(w.trigger_type));
  const trig = spx.trigger && spx.trigger in TRIGGERS ? spx.trigger : "";
  const byTrigger = Object.keys(TRIGGERS).map((t) => ({ t, all: inKind.filter((w) => w.trigger_type === t) })).filter((x) => x.all.length);
  const shown = inKind.filter((w) => !trig || w.trigger_type === trig)
    .sort((a, b) => Number(isOn(b)) - Number(isOn(a)) || Object.keys(TRIGGERS).indexOf(String(a.trigger_type)) - Object.keys(TRIGGERS).indexOf(String(b.trigger_type)) || Number(a.id) - Number(b.id));
  const TILE_ICON: Record<string, typeof Layers> = { all: Layers, general: WorkflowIcon, course: BookOpen, test: ClipboardCheck, digital: FileText, other: Package };
  const TILE_TONE: Record<string, string> = { all: "indigo", general: "slate", course: "emerald", test: "violet", digital: "amber", other: "sky" };
  const tiles: [string, string][] = [["all", "All"], ["general", "General (all products)"], ...KINDS];
  const [lim, use] = [await limitsFor(id), await usageFor(id)];
  // What the automations sent in the last 30 days: per day, and per workflow (test runs left out).
  const to30 = new Date(), from30 = new Date(+to30 - 30 * 864e5), d30 = daysOf(from30, to30, tz);
  const [perDay, perFlow] = insights ? await memo(`ac|${id}|${d30[0]}`, 60_000, () => Promise.all([
    q(`SELECT DATE_FORMAT(CONVERT_TZ(m.created_at, '+00:00', ${zoneOffsetSql(tz, "m.created_at", from30, to30)}), '%Y-%m-%d') d, COALESCE(SUM(m.status='sent'),0) sent, COALESCE(SUM(m.status IN ('failed','bounced')),0) failed FROM messages m JOIN workflow_runs r ON r.id=m.run_id
       WHERE m.workspace_id=? AND r.is_test=0 AND m.created_at >= ? AND m.created_at < ? GROUP BY d`, [id, from30, to30]),
    q(`SELECT w.name label, COUNT(*) total, COALESCE(SUM(m.status='sent'),0) sent, COALESCE(SUM(m.opened_at IS NOT NULL),0) opened, COALESCE(SUM(m.clicked_at IS NOT NULL),0) clicked FROM messages m JOIN workflow_runs r ON r.id=m.run_id JOIN workflows w ON w.id=r.workflow_id
       WHERE m.workspace_id=? AND r.is_test=0 AND m.created_at >= ? AND m.created_at < ? GROUP BY w.id, w.name ORDER BY sent DESC LIMIT 8`, [id, from30, to30]),
  ])) : [[], []];
  const dayMap = new Map(perDay.map((r) => [String(r.d), r]));

  return (
    <>
      <PageHeader info={HELP.automations} icon={<WorkflowIcon />} tone="purple" title="Automations" desc={`${use.workflows} of ${fmtLimit(lim.workflows)} active workflows used`}>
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
      <EmailNav slug={slug} section="campaigns" current={tab === "runs" ? "runs" : tab === "failed" ? "failed" : "workflows"} can={ctx.can} note={Number(failedCount?.n) ? { failed: `(${Number(failedCount?.n).toLocaleString("en-IN")})` } : undefined} />
      {!tab && <nav className="seg-tabs" aria-label="Automation views">
        <Link href={`${base}?kind=${encodeURIComponent(want)}`} className="seg-tab" aria-current={!insights ? "page" : undefined}>Workflows</Link>
        <Link href={`${base}?kind=${encodeURIComponent(want)}&view=insights`} className="seg-tab" aria-current={insights ? "page" : undefined}>Insights</Link>
      </nav>}
      {!tab && (
        <div className="metric-grid mb-3" role="tablist" aria-label="Product type">
          {tiles.map(([k, label]) => {
            const mine = flows.filter((w) => k === "all" || (k === "general" ? !kindOf(w) : kindOf(w) === k)), on = mine.filter((w) => w.status === "active" && autoMailAllowed(ctx.ws.automail, w.trigger_type)).length;
            return (
              <Tile key={k} href={`${base}?kind=${k}`} on={want === k} label={label} icon={TILE_ICON[k] ?? Layers} tone={TILE_TONE[k] ?? "indigo"} count={mine.length} sub={`${on} switched on`} />
            );
          })}
        </div>
      )}
      {insights && (perDay.length > 0 || perFlow.length > 0) && (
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
                <tr key={r.id}><td className="max-w-[200px]"><Link href={`${base}/${r.workflow_id}`} className="block break-words font-semibold text-ink hover:text-brand" title={r.wf}>{r.wf}</Link></td><td className="max-w-[200px] break-words" title={r.email ?? undefined}>{r.is_test ? "Test run" : r.email ?? "(removed)"}</td><td>{r.status === "manual" ? <Badge tone="orange">waiting for you</Badge> : <Badge>{r.status}</Badge>}</td><td>{r.step_index}</td><td className="max-w-[240px] break-words" title={r.note}>{r.note || "—"}</td><td className="whitespace-nowrap">{fmtDate(r.created_at, tz, true)}</td></tr>
              ))}
            </Table>
          )
        ) : tab === "failed" ? (
          failed.length === 0 ? <Empty title="No failed jobs" desc="Jobs that still fail after 4 attempts are listed here for review." /> : (
            <Table head={["Job", "Attempts", "Last error", "When", ""]}>
              {failed.map((j) => (
                <tr key={j.id}><td className="font-semibold text-ink">{String(j.type).replace(".", " ")}</td><td>{j.attempts}</td><td className="max-w-[320px] break-words" title={j.last_error}>{j.last_error}</td><td className="whitespace-nowrap">{fmtDate(j.created_at, tz, true)}</td>
                  <td><div className="flex justify-end gap-1.5"><ActionButton action={retryJob.bind(null, slug)} fields={{ id: j.id, intent: "retry" }}>Retry</ActionButton><ActionButton action={retryJob.bind(null, slug)} fields={{ id: j.id, intent: "dismiss" }}>Dismiss</ActionButton></div></td></tr>
              ))}
            </Table>
          )
        ) : shown.length === 0 ? <Empty title={flows.length ? "No automations in this group" : "No workflows yet"} desc="Start from a template: enquiry follow-up, demo reminders, batch launch, offer expiry or enrollment welcome." /> : (
          <>
          {byTrigger.length > 1 && (
            <nav className="flex gap-1.5 overflow-x-auto border-b border-line/80 px-3 py-2.5" aria-label="Filter by what starts it">
              <Link href={`${base}?kind=${want}`} aria-current={!trig ? "page" : undefined} className="sub-pill">All · {inKind.length}</Link>
              {byTrigger.map(({ t, all }) => <Link key={t} href={`${base}?kind=${want}&trigger=${t}`} aria-current={trig === t ? "page" : undefined} className="sub-pill">{TRIGGERS[t as keyof typeof TRIGGERS].label} · {all.length}{all.some(isOn) && <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" title={`${all.filter(isOn).length} on`} />}</Link>)}
            </nav>
          )}
          <Table bulk={{ action: bulkWorkflows.bind(null, slug), noun: "automations", options: [["on", "Switch on"], ["off", "Switch off (cancels their waiting emails)"]] }} head={["Automation", "Starts when", "Products", "On / off", "Activity", ""]}>
            {shown.map((w) => {
              const on = isOn(w), kind = kindOf(w);
              return (
              <tr key={w.id} data-id={w.id}>
                <td className="max-w-[280px]"><Link href={`${base}/${w.id}`} className="block break-words font-semibold text-ink hover:text-brand" title={w.name}>{w.name}</Link>{w.status !== "draft" && !!Number(w.changed) && <span className="text-[11px] text-amber-700">unpublished changes</span>}{pj<{ manual?: number }>(w.trigger_config, {}).manual ? <span className="ml-1 text-[11px] text-mute">· manual</span> : null}</td>
                <td className="whitespace-nowrap">{TRIGGERS[w.trigger_type as keyof typeof TRIGGERS]?.label}</td>
                <td>{kind ? <Badge tone="blue">{KINDS.find(([k]) => k === kind)?.[1]}</Badge> : <span className="text-[12px] text-mute" title="Runs for every product: courses, test series, digital and other. Open the editor and pick one product to limit it.">All products</span>}</td>
                <td><div className="flex items-center gap-2"><SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: w.id }} on={on} label={`${w.name}: ${on ? "on" : "off"}`} confirmOn={kind ? "Switch this automation on? It will email students for new events from now on." : "Switch this automation on? It runs for every product, including test series. Pick one product in the editor to limit it."} />
                  <span className={`text-[12px] font-semibold ${on ? "text-emerald-700" : "text-mute"}`}>{on ? "On" : w.status === "draft" ? "Draft" : "Off"}</span></div></td>
                <td className="whitespace-nowrap text-[12.5px]">{Number(w.runs) ? <>{Number(w.runs).toLocaleString("en-IN")} students{Number(w.running) ? <span className="text-mute"> · {Number(w.running)} in progress</span> : null}</> : <span className="text-mute">Not run yet</span>}</td>
                <td className="text-right"><Link href={`${base}/${w.id}`} className="btn btn-sm">Edit</Link></td>
              </tr>
            ); })}
          </Table>
          </>
        )}
      </Card>
      {(tab === "runs" || tab === "failed") && Number(tab === "runs" ? runCount?.n : failedCount?.n) > per && <nav aria-label="Automation history pages" className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span>Page {page} of {Math.ceil(Number(tab === "runs" ? runCount?.n : failedCount?.n) / per)}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className="btn btn-sm" href={`${base}?tab=${tab}&page=${page - 1}`}>Previous</Link>}
          {page * per < Number(tab === "runs" ? runCount?.n : failedCount?.n) && <Link className="btn btn-sm" href={`${base}?tab=${tab}&page=${page + 1}`}>Next</Link>}
        </div>
      </nav>}
    </>
  );
}
