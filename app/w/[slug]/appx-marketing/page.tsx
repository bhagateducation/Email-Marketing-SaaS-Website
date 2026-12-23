import { Suspense } from "react";
import { appxMarketingResults } from "@/lib/appx-marketing-results";
import type { Row } from "@/lib/db";
import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { BarChart3, Smartphone, Workflow, Send, FileText } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { EmailNav } from "@/components/email-nav";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { readAutoMail } from "@/lib/pure";
import { APPX_PACK, TRIGGERS, WORKFLOW_TEMPLATES } from "@/lib/domain";
import { Badge, Card, Empty, PageHeader, Stat, Table, Upgrade } from "@/components/ui";
import { ActionButton, SwitchToggle } from "@/components/client";
import { appxPack, toggleWorkflow } from "@/app/actions/email";

export const metadata = { title: "App marketing" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export default async function AppxMarketing({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ resultsPage?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "campaigns.manage");
  if (ctx.access === "free") return <Upgrade slug={slug} feature="App marketing" points={["Automations and audiences from your app events"]} />;
  const wsId = ctx.ws.id, base = `/${slug}`;
  const rawPage = Number((await searchParams).resultsPage ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pack = APPX_PACK.map((k) => WORKFLOW_TEMPLATES.find((t) => t.key === k)!);
  const installed = new Map((await q("SELECT id, name, status FROM workflows WHERE workspace_id=?", [wsId])).map((w) => [w.name as string, w]));
  const allOn = pack.every((t) => installed.get(t.name)?.status === "active");

  const drafts = await q("SELECT id, name, created_at FROM campaigns WHERE workspace_id=? AND status='draft' AND (name LIKE 'New course:%' OR name LIKE 'New test:%') ORDER BY id DESC LIMIT 20", [wsId]);
  const results = appxMarketingResults(wsId);

  return (
    <>
      <PageHeader info={HELP.appxMarketing} icon={<Smartphone />} tone="blue" title="Automations · From your app" desc="Automations and audiences that run on what your Appx app reports: signups, demos, payments, tests and new courses." />
      <EmailNav slug={slug} section="automations" current="app" can={ctx.can} />
      <div className="metric-grid mb-3">
        <Stat label="Active workflows" value={pack.filter((t) => installed.get(t.name)?.status === "active").length} icon={<Workflow />} tone="green" />
        <Stat label="Available workflows" value={pack.length} />
        <Suspense fallback={<Stat label="Emails sent" value="…" icon={<Send />} tone="purple" />}><SentStat results={results} /></Suspense>
        <Stat label="Draft announcements" value={drafts.length} icon={<FileText />} tone="orange" />
      </div>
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
                <td className="max-w-[180px] break-words" title={first?.subject}>{first?.subject}</td>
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

      <p className="mb-3 text-[12.5px] text-mute">Audiences from your app (signed up, took a test, cancelled a payment…) are under <Link href={`${base}/emails?tab=target`} className="font-semibold text-brand">Audiences</Link>, ranked by the sales one email is likely to bring.</p>

      {/* Stacked, not side by side: the short announcements list left a tall empty box beside the 7-column table. */}
      <div className="space-y-3">
        <Suspense fallback={<Card title="Automation results"><p role="status" className="text-sm text-mute">Loading results…</p></Card>}>
          <Results results={results} base={base} page={page} />
        </Suspense>
        <Card title="Ready-to-send announcements" pad={false} info={<p>When your app reports a new course or a new test, a campaign draft announcing it is made for you and waits here. Press Review to check the text and audience; it sends only when you press Send.</p>}>
          {drafts.length === 0 ? <Empty title="None waiting" desc="When you publish a new course or upload a test in Appx, a draft email announcing it appears here." /> : (
            <ul className="divide-y divide-line">
              {drafts.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px]"><span className="min-w-0 break-words text-ink">{d.name}</span><Link href={`${base}/campaigns/${d.id}`} className="btn btn-sm">Review</Link></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

async function SentStat({ results }: { results: Promise<Row[]> }) {
  const rows = await results;
  return <Stat label="Emails sent" value={rows.reduce((n, r) => n + Number(r.sent), 0).toLocaleString("en-IN")} icon={<Send />} tone="purple" />;
}

async function Results({ results: promise, base, page }: { results: Promise<Row[]>; base: string; page: number }) {
  const all = await promise;
  const size = 12, pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(page, pages), results = all.slice((current - 1) * size, current * size);
  return (
        <Card title="Automation results" icon={<BarChart3 />} pad={false} info={<ul><li>All time, test runs left out. <b>Students</b>: different students the workflow started for.</li><li><b>Emails sent</b>, <b>Opened</b>, <b>Clicked</b>: emails from those runs; the percentages are of emails sent. Opens are approximate because some email apps block tracking images.</li><li><b>Bought after</b> and <b>Sales</b>: students with an enrollment (not refunded) made any time after the workflow started for them, and what those enrollments paid. Some would have bought anyway.</li></ul>}>
          {results.length === 0 ? <Empty title="No automations yet" desc="Turn on the app automations above to start." /> : (
            <Table head={["Automation", "Students", "Emails sent", "Opened", "Clicked", "Bought after", "Sales"]}>
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="max-w-[220px] break-words" title={r.name}><Link href={`${base}/automations/${r.id}`} className="text-brand hover:underline">{r.name}</Link> {r.status !== "active" && <Badge tone="gray">{r.status}</Badge>}</td>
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

          {pages > 1 && <nav aria-label="Automation result pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-mute">
            <span>Page {current} of {pages} · {n(all.length)} workflows</span>
            <span className="flex gap-2">
              {current > 1 && <Link className="btn btn-sm" href={base + "/appx-marketing?resultsPage=" + (current - 1)}>Previous</Link>}
              {current < pages && <Link className="btn btn-sm" href={base + "/appx-marketing?resultsPage=" + (current + 1)}>Next</Link>}
            </span>
          </nav>}
        </Card>
  );
}
