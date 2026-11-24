import Link from "next/link";
import { readScope } from "@/lib/scope";
import { leadKindSql } from "@/lib/pure";
import { Activity, CalendarClock, CircleX, Clock, Eye, MailCheck, Megaphone, MousePointerClick, Send } from "lucide-react";
import { q, one } from "@/lib/db";
import { fmtDate, hour12, zoneOffset } from "@/lib/pure";
import { daysOf, spanOf, spanParams, spanQuery } from "@/lib/range";
import { RETARGET } from "@/lib/domain";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { AreaChart } from "@/components/charts";
import { ActionForm, AutoRefresh, Submit } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { retargetCampaign, retryWorkflowFailed } from "@/app/actions/email";

const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? ((v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)))((a / b) * 100) : 0); // one decimal under 10%, so 0.3% never shows as 0%

/** Email delivery report: what is going out right now, how it ended (delivered, failed, waiting), by campaign, by day or hour, and why emails failed. */
export async function DeliveryReport({ slug, id, tz, sp }: { slug: string; id: number; tz: string; sp: Record<string, string> }) {
  const base = `/${slug}/emails`;
  const span = spanOf(sp, tz, "today")!;
  const kind = sp.kind === "campaign" || sp.kind === "auto" ? sp.kind : "";
  const campaign = Number(sp.campaign) || 0;
  const scope = await readScope();
  const where = ["m.workspace_id=?", "m.created_at >= ?", "m.created_at < ?"], p: unknown[] = [id, span.from, span.to];
  if (kind === "campaign") where.push("m.campaign_id IS NOT NULL");
  if (kind === "auto") where.push("m.run_id IS NOT NULL");
  if (scope && leadKindSql(scope, "kl")) where.push(`EXISTS (SELECT 1 FROM leads kl WHERE kl.id=m.lead_id AND kl.workspace_id=m.workspace_id AND ${leadKindSql(scope, "kl")})`);
  if (campaign) { where.push("m.campaign_id=?"); p.push(campaign); }
  const W = where.join(" AND ");
  const oneDay = span.fromDay === span.toDay;

  const prevFrom = new Date(+span.from - (+span.to - +span.from)); // the period just before, the same length, for the change chips
  const [live, tot, series, rows, reasons, campaigns, prev] = await Promise.all([
    // Right now, whatever the period: the queue and how fast it is draining (last 30 days only, so it stays cheap).
    one(`SELECT SUM(status IN ('queued','sending')) waiting, SUM(status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)) m1,
                SUM(status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)) m5, SUM(status='sent' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)) h1,
                SUM(status IN ('failed','bounced') AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)) f1
         FROM messages WHERE workspace_id=? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)`, [id]),
    one(`SELECT COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('queued','sending')) waiting, SUM(m.status='failed') failed, SUM(m.status='bounced') bounced, SUM(m.status='skipped') skipped,
                SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W}`, p),
    q(`SELECT ${oneDay ? "HOUR" : "DATE"}(CONVERT_TZ(m.created_at, '+00:00', ?)) b, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened
       FROM messages m WHERE ${W} GROUP BY b ORDER BY b`, [zoneOffset(tz), ...p]),
    q(`SELECT m.campaign_id cid, w.id wid, COALESCE(c.name, w.name, 'Single emails') name, IF(m.campaign_id IS NOT NULL, 'campaign', IF(m.run_id IS NOT NULL, 'auto', 'other')) kind, c.status cstatus,
              COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('queued','sending')) waiting, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened,
              SUM(m.clicked_at IS NOT NULL) clicked, MAX(COALESCE(m.sent_at, m.created_at)) last_at
       FROM messages m LEFT JOIN campaigns c ON c.id=m.campaign_id LEFT JOIN workflow_runs r ON r.id=m.run_id LEFT JOIN workflows w ON w.id=r.workflow_id
       WHERE ${W} AND (r.is_test IS NULL OR r.is_test=0) GROUP BY m.campaign_id, w.id, name, kind, c.status ORDER BY total DESC LIMIT 50`, p),
    q(`SELECT LEFT(m.error, 140) reason, COUNT(*) cnt, COUNT(DISTINCT m.to_email) people FROM messages m WHERE ${W} AND m.status IN ('failed','bounced') GROUP BY reason ORDER BY cnt DESC LIMIT 8`, p),
    q("SELECT id, name FROM campaigns WHERE workspace_id=? AND status IN ('sent','sending') ORDER BY id DESC LIMIT 60", [id]),
    one(`SELECT COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W}`, [id, prevFrom, span.from, ...p.slice(3)]).catch(() => null),
  ]);

  const t = tot!, lv = live!, pv = prev;
  const chg = (a: unknown, b: unknown) => (Number(b) > 0 ? Math.round(((Number(a) - Number(b)) / Number(b)) * 100) : Number(a) > 0 ? Infinity : null);
  const done = Number(t.sent) + Number(t.failed) + Number(t.bounced) + Number(t.skipped);
  const per = spanQuery(span), tabQ = kind === "campaign" ? "campaign" : kind === "auto" ? "auto" : "log";
  const lg = (status: string) => `${base}?tab=${tabQ}&status=${status}&${per}`;
  // Chart: hours of the day for one day, days otherwise.
  const keys = oneDay ? Array.from({ length: 24 }, (_, i) => i) : daysOf(span.from, span.to, tz);
  const byB = new Map(series.map((r) => [oneDay ? Number(r.b) : new Date(r.b).toISOString().slice(0, 10), r]));
  const labels = keys.map((k) => (oneDay ? hour12(Number(k)) : `${String(k).slice(8)}/${String(k).slice(5, 7)}`));
  const val = (f: string) => keys.map((k) => Number(byB.get(k)?.[f] ?? 0));
  const eta = Number(lv.waiting) > 0 && Number(lv.m5) > 0 ? Math.ceil(Number(lv.waiting) / (Number(lv.m5) / 5)) : null;

  return (
    <>
      <AutoRefresh minutes={0.25} />
      <Card title="Going out right now" icon={<Activity />} sub="Updates every 15 seconds" info={<p>Emails wait in a queue and are sent a few at a time. Waiting = still in the queue. The rates show how many were delivered in the last minute, 5 minutes and hour.</p>}>
        <div className="grid grid-cols-2 gap-2.5 text-[12.5px] md:grid-cols-4">
          {([["In the queue", n(lv.waiting), eta ? `about ${eta < 60 ? `${eta} min` : `${Math.round(eta / 6) / 10} h`} to finish` : Number(lv.waiting) ? "Waiting for the next send" : "Nothing waiting"], ["Delivered, last minute", n(lv.m1), `${n(lv.m5)} in 5 minutes`], ["Delivered, last hour", n(lv.h1), `${(Number(lv.h1 ?? 0) / 60).toFixed(1)} per minute`], ["Failed, last hour", n(lv.f1), Number(lv.f1) ? "See reasons below" : "No failures"]] as const).map(([l, v, s]) => (
            <div key={l} className="rounded-xl bg-gray-50 p-2.5"><div className="text-mute">{l}</div><div className="text-[19px] font-bold tabular-nums text-ink">{v}</div><div className="text-[11.5px] text-mute">{s}</div></div>
          ))}
        </div>
      </Card>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <DateRange href={base} span={span} keep={{ tab: "report", kind, campaign: campaign ? String(campaign) : "" }} />
        <form method="get" action={base} className="flex flex-wrap items-center gap-1.5">
          <input type="hidden" name="tab" value="report" />
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <select name="kind" defaultValue={kind} className="input" style={{ width: "auto" }} aria-label="Email type"><option value="">All emails</option><option value="campaign">Campaigns only</option><option value="auto">Automatic only</option></select>
          <select name="campaign" defaultValue={campaign || ""} className="input" style={{ width: "auto", maxWidth: 240 }} aria-label="Campaign"><option value="">Any campaign</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button className="btn">Filter</button>
        </form>
        <span className="text-[12px] text-mute">{span.label}</span>
      </div>

      <div className="stagger mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat href={lg("")} icon={<Send />} tone="blue" label="Emails" change={pv ? chg(t.total, pv.total) : null} value={n(t.total)} sub={`${pct(done, Number(t.total))}% finished`} />
        <Stat href={lg("sent")} icon={<MailCheck />} tone="green" label="Delivered" change={pv ? chg(t.sent, pv.sent) : null} value={n(t.sent)} sub={`${pct(Number(t.sent), done)}% of finished`} />
        <Stat href={lg("queued")} icon={<Clock />} tone="blue" label="Waiting" value={n(t.waiting)} />
        <Stat href={lg("failed")} icon={<CircleX />} tone="red" label="Failed" invert change={pv ? chg(Number(t.failed) + Number(t.bounced), pv.failed) : null} value={n(Number(t.failed) + Number(t.bounced))} sub={`${n(t.bounced)} bounced · ${n(t.skipped)} not sent`} />
        <Stat href={lg("opened")} icon={<Eye />} tone="teal" label="Opened" change={pv ? chg(t.opened, pv.opened) : null} value={n(t.opened)} sub={`${pct(Number(t.opened), Number(t.sent))}% of delivered`} />
        <Stat href={lg("clicked")} icon={<MousePointerClick />} tone="orange" label="Clicked" change={pv ? chg(t.clicked, pv.clicked) : null} value={n(t.clicked)} sub={`${pct(Number(t.clicked), Number(t.sent))}% of delivered`} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card title={oneDay ? "By hour" : "By day"} icon={<CalendarClock />} sub="Hover for numbers">
          {Number(t.total) === 0 ? <Empty title="No emails in this period" desc="Pick a longer period or another filter." /> : <AreaChart labels={labels} series={[{ name: "Delivered", color: "#4f46e5", values: val("sent") }, { name: "Opened", color: "#10b981", values: val("opened") }, { name: "Failed", color: "#ef4444", values: val("failed") }]} />}
        </Card>
        <Card title="Why emails failed" icon={<CircleX />} pad={false} actions={Number(t.failed) + Number(t.bounced) > 0 && <Link href={lg("failed")} className="btn btn-sm">Open failed</Link>}>
          {reasons.length === 0 ? <Empty title="No failed emails" desc="Nothing failed in this period." /> : (
            <ul className="divide-y divide-line/70 text-[12.5px]">
              {reasons.map((r) => <li key={String(r.reason)} className="flex items-start gap-2 px-4 py-2.5"><span className="min-w-0 flex-1 break-words text-ink">{String(r.reason || "No reason given")}</span><span className="shrink-0 tabular-nums text-mute">{n(r.cnt)} · {n(r.people)} people</span></li>)}
            </ul>
          )}
        </Card>
      </div>

      <Card title="By campaign and automatic email" icon={<Megaphone />} className="mt-3" pad={false} sub="Retarget creates a draft you can review. Nothing is sent until you press Send."
        info={<><p>Each row is one campaign or automatic email in this period.</p><ul><li><b>Didn&apos;t open</b>: got the email, never opened it.</li><li><b>Opened, didn&apos;t click</b>: read it but did not follow the link.</li><li><b>Clicked, didn&apos;t buy</b>: showed interest but has no enrollment.</li><li><b>Failed to deliver</b>: try again with a fresh draft.</li></ul><p>People who unsubscribed or whose address bounced are always left out.</p></>}>
        {rows.length === 0 ? <Empty title="Nothing sent in this period" desc="Campaigns and automatic emails show here once they send." /> : (
          <Table head={["Name", "Type", "Emails", "Delivered", "Failed", "Waiting", "Opened", "Clicked", "Last sent", "Retarget"]}>
            {rows.map((r) => (
              <tr key={`${r.cid}-${r.name}`}>
                <td className="max-w-[240px] truncate font-semibold text-ink" title={String(r.name)}>{r.cid ? <Link href={`/${slug}/campaigns/${r.cid}`} className="hover:text-brand">{String(r.name)}</Link> : String(r.name)}</td>
                <td><Badge tone={r.kind === "campaign" ? "blue" : r.kind === "auto" ? "purple" : "gray"}>{r.kind === "campaign" ? "Campaign" : r.kind === "auto" ? "Automatic" : "Single"}</Badge></td>
                <td className="tabular-nums">{n(r.total)}</td>
                <td className="tabular-nums">{n(r.sent)} <span className="text-mute">({pct(Number(r.sent), Number(r.total))}%)</span></td>
                <td className={`tabular-nums ${Number(r.failed) ? "font-semibold text-red-700" : ""}`}>{n(r.failed)}</td>
                <td className="tabular-nums">{n(r.waiting)}</td>
                <td className="tabular-nums">{pct(Number(r.opened), Number(r.sent))}%</td>
                <td className="tabular-nums">{pct(Number(r.clicked), Number(r.sent))}%</td>
                <td className="whitespace-nowrap">{r.last_at ? fmtDate(r.last_at as Date, tz, true) : "—"}</td>
                <td>
                  {r.cid && ["sent", "sending"].includes(String(r.cstatus)) ? (
                    <ActionForm action={retargetCampaign.bind(null, slug)} className="flex items-center gap-1.5">
                      <input type="hidden" name="campaign_id" value={String(r.cid)} />
                      <select name="state" className="input" style={{ width: 175 }} aria-label={`Retarget ${r.name}`}>{Object.entries(RETARGET).map(([k, v]) => <option key={k} value={k}>{v.label[0].toUpperCase() + v.label.slice(1)}</option>)}</select>
                      <Submit className="btn btn-sm">Retarget</Submit>
                    </ActionForm>
                  ) : r.kind === "auto" && r.wid && Number(r.failed) > 0 ? (
                    <ActionForm action={retryWorkflowFailed.bind(null, slug)} className="flex items-center gap-1.5">
                      <input type="hidden" name="workflow_id" value={String(r.wid)} />
                      <Submit className="btn btn-sm">Retry {n(r.failed)} failed</Submit>
                    </ActionForm>
                  ) : <span className="text-mute">—</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
