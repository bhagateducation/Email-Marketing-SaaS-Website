import Link from "next/link";
import { ArrowRight, Check, Circle, Rocket, Webhook } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { one, pj, q } from "@/lib/db";
import { canSend } from "@/lib/mail";
import { APPX_EVENTS } from "@/lib/appx-map";
import { CORE_APPX_EVENTS, setupSteps, timeAgo } from "@/lib/insights";
import { Card, cx, PageHeader } from "@/components/ui";

export const metadata = { title: "Getting started" };

const BADGE = { done: ["DONE", "tone-green"], next: ["DO THIS NEXT", "tone-blue"], todo: ["TO DO", "tone-gray"] } as const;

export default async function GettingStarted({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  const { ws } = ctx, id = ws.id, base = `/${slug}`;
  const [courses, members, pages, flows, events] = await Promise.all([
    one("SELECT COUNT(*) n FROM courses WHERE workspace_id=?", [id]),
    one("SELECT COUNT(*) n FROM memberships WHERE workspace_id=? AND status IN ('active','invited')", [id]),
    one("SELECT COUNT(*) n FROM pages WHERE workspace_id=? AND status='published'", [id]),
    one("SELECT COUNT(*) n FROM workflows WHERE workspace_id=? AND status='active'", [id]),
    // Which Appx events have arrived at least once (any time), with the latest arrival of each.
    q("SELECT event, MAX(created_at) at FROM inbound_events WHERE workspace_id=? AND source IN ('appx','webhook') AND status IN ('processed','logged') GROUP BY event", [id]),
  ]);
  const got = new Map(events.map((e) => [String(e.event), new Date(e.at)]));
  const appx = Object.entries(APPX_EVENTS) as [string, { label: string; benefit: string }][];
  const received = appx.filter(([k]) => got.has(k)).length;
  // The WhatsApp channel (Part C) stores its provider in the workspace's integration settings; until then this stays "to do".
  const wa = pj<{ whatsapp?: { provider?: string } }>(ws.integration, {}).whatsapp;
  const steps = setupSteps({
    courses: Number(courses?.n) > 0, appxCore: CORE_APPX_EVENTS.every((k) => got.has(k)), appxEvents: received, appxTotal: appx.length, sender: canSend(ws as never), whatsapp: !!wa?.provider,
    team: Number(members?.n) > 1, page: Number(pages?.n) > 0, automation: Number(flows?.n) > 0,
  });
  const done = steps.filter((s) => s.state === "done").length;
  const now = new Date();

  return (
    <>
      <PageHeader icon={<Rocket />} tone="blue" title="Getting started" desc={done === steps.length ? "Setup is complete. This page stays here so you can check it any time." : `${done} of ${steps.length} done · each step ticks itself when it is in place`}>
        {ctx.can("settings.manage") && <Link href={`${base}/onboarding`} className="btn">Guided setup</Link>}
      </PageHeader>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Setup progress">
        <span className="block h-full rounded-full bg-brand transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <Card pad={false} title="Your checklist">
          <ol className="divide-y divide-line/70">
            {steps.map((s, i) => (
              <li key={s.key} className={cx("flex flex-wrap items-start gap-3 px-5 py-3.5 max-[479px]:px-3.5", s.state === "next" && "bg-[var(--primary-soft)]")}>
                <span className={cx("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", s.state === "done" ? "bg-emerald-500 text-white" : s.state === "next" ? "bg-brand text-white" : "border border-line text-mute")}>
                  {s.state === "done" ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </span>
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-center gap-2"><span className={cx("text-sm font-semibold", s.state === "done" ? "text-mute" : "text-ink")}>{s.title}</span><span className={cx("chip px-2 py-0.5 text-[11px]", BADGE[s.state][1])}>{BADGE[s.state][0]}</span></div>
                  <p className="mt-0.5 text-sm text-mute">{s.desc}</p>
                </div>
                {s.state !== "done" && (ctx.can(s.perm)
                  ? <Link href={`${base}${s.href}`} className={cx("btn-sm shrink-0", s.state === "next" ? "btn-primary" : "btn")}>{s.cta}<ArrowRight className="h-3.5 w-3.5" /></Link>
                  : <span className="shrink-0 self-center text-xs text-mute">Ask an admin</span>)}
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Appx events" icon={<Webhook />} sub={`${received} of ${appx.length} received at least once · those not marked optional are needed`}>
          <ul className="space-y-2 text-sm">
            {appx.map(([k, e]) => {
              const at = got.get(k);
              return (
                <li key={k} className="flex items-center gap-2">
                  {at ? <Check className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={3} /> : <Circle className="h-4 w-4 shrink-0 text-mute" />}
                  <span className={cx("min-w-0 flex-1 truncate", at ? "text-ink" : "text-mute")}>{e.label}{!CORE_APPX_EVENTS.includes(k) && <span className="ml-1.5 text-xs text-mute">optional</span>}</span>
                  <span className="shrink-0 text-xs text-mute">{at ? timeAgo(at, now) : "not yet"}</span>
                </li>
              );
            })}
          </ul>
          {ctx.can("settings.manage") && received < appx.length && <Link href={`${base}/integrations`} className="btn btn-sm mt-3 w-full justify-center">Add the missing webhooks</Link>}
        </Card>
      </div>
    </>
  );
}
