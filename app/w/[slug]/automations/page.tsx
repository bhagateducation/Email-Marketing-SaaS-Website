import Link from "@/components/panel-link";
import { EmailNav } from "@/components/email-nav";
import { HELP } from "@/components/help";
import { Workflow as WorkflowIcon, Plus, Search, TriangleAlert } from "@/components/ico";
import { FlowLine } from "@/components/flow-line";
import { NewAutomation } from "@/components/new-automation";
import { BulkSwitch } from "@/components/bulk-switch";
import { flowOf, liteSteps } from "@/lib/flow";
import { wsPage } from "@/lib/auth";
import { one, pj, q, type Row } from "@/lib/db";
import { limitsFor, usageFor, fmtLimit } from "@/lib/billing";
import { TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { autoMailAllowed, fmtDate, KINDS } from "@/lib/pure";
import { Chart, RankBars } from "@/components/charts";
import { daysOf } from "@/lib/range";
import { Mail as MailIcon } from "@/components/ico";
import { zoneOffsetSql } from "@/lib/pure";
import { memo } from "@/lib/memo";
import { Badge, Card, Empty, PageHeader, Table, Tabs, Upgrade } from "@/components/ui";
import { ActionButton, JumpSelect, Modal, MoreMenu, SwitchToggle } from "@/components/client";
import { bulkWorkflows, createWorkflow, retryJob, toggleWorkflow } from "@/app/actions/email";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Automations" };

// The shape of each automation (which steps, how long the waits are) without its email bodies: those can be 30 KB each.
const FLOW_SQL = ["type", "mode", "amount", "unit", "days", "time", "hours", "field", "op", "value", "tag", "status"].map((k) => `JSON_EXTRACT(draft_steps, '$[*].${k}') f_${k}`).join(", ");

export default async function Automations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; kind?: string; show?: string; q?: string; view?: string; page?: string }> }) {
  const { slug } = await params;
  const spx = await searchParams, tab = spx.tab ?? "";
  const ctx = await wsPage(slug, "automations.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Automations" points={["Welcome, follow-up and win-back emails", "Runs by itself on app events"]} />;
  const id = ctx.ws.id, base = `/${slug}/automations`, tz = ctx.ws.timezone;
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(spx.page) || 1))), per = 50;
  const insights = !tab && spx.view === "insights";
  // Run counts in one grouped pass over this business's runs, not two sub-queries per automation.
  const [workflows, runTotals] = tab === "runs" || tab === "failed" ? [[], []] : await Promise.all([
    q(`SELECT id, name, status, trigger_type, trigger_config, NOT (steps <=> draft_steps) changed, ${FLOW_SQL}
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
  const isOn = (w: Record<string, unknown>) => w.status === "active" && autoMailAllowed(ctx.ws.automail, String(w.trigger_type));
  const show = spx.show === "on" || spx.show === "off" ? spx.show : "", find = (spx.q ?? "").trim().slice(0, 80), onCount = inKind.filter(isOn).length;
  const shown = inKind.filter((w) => (!show || isOn(w) === (show === "on")) && (!find || String(w.name).toLowerCase().includes(find.toLowerCase())));
  // One group per starting event, in the order the events happen to a student; inside a group the ones that are on come first.
  const groups = Object.entries(TRIGGERS).map(([t, d]) => ({ t, ...d, all: shown.filter((w) => w.trigger_type === t).sort((a, b) => Number(isOn(b)) - Number(isOn(a)) || Number(a.id) - Number(b.id)) })).filter((g) => g.all.length);
  const blocked = inKind.filter((w) => w.status === "active" && !isOn(w)).length;
  const href = (x: Record<string, string>) => `${base}?${new URLSearchParams(Object.entries({ kind: want === "all" ? "" : want, show, q: find, ...x }).filter(([, v]) => v))}`;
  const bitsOf = (w: Row) => { const a = <T,>(k: string) => pj<T[]>(w[`f_${k}`], []); return flowOf(liteSteps(a<string>("type"), { mode: a("mode"), amount: a("amount"), unit: a("unit"), days: a("days"), time: a("time"), hours: a("hours"), field: a("field"), op: a("op"), value: a("value"), tag: a("tag"), status: a("status") })); };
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
      <PageHeader info={HELP.automations} icon={<WorkflowIcon />} tone="violet" title="Automations" desc={`Emails that send themselves when something happens. ${use.workflows} of ${fmtLimit(lim.workflows)} switched on.`}>
        <Modal label={<><Plus className="h-3.5 w-3.5" />New automation</>} title="New automation" className="btn-primary" wide>
          <NewAutomation action={createWorkflow.bind(null, slug)} starters={WORKFLOW_TEMPLATES.map((t) => ({ key: t.key, name: t.name, trigger: TRIGGERS[t.trigger_type].label, bits: flowOf(t.steps as never) }))} />
        </Modal>
      </PageHeader>
      <EmailNav slug={slug} section="automations" current={tab === "runs" || tab === "failed" ? "runs" : insights ? "insights" : "workflows"} can={ctx.can} />
      {(tab === "runs" || tab === "failed") && Number(failedCount?.n) > 0 && <Tabs label="Activity" active={tab} items={[{ key: "runs", href: `${base}?tab=runs`, label: "Students in automations" }, { key: "failed", href: `${base}?tab=failed`, label: `Failed jobs (${Number(failedCount?.n).toLocaleString("en-IN")})` }]} />}
      {!tab && !insights && blocked > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="status"><TriangleAlert className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1"><b>{blocked} automation{blocked === 1 ? " is" : "s are"} switched on but not sending</b>, because automatic emails or that email type are off.</span><Link href={`/${slug}/email-automation`} className="btn btn-sm">Open On / off</Link></div>
      )}
      {insights && perDay.length === 0 && perFlow.length === 0 && <Card><Empty title="No automatic email in the last 30 days" desc="Switch an automation on. What it sends, and who opens and clicks, shows here." /></Card>}
      {insights && (perDay.length > 0 || perFlow.length > 0) && (
        <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
          <Card title="Emails sent by automations" icon={<MailIcon />} sub="Last 30 days, test runs left out">
            <Chart kind="stacked" per="day" labels={d30.map((d) => `${d.slice(8)}/${d.slice(5, 7)}`)} series={[{ name: "Delivered", color: "#0f8a4b", values: d30.map((d) => Number(dayMap.get(d)?.sent ?? 0)) }, { name: "Failed", color: "#c0392b", values: d30.map((d) => Number(dayMap.get(d)?.failed ?? 0)) }]} />
          </Card>
          <Card title="Busiest automations" icon={<WorkflowIcon />} sub="Delivered in 30 days, with opens and clicks">
            {perFlow.length === 0 ? <Empty title="Nothing sent yet" /> : <RankBars share color="#0d5bf0" data={perFlow.map((r) => ({ key: String(r.label), label: String(r.label), value: Number(r.sent), sub: `· ${Number(r.sent) ? Math.round((Number(r.opened) / Number(r.sent)) * 100) : 0}% opened · ${Number(r.sent) ? ((Number(r.clicked) / Number(r.sent)) * 100).toFixed(1) : 0}% clicked` }))} />}
          </Card>
        </div>
      )}
      {!insights && <Card pad={false}>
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
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <nav className="sub-pills" aria-label="Show">{([["", `All ${inKind.length}`], ["on", `On ${onCount}`], ["off", `Off ${inKind.length - onCount}`]] as const).map(([k, l]) => <Link key={k} href={href({ show: k })} aria-current={show === k ? "page" : undefined} className="sub-pill">{l}</Link>)}</nav>
              <form className="flex min-w-[220px] flex-1 items-center gap-2" role="search">
                {want !== "all" && <input type="hidden" name="kind" value={want} />}{show && <input type="hidden" name="show" value={show} />}
                <label className="relative min-w-0 flex-1"><span className="sr-only">Search automations</span><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input name="q" defaultValue={find} placeholder="Search automations" className="input pl-8" /></label>
              </form>
              <JumpSelect label="Product" value={href({ kind: want })} options={([["all", "All products"], ["general", "General"], ...KINDS] as [string, string][]).map(([k, l]) => [href({ kind: k }), l])} />
            </div>
            {shown.length === 0 ? <Empty title={flows.length ? "No automation matches" : "No automations yet"} desc={flows.length ? "Clear the search or choose another product." : "Press New automation and pick a ready-made one: welcome, demo follow-up, payment recovery, renewal and more."} /> : groups.map((g) => (
              <section key={g.t} className="auto-group" aria-label={g.label}>
                <h3>{g.label}<small className="max-sm:hidden">{g.hint}</small><span className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-mute">{g.all.filter(isOn).length} of {g.all.length} on
                  <MoreMenu label={`${g.label}: switch all`}>{(["on", "off"] as const).map((op) => <BulkSwitch key={op} action={bulkWorkflows.bind(null, slug)} ids={g.all.map((w) => Number(w.id))} op={op} name={g.label} />)}</MoreMenu></span></h3>
                {g.all.map((w) => {
                  const on = isOn(w), kind = kindOf(w), cfg = pj<{ manual?: number }>(w.trigger_config, {});
                  return (
                    <div key={w.id} className="auto-row">
                      <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: w.id }} on={on} label={`${w.name}: ${on ? "on" : "off"}`} confirmOn={kind ? "Switch this automation on? It will email students for new events from now on." : "Switch this automation on? It runs for every product, including test series. Pick one product in the editor to limit it."} />
                      <div className="grid min-w-0 gap-1.5">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><Link href={`${base}/${w.id}`} className="min-w-0 break-words text-[13.5px] font-semibold text-ink hover:text-brand">{w.name}</Link>
                          {kind && <Badge tone="gray">{KINDS.find(([k]) => k === kind)?.[1]}</Badge>}{w.status === "draft" && <Badge tone="gray">Draft</Badge>}{!!cfg.manual && <Badge tone="gray">Sent by hand</Badge>}{w.status !== "draft" && !!Number(w.changed) && <Badge tone="orange">Unpublished changes</Badge>}</div>
                        <FlowLine bits={bitsOf(w)} />
                      </div>
                      <div className="auto-row__nums">{Number(w.runs) > 0 && <><span><b>{Number(w.runs).toLocaleString("en-IN")}</b>students</span><span><b>{Number(w.running).toLocaleString("en-IN")}</b>in progress</span></>}</div>
                      <Link href={`${base}/${w.id}`} className="btn btn-sm">Edit</Link>
                    </div>
                  );
                })}
              </section>
            ))}
          </>
        )}
      </Card>}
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
