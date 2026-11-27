import Link from "next/link";
import { HELP } from "@/components/help";
import { BarChart3, Smartphone } from "lucide-react";
import { iconFor, toneOf } from "@/components/icons";
import { wsPage } from "@/lib/auth";
import { EmailNav } from "@/components/email-nav";
import { one, q } from "@/lib/db";
import { money } from "@/lib/billing";
import { readAutoMail } from "@/lib/pure";
import { APPX_PACK, leadWhere, MAILABLE, SMART_SEGMENTS, TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { Badge, Card, Empty, PageHeader, SectionTitle, Table, Note, Upgrade } from "@/components/ui";
import { UsersRound } from "lucide-react";
import { ActionButton, SwitchToggle } from "@/components/client";
import { appxPack, emailAudience, toggleWorkflow } from "@/app/actions/email";

export const metadata = { title: "App marketing" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export default async function AppxMarketing({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "campaigns.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="App marketing" points={["Automations and audiences from your app events"]} />;
  const wsId = ctx.ws.id, base = `/${slug}`;
  const pack = APPX_PACK.map((k) => WORKFLOW_TEMPLATES.find((t) => t.key === k)!);
  const installed = new Map((await q("SELECT id, name, status FROM workflows WHERE workspace_id=?", [wsId])).map((w) => [w.name as string, w]));
  const allOn = pack.every((t) => installed.get(t.name)?.status === "active");

  const audiences = await Promise.all(Object.entries(SMART_SEGMENTS).filter(([, d]) => d.subject).map(async ([key, def]) => {
    const { where, params: p } = leadWhere(wsId, { smart: key });
    const r = await one(`SELECT COUNT(*) total, SUM(${MAILABLE}) mailable FROM leads l WHERE ${where}`, p).catch((e) => { console.error(`[segment ${key}]`, e); return null; });
    return { key, ...def, total: Number(r?.total ?? 0), mailable: Number(r?.mailable ?? 0) };
  }));
  const drafts = await q("SELECT id, name, created_at FROM campaigns WHERE workspace_id=? AND status='draft' AND (name LIKE 'New course:%' OR name LIKE 'New test:%') ORDER BY id DESC LIMIT 20", [wsId]);
  // Results per automation: a run "converts" when its student buys after the run started.
  const results = await q(
    `SELECT w.id, w.name, w.status, w.trigger_type,
       (SELECT COUNT(DISTINCT r.lead_id) FROM workflow_runs r WHERE r.workflow_id=w.id AND r.is_test=0) runs,
       (SELECT COUNT(*) FROM messages m JOIN workflow_runs r ON r.id=m.run_id WHERE r.workflow_id=w.id AND r.is_test=0 AND m.status='sent') sent,
       (SELECT COUNT(*) FROM messages m JOIN workflow_runs r ON r.id=m.run_id WHERE r.workflow_id=w.id AND r.is_test=0 AND m.opened_at IS NOT NULL) opened,
       (SELECT COUNT(*) FROM messages m JOIN workflow_runs r ON r.id=m.run_id WHERE r.workflow_id=w.id AND r.is_test=0 AND m.clicked_at IS NOT NULL) clicked,
       (SELECT COUNT(DISTINCT e.lead_id) FROM workflow_runs r JOIN enrollments e ON e.workspace_id=r.workspace_id AND e.lead_id=r.lead_id AND e.status='active' AND e.created_at >= r.created_at WHERE r.workflow_id=w.id AND r.is_test=0) bought,
       (SELECT COALESCE(SUM(e.amount),0) FROM enrollments e WHERE e.workspace_id=w.workspace_id AND e.status='active' AND EXISTS (SELECT 1 FROM workflow_runs r WHERE r.workflow_id=w.id AND r.is_test=0 AND r.lead_id=e.lead_id AND e.created_at >= r.created_at)) revenue
     FROM workflows w WHERE w.workspace_id=? ORDER BY runs DESC, w.id`, [wsId]);

  return (
    <>
      <PageHeader info={HELP.appxMarketing} icon={<Smartphone />} tone="blue" title="Email campaigns · App automations" desc="Automations and audiences that run on what your Appx app reports: signups, demos, payments, tests and new courses." />
      <EmailNav slug={slug} section="campaigns" current="app" can={ctx.can} />
      {(() => { const a = readAutoMail(ctx.ws.automail); const offTypes = pack.filter((t) => !a.on || !a.types[t.trigger_type]); return offTypes.length > 0 && (
        <div className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="status">
          {a.on ? `${offTypes.length} of these automations will not email anyone until their email type is ticked` : "Automatic emails are off, so none of these automations will email anyone"}. <Link href={`${base}/email-automation`} className="font-semibold underline">Open Email automation</Link>
        </div>
      ); })()}

      <Card title="Automations for your app" info={<p>Edit any email before turning it on. Waits and “not enrolled” checks stop reminders as soon as the student buys. Students who unsubscribe are never emailed.</p>} actions={ctx.can("automations.manage") && !allOn ? <ActionButton action={appxPack.bind(null, slug)} fields={{ intent: "activate" }} className="btn-primary btn-sm" confirm="Turn on every app automation? Students will start receiving these emails when the matching app event arrives.">Turn on all</ActionButton> : undefined} pad={false}>
        <Table head={["Automation", "Runs when", "First email", "Status", ""]}>
          {pack.map((t) => {
            const w = installed.get(t.name), on = w?.status === "active";
            const first = t.steps.find((s) => s.type === "email") as { subject: string } | undefined;
            const confirmOn = `Switch on “${t.name}”? Students will get its emails when the matching app event arrives.`;
            return (
              <tr key={t.key}>
                <td className="whitespace-nowrap font-semibold text-ink">{t.name}</td>
                <td>{TRIGGERS[t.trigger_type].label}</td>
                <td className="max-w-[180px] truncate" title={first?.subject}>{first?.subject}</td>
                <td>{w ? <Badge>{w.status}</Badge> : <Badge tone="gray">not added</Badge>}</td>
                <td><div className="flex items-center justify-end gap-1.5">
                  {/* Not added yet: the switch adds it and turns it on; after that it is the normal automation switch. */}
                  {ctx.can("automations.manage") && (w ? <SwitchToggle action={toggleWorkflow.bind(null, slug)} fields={{ id: w.id }} on={on} label={`${t.name}: ${on ? "on" : "off"}`} confirmOn={confirmOn} />
                    : <SwitchToggle action={appxPack.bind(null, slug)} fields={{ intent: "activate", key: t.key }} on={false} label={`${t.name}: not added`} confirmOn={confirmOn} />)}
                  {w && <Link href={`${base}/automations/${w.id}`} className="btn btn-sm">Edit</Link>}
                </div></td>
              </tr>
            );
          })}
        </Table>

      </Card>

      <SectionTitle icon={<UsersRound />}>Audiences from your app <Note title="Audiences">Audiences update automatically as webhooks arrive. “Email them” opens a ready-made draft for that audience; nothing is sent until you press Send.</Note></SectionTitle>
      <div className="mb-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {audiences.map((a) => { const I = iconFor(a.label); return (
          <div key={a.key} className="card flex flex-col p-3">
            <div className="flex items-start justify-between gap-2">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneOf(a.group ?? a.label)}`}><I className="h-[18px] w-[18px]" strokeWidth={2.3} /></span>
              <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-ink" title={a.label}>{a.label}</div><div className="text-[12px] text-mute">{a.desc}</div></div>
              <div className="shrink-0 text-right"><div className="text-[18px] font-semibold leading-tight text-ink tabular-nums">{n(a.total)}</div><div className="text-[11px] text-mute">{n(a.mailable)} can be emailed</div></div>
            </div>
            <div className="mt-2.5 flex gap-1.5">
              <Link href={`${base}/leads?smart=${a.key}`} className="btn btn-sm">View</Link>
              {a.mailable > 0 && <ActionButton action={emailAudience.bind(null, slug)} fields={{ audience: a.key }} className="btn-primary btn-sm">Email them</ActionButton>}
            </div>
          </div>
        ); })}
      </div>

      {/* Stacked, not side by side: the short announcements list left a tall empty box beside the 7-column table. */}
      <div className="space-y-3">
        <Card title="Automation results" icon={<BarChart3 />} pad={false} info={<ul><li>All time, test runs left out. <b>Students</b>: different students the workflow started for.</li><li><b>Emails sent</b>, <b>Opened</b>, <b>Clicked</b>: emails from those runs; the percentages are of emails sent. Opens are approximate because some email apps block tracking images.</li><li><b>Bought after</b> and <b>Sales</b>: students with an enrollment (not refunded) made any time after the workflow started for them, and what those enrollments paid. Some would have bought anyway.</li></ul>}>
          {results.length === 0 ? <Empty title="No automations yet" desc="Turn on the app automations above to start." /> : (
            <Table head={["Automation", "Students", "Emails sent", "Opened", "Clicked", "Bought after", "Sales"]}>
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="max-w-[220px] truncate" title={r.name}><Link href={`${base}/automations/${r.id}`} className="text-brand hover:underline">{r.name}</Link> {r.status !== "active" && <Badge tone="gray">{r.status}</Badge>}</td>
                  <td className="tabular-nums">{n(r.runs)}</td>
                  <td className="tabular-nums">{n(r.sent)}</td>
                  <td className="tabular-nums">{n(r.opened)} <span className="text-mute">{pct(Number(r.opened), Number(r.sent))}</span></td>
                  <td className="tabular-nums">{n(r.clicked)} <span className="text-mute">{pct(Number(r.clicked), Number(r.sent))}</span></td>
                  <td className="tabular-nums">{n(r.bought)} <span className="text-mute">{pct(Number(r.bought), Number(r.runs))}</span></td>
                  <td className="tabular-nums">{money(Number(r.revenue))}</td>
                </tr>
              ))}
            </Table>
          )}

        </Card>
        <Card title="Ready-to-send announcements" pad={false} info={<p>When your app reports a new course or a new test, a campaign draft announcing it is made for you and waits here. Press Review to check the text and audience; it sends only when you press Send.</p>}>
          {drafts.length === 0 ? <Empty title="None waiting" desc="When you publish a new course or upload a test in Appx, a draft email announcing it appears here." /> : (
            <ul className="divide-y divide-line">
              {drafts.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px]"><span className="min-w-0 truncate text-ink">{d.name}</span><Link href={`${base}/campaigns/${d.id}`} className="btn btn-sm">Review</Link></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
