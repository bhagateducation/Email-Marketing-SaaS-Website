"use client";
import { EmailToolbar } from "./email-toolbar";
import { EmailEditor } from "./email-editor";
import type { DesignBrand } from "./pastel-designer";
import { restyle as restyleHtml, type LayoutOverrides, type Style } from "@/lib/pastel";
import { kitForTrigger } from "@/lib/pastel-kits";
import { KINDS as PRODUCT_KINDS } from "@/lib/kinds";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Clock, GitBranch, Mail, Plus, Tag, Trash2, UserCheck, Zap } from "@/components/ico";
import { bitOf, startsAfter } from "@/lib/flow";
import { ActionForm, toast, type Result } from "./client";
import { LabelIcon } from "./icons";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Step = Record<string, any>;
const KINDS: [string, string, typeof Mail, string, Step][] = [
  ["email", "Send email", Mail, "var(--gem-blue)", { type: "email", subject: "", html: "<p>Hi {{first_name|there}},</p>" }],
  ["delay", "Wait", Clock, "var(--gem-amber)", { type: "delay", mode: "for", amount: 1, unit: "days" }],
  ["condition", "Continue only if", GitBranch, "var(--gem-violet)", { type: "condition", field: "enrolled", op: "is_not", value: "yes" }],
  ["tag", "Add tag", Tag, "var(--gem-gray)", { type: "tag", tag: "" }],
  ["status", "Set status", UserCheck, "var(--gem-green)", { type: "status", status: "contacted" }],
];
const STATUSES = ["new", "contacted", "qualified", "demo", "enrolled", "lost"];

/** Visual top-to-bottom builder: trigger card, then steps joined by connectors.
 *  shortcut: conditions gate the rest of the flow rather than branching; upgrade to a tree if "else" paths are needed. */
export function WorkflowEditor({ action, restyle, wf, triggers, courses, canPublish, upload, color, brand, layouts }: {
  restyle?: (p: Result, fd: FormData) => Promise<Result>;
  upload?: Parameters<typeof EmailToolbar>[0]["upload"]; color?: string; brand?: DesignBrand; layouts?: LayoutOverrides;
  action: (p: Result, fd: FormData) => Promise<Result>;
  wf: { id: number; name: string; trigger_type: string; status: string; steps: Step[]; course_id: number | ""; kind: string; days_before: number; timer_hours?: number };
  triggers: [string, string, string][]; courses: [number, string][]; canPublish: boolean;
}) {
  // Keep each designer attached to its own step when moving or removing cards.
  // These keys are local to the editor and never become part of the saved workflow.
  const nextKey = useRef(wf.steps.length);
  const [steps, setSteps] = useState(() => wf.steps.map((step, key) => ({ key, step })));
  const [trig, setTrig] = useState(wf.trigger_type);
  const [open, setOpen] = useState<number | null>(wf.steps.length === 1 ? 0 : null); // the one step being edited; the rest are one line each
  const [ver, setVer] = useState(0); // remounts the email designers after their HTML is replaced from outside
  // One email's style on every email of this workflow (saved with Save) and, on the server, of every other workflow.
  const applyStyle = async (style: Style) => {
    if (!restyle || !confirm("इस email का style और tiles (colours, sizes, alignment, tiles, button, header) इस workflow की सब emails और बाकी सब workflows की emails पर लग जाएगा। Heading और message नहीं बदलेंगे। आगे बढ़ें?")) return;
    setSteps((all) => all.map(({ key, step }) => ({ key, step: step.type === "email" ? { ...step, html: restyleHtml(String(step.html ?? ""), style, layouts) } : step })));
    setVer((v) => v + 1);
    const fd = new FormData(); fd.set("style", JSON.stringify(style)); fd.set("except", String(wf.id));
    toast(await restyle(undefined, fd));
  };
  const set = (i: number, patch: Step) => {
    const key = steps[i].key;
    setSteps((all) => all.map((row) => row.key === key ? { key, step: { ...row.step, ...patch } } : row));
  };
  const move = (i: number, by: number) => { const n = [...steps]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x); setSteps(n); };
  const add = (i: number, kind: string) => { const n = [...steps], key = nextKey.current++; setOpen(key); n.splice(i, 0, { key, step: { ...KINDS.find((k) => k[0] === kind)![4] } }); setSteps(n); };

  const Adder = ({ at }: { at: number }) => (
    <div className="flex flex-col items-center">
      <span className="h-3 w-px bg-line" aria-hidden />
      <details className="group relative">
        <summary className="mx-auto flex size-9 cursor-pointer before:!hidden list-none items-center justify-center rounded-full border border-line bg-white text-ink hover:border-brand hover:text-brand" aria-label="Add step here"><Plus className="h-3.5 w-3.5" /></summary>
        <div className="relative z-40 mt-1 w-44 @[480px]/flow:absolute @[480px]/flow:left-1/2 @[480px]/flow:-translate-x-1/2 rounded-xl border border-line bg-white p-1 shadow-pop">
          {KINDS.map(([k, label, Icon, bg]) => (
            <button key={k} type="button" className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink hover:bg-gray-50" onClick={(e) => { add(at, k); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }}>
              <span className="grid h-6 w-6 place-items-center rounded-md text-white" style={{ background: bg }}><Icon className="h-3.5 w-3.5" /></span>{label}
            </button>
          ))}
        </div>
      </details>
      <span className="h-3 w-px bg-line" aria-hidden />
    </div>
  );

  const when = startsAfter(steps.map(({ step }) => step) as never), summary = (s: Step) => s.type === "email" ? String(s.subject || "No subject yet") : bitOf(s as never).label;
  return (
    <ActionForm action={action} className="@container/flow min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <input type="hidden" name="id" value={wf.id} />
      <input type="hidden" name="steps" value={JSON.stringify(steps.map(({ step }) => step))} />
      <div className="grid min-w-0 items-start gap-4 @[860px]/flow:grid-cols-[320px_minmax(0,1fr)] @[860px]/flow:gap-6">
        <div className="min-w-0 space-y-3">
        <label className="block"><span className="label"><LabelIcon text="Workflow name" />Workflow name<span className="text-red-600"> *</span></span><input name="name" defaultValue={wf.name} maxLength={160} required className="input" /></label>
        <div className="rounded-xl border border-line bg-[var(--card2)] p-3">
          <div className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-ink"><span className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--gem-green)] text-white"><Zap className="h-4 w-4" /></span>Starts when</div>
          <select name="trigger_type" value={trig} onChange={(e) => setTrig(e.target.value)} className="input" aria-label="Trigger">
            {triggers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <p className="hint">{triggers.find((t) => t[0] === trig)?.[2]}</p>
          <div className="mt-2 grid grid-cols-1 gap-2.5 @[480px]/flow:grid-cols-2 @[860px]/flow:grid-cols-1 [&>*]:min-w-0">
            <label className="block"><span className="label"><LabelIcon text="Only for course" />Only for course</span>
              <select name="trigger_course_id" defaultValue={wf.course_id} className="input"><option value="">Any course</option>{courses.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
            </label>
            <label className="block"><span className="label"><LabelIcon text="Only for product type" />Only for product type</span>
              <select name="trigger_kind" defaultValue={wf.kind} className="input"><option value="">All products</option>{PRODUCT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label className="block"><span className="label"><LabelIcon text="Live timer in emails" />Live timer in emails (hours)</span><input name="timer_hours" type="number" min={0.25} max={168} step={0.25} defaultValue={wf.timer_hours ?? 2} className="input" /><span className="hint block">Emails with a timer count down HH:MM:SS from when each one is sent. Default 2 hours.</span></label>
            {trig === "batch.launch" && <label className="block"><span className="label"><LabelIcon text="Days before batch start" />Days before batch start</span><input name="days_before" type="number" min={1} max={60} defaultValue={wf.days_before} className="input" /></label>}
          </div>
        </div>
        </div>
        <div className="min-w-0">
        <div className="mb-1 flex flex-wrap items-baseline gap-x-2"><h3 className="text-[14px] font-bold text-ink">What happens</h3><span className="text-[12px] text-mute">{steps.length ? `${steps.length} step${steps.length === 1 ? "" : "s"}, ${steps.filter(({ step }) => step.type === "email").length} email${steps.filter(({ step }) => step.type === "email").length === 1 ? "" : "s"}. Press a step to change it.` : "Press + to add the first step."}</span></div>
        {steps.map(({ key, step: s }, i) => {
          const [, label, Icon, bg] = KINDS.find((k) => k[0] === s.type) ?? KINDS[0];
          return (
            <div key={key}>
              <Adder at={i} />
              <div className="step" data-open={open === key || undefined}>
                <div className="step__head">
                  <button type="button" className="step__open" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                    <span className="step__ico" style={{ "--sc": bg } as React.CSSProperties} aria-hidden><Icon /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[11.5px] font-semibold text-mute">{i + 1}. {label}</span><span className="block truncate text-[13.5px] font-semibold text-ink">{summary(s)}</span></span>
                    {s.type === "email" && <span className="step__when">{when[i] ?? "On the set date"}</span>}
                    <ChevronDown className={`h-4 w-4 shrink-0 text-mute transition-transform ${open === key ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  <span className="flex shrink-0">
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-lg text-copy hover:bg-gray-100 disabled:opacity-30" aria-label="Move step up"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-lg text-copy hover:bg-gray-100 disabled:opacity-30" aria-label="Move step down"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setSteps(steps.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-lg text-red-700 hover:bg-red-50" aria-label="Remove step"><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
                {open === key && <div className="step__body">
                {s.type === "email" && (
                  <div className="space-y-2">
                    <input className="input" placeholder="Subject" aria-label="Email subject" value={s.subject} onChange={(e) => set(i, { subject: e.target.value })} />
                    <EmailEditor key={ver} value={s.html} onChange={(h) => set(i, { html: h })} onApplyStyle={restyle ? applyStyle : undefined} upload={upload} color={color} brand={brand} layouts={layouts} kit={kitForTrigger(trig, wf.kind)} label="Email content" />
                  </div>
                )}
                {s.type === "delay" && (
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <select className="input w-auto min-w-0 max-w-full" aria-label="Wait type" value={s.mode} onChange={(e) => set(i, e.target.value === "for" ? { mode: "for", amount: 1, unit: "days" } : e.target.value === "until_time" ? { mode: "until_time", time: "09:00" } : e.target.value === "day_at" ? { mode: "day_at", days: 1, time: "06:00" } : { mode: "before_event", hours: 24 })}>
                      <option value="for">for a set time</option><option value="day_at">until day N at a set time</option><option value="until_time">until the next time of day</option><option value="before_event">until before the event date</option>
                    </select>
                    {s.mode === "for" && <><input className="input w-20" type="number" min={1} max={365} aria-label="Amount" value={s.amount} onChange={(e) => set(i, { amount: Number(e.target.value) })} /><select className="input w-auto min-w-0 max-w-full" aria-label="Unit" value={s.unit} onChange={(e) => set(i, { unit: e.target.value })}><option>minutes</option><option>hours</option><option>days</option></select></>}
                    {s.mode === "day_at" && <>
                      <span>day</span><input className="input w-20" type="number" min={0} max={60} aria-label="Day after it happened" value={s.days} onChange={(e) => set(i, { days: Number(e.target.value) })} />
                      <span>at</span><input className="input w-36 min-w-0 max-w-full" type="time" aria-label="Time of day" value={s.time} onChange={(e) => set(i, { time: e.target.value })} />
                      <span className="basis-full text-[11.5px] text-mute">Counted from the day it happened (day 0 = same day, day 1 = next day), in the workspace timezone. If that time has already passed, the next step runs at once.</span>
                    </>}
                    {s.mode === "until_time" && <><input className="input w-36 min-w-0 max-w-full" type="time" aria-label="Time of day" value={s.time} onChange={(e) => set(i, { time: e.target.value })} /><span className="text-mute">in the workspace timezone</span></>}
                    {s.mode === "before_event" && <><input className="input w-20" type="number" min={0} max={720} aria-label="Hours before" value={s.hours} onChange={(e) => set(i, { hours: Number(e.target.value) })} /><span className="text-mute">hours before the demo, batch start or offer end</span></>}
                  </div>
                )}
                {s.type === "condition" && (
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <select className="input w-auto min-w-0 max-w-full" aria-label="Field" value={s.field} onChange={(e) => set(i, { field: e.target.value, value: e.target.value === "enrolled" ? "yes" : e.target.value === "status" ? "new" : "" })}><option value="enrolled">lead is enrolled</option><option value="status">lead status</option><option value="tag">lead has tag</option></select>
                    <select className="input w-auto min-w-0 max-w-full" aria-label="Operator" value={s.op} onChange={(e) => set(i, { op: e.target.value })}><option value="is">is</option><option value="is_not">is not</option></select>
                    {s.field === "status" && <select className="input w-auto min-w-0 max-w-full" aria-label="Status" value={s.value} onChange={(e) => set(i, { value: e.target.value })}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select>}
                    {s.field === "tag" && <input className="input w-32" aria-label="Tag" value={s.value} onChange={(e) => set(i, { value: e.target.value })} />}
                    {s.field === "enrolled" && <span className="text-mute">true</span>}
                    <span className="basis-full text-[11.5px] text-mute">If this is not met, the run stops here.</span>
                  </div>
                )}
                {s.type === "tag" && <input className="input" placeholder="Tag to add" aria-label="Tag to add" value={s.tag} onChange={(e) => set(i, { tag: e.target.value })} />}
                {s.type === "status" && <select className="input" aria-label="New status" value={s.status} onChange={(e) => set(i, { status: e.target.value })}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select>}
                </div>}
              </div>
            </div>
          );
        })}
        <Adder at={steps.length} />
        <div className="text-center text-[11.5px] text-mute">End</div>
        <details className="mt-2 text-xs text-mute @[600px]/flow:hidden"><summary>Merge fields</summary>
          <p className="mt-1">{"{{first_name|there}} {{course}} {{institute}} {{batch}} {{offer}} {{event_date}}"}</p>
        </details>
        </div>
      </div>
      <div className="sticky bottom-[var(--mobile-bar-h)] z-30 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 [@media(max-height:480px)]:static [&>button]:h-auto [&>button]:min-h-10 [&>button]:py-1 [&>button]:min-w-0 [&>button]:flex-1 @[600px]/flow:[&>button]:flex-none @[600px]/flow:[&>button]:px-4 [&>button]:whitespace-normal [&>button]:px-2">
        <button name="intent" value="save" className="btn">Save draft</button>
        <button name="intent" value="test" className="btn" title="Save and send test to me" aria-label="Save and send test to me">Save &amp; email me</button>
        {canPublish && <button name="intent" value="publish" className="btn-primary">{wf.status === "draft" ? "Publish" : "Publish changes"}</button>}
        <span className="hidden basis-full text-[11.5px] text-mute @[600px]/flow:block">Merge fields: {"{{first_name|there}} {{course}} {{institute}} {{batch}} {{offer}} {{event_date}}"}</span>
      </div>
    </ActionForm>
  );
}
