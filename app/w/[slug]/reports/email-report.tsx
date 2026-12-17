import Link from "@/components/panel-link";
import { memo, memoTime } from "@/lib/memo";
import type { ReactNode } from "react";
import { ActionForm, Submit } from "@/components/client";
import { RETARGET } from "@/lib/domain";
import { retargetCampaign, retryWorkflowFailed } from "@/app/actions/email";
import { AtSign, CalendarClock, CircleX, Clock, Eye, Mail, MailCheck, MousePointerClick, ShoppingCart, UserMinus, Users } from "lucide-react";
import { q } from "@/lib/db";
import { BOUGHT_AFTER_CLICK, clickSales } from "@/lib/email-sales";
import { ClickSalesCard } from "@/components/click-sales";
import { money } from "@/lib/billing";
import { zoneOffsetSql, KINDS, kindSql, leadKindSql, fmtDate } from "@/lib/pure";
import { daysOf, spanParams, type Span } from "@/lib/range";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { AreaChart, Funnel, Heatmap, RankBars } from "@/components/charts";

const n = (v: unknown) => Math.round(Number(v) || 0).toLocaleString("en-IN");
const pc = (a: unknown, b: unknown) => (Number(b) ? Math.round((Number(a) / Number(b)) * 1000) / 10 : 0);
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Row = Record<string, unknown>;
/** A failed section must not blank the whole report: it shows empty and the rest still renders. */
const safe = async (label: string, p: Promise<Row[]>, bad: string[]) => p.catch((e) => { console.error(`[email-report] ${label}`, e); bad.push(label); return [] as Row[]; });

/** Full email report: totals with change vs the period before, trend, every campaign and automation with sales, best send time, inbox providers, list health, funnel and failures. */
export async function EmailReport({ ws, span, scope, slug, kind = "", canAct = false }: { ws: { id: number; timezone: string }; span: Span; scope: string; slug: string; kind?: string; canAct?: boolean }) {
  const id = ws.id, tz = ws.timezone;
  const createdOffset = zoneOffsetSql(tz, "m.created_at", span.from, span.to);
  const sentOffset = zoneOffsetSql(tz, "m.sent_at", span.from, span.to);
  const len = +span.to - +span.from, prevFrom = new Date(+span.from - len);
  const sc = scope && leadKindSql(scope, "kl") ? ` AND EXISTS (SELECT 1 FROM leads kl WHERE kl.id=m.lead_id AND kl.workspace_id=m.workspace_id AND ${leadKindSql(scope, "kl")})` : "";
  const kc = kind === "campaign" ? " AND m.campaign_id IS NOT NULL" : kind === "auto" ? " AND m.run_id IS NOT NULL" : "";
  const W = `m.workspace_id=? AND m.lead_id IS NOT NULL AND m.created_at >= ? AND m.created_at < ?${sc}${kc}`;
  const P = [id, span.from, span.to], bad: string[] = [];
  const NUM = `COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.status='bounced') bounced, SUM(m.status='skipped') skipped, SUM(m.status IN ('queued','sending','paused')) waiting,
    SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked, COUNT(DISTINCT IF(m.status='sent', m.lead_id, NULL)) people, COUNT(DISTINCT IF(m.opened_at IS NOT NULL, m.lead_id, NULL)) openers,
    COUNT(DISTINCT IF(m.clicked_at IS NOT NULL, m.lead_id, NULL)) clickers`;
  const oneDay = span.fromDay === span.toDay;

  const [now, prev, series, camps, autos, byHour, byDay, heat, domains, subjects, kinds, health, unsubs, bought, reasons] = await memo(`er|${id}|${memoTime(span.from)}|${memoTime(span.to)}|${scope}|${kind}`, 60_000, () => Promise.all([
    safe("totals", q(`SELECT ${NUM} FROM messages m WHERE ${W}`, P), bad),
    safe("previous", q(`SELECT ${NUM} FROM messages m WHERE m.workspace_id=? AND m.lead_id IS NOT NULL AND m.created_at >= ? AND m.created_at < ?${sc}${kc}`, [id, prevFrom, span.from]), bad),
    safe("trend", q(`SELECT ${oneDay ? "HOUR" : "DATE"}(CONVERT_TZ(m.created_at, '+00:00', ${createdOffset})) b, SUM(m.status='sent') sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked, SUM(m.status IN ('failed','bounced')) failed
      FROM messages m WHERE ${W} GROUP BY b ORDER BY b`, P), bad),
    safe("campaigns", q(`SELECT c.id, c.name, MAX(c.status) cstatus, MAX(m.sent_at) last_at, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked,
        COUNT(DISTINCT IF(m.status='sent' AND ${BOUGHT_AFTER_CLICK}, m.lead_id, NULL)) buyers
      FROM messages m JOIN campaigns c ON c.id=m.campaign_id WHERE ${W} GROUP BY c.id, c.name ORDER BY sent DESC LIMIT 50`, P), bad),
    safe("automations", q(`SELECT w.id, w.name, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked,
        COUNT(DISTINCT IF(m.status='sent' AND ${BOUGHT_AFTER_CLICK}, m.lead_id, NULL)) buyers
      FROM messages m JOIN workflow_runs r ON r.id=m.run_id JOIN workflows w ON w.id=r.workflow_id WHERE ${W} AND r.is_test=0 GROUP BY w.id, w.name ORDER BY sent DESC LIMIT 15`, P), bad),
    safe("hours", q(`SELECT HOUR(CONVERT_TZ(m.sent_at, '+00:00', ${sentOffset})) b, COUNT(*) sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W} AND m.status='sent' AND m.sent_at IS NOT NULL GROUP BY b ORDER BY b`, P), bad),
    safe("weekdays", q(`SELECT WEEKDAY(CONVERT_TZ(m.sent_at, '+00:00', ${sentOffset})) b, COUNT(*) sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W} AND m.status='sent' AND m.sent_at IS NOT NULL GROUP BY b ORDER BY b`, P), bad),
    safe("heat", q(`SELECT WEEKDAY(CONVERT_TZ(m.sent_at, '+00:00', ${sentOffset})) d, HOUR(CONVERT_TZ(m.sent_at, '+00:00', ${sentOffset})) h, COUNT(*) sent, SUM(m.opened_at IS NOT NULL) opened FROM messages m WHERE ${W} AND m.status='sent' AND m.sent_at IS NOT NULL GROUP BY d, h`, P), bad),
    safe("domains", q(`SELECT SUBSTRING_INDEX(m.to_email, '@', -1) d, COUNT(*) total, SUM(m.status='sent') sent, SUM(m.status IN ('failed','bounced')) failed, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W} GROUP BY d ORDER BY total DESC LIMIT 8`, P), bad),
    safe("subjects", q(`SELECT m.subject, COUNT(*) sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m WHERE ${W} AND m.status='sent' AND m.campaign_id IS NOT NULL GROUP BY m.subject HAVING COUNT(*) >= 30 ORDER BY SUM(m.opened_at IS NOT NULL) / COUNT(*) DESC LIMIT 8`, P), bad),
    safe("types", q(`SELECT ${kindSql("c")} k, COUNT(*) sent, SUM(m.opened_at IS NOT NULL) opened, SUM(m.clicked_at IS NOT NULL) clicked FROM messages m JOIN leads l ON l.id=m.lead_id LEFT JOIN courses c ON c.id=l.course_id WHERE ${W} AND m.status='sent' GROUP BY k`, P), bad),
    safe("health", q("SELECT COUNT(*) leads, SUM(consent=1 AND unsubscribed_at IS NULL AND bounced_at IS NULL) mailable, SUM(unsubscribed_at IS NOT NULL) unsub, SUM(bounced_at IS NOT NULL) bounced FROM leads WHERE workspace_id=?", [id]), bad),
    safe("unsubscribed", q("SELECT COUNT(*) n FROM leads WHERE workspace_id=? AND unsubscribed_at >= ? AND unsubscribed_at < ?", P), bad),
    // Purchases after a click on one of this period's emails.
    clickSales(id, { mail: ` AND ${W}`, mailParams: P }).catch((e) => { console.error("[email-report] sales", e); bad.push("sales"); return { purchases: 0, people: 0, revenue: 0, steps: [] }; }),
    safe("failures", q(`SELECT LEFT(m.error, 140) reason, COUNT(*) cnt, COUNT(DISTINCT m.to_email) people FROM messages m WHERE ${W} AND m.status IN ('failed','bounced') GROUP BY reason ORDER BY cnt DESC LIMIT 6`, P), bad),
  ]));

  const t = now[0] ?? {}, p = prev[0] ?? {}, h = health[0] ?? {}, s = bought;
  const ch = (a: unknown, b: unknown) => (Number(b) ? Math.round(((Number(a) - Number(b)) / Number(b)) * 100) : Number(a) > 0 ? Infinity : null);
  // Every hour or day of the period, so quiet days show as zero instead of being skipped.
  const keys: (number | string)[] = oneDay ? Array.from({ length: 24 }, (_, i) => i) : daysOf(span.from, span.to, tz, 400);
  const byB = new Map(series.map((r) => [oneDay ? Number(r.b) : r.b instanceof Date ? r.b.toISOString().slice(0, 10) : String(r.b).slice(0, 10), r]));
  const labels = keys.map((k) => (oneDay ? `${String(k).padStart(2, "0")}:00` : fmtDate(`${k}T12:00:00Z`, "UTC")));
  const val = (f: string) => keys.map((k) => Number(byB.get(k)?.[f] ?? 0));
  const openRate = pc(t.opened, t.sent), clickRate = pc(t.clicked, t.sent), failRate = pc(t.failed, t.total);
  const bestHour = [...byHour].filter((r) => Number(r.sent) >= 20).sort((a, b) => pc(b.opened, b.sent) - pc(a.opened, a.sent))[0];
  const bestDay = [...byDay].filter((r) => Number(r.sent) >= 20).sort((a, b) => pc(b.opened, b.sent) - pc(a.opened, a.sent))[0];
  const hr = (v: unknown) => { const x = Number(v); return `${((x + 11) % 12) + 1} ${x < 12 ? "AM" : "PM"}`; };
  const funnel = [["Emailed", Number(t.people), "#2f56d6"], ["Opened", Number(t.openers), "#06b6d4"], ["Clicked", Number(t.clickers), "#f59e0b"], ["Clicked, then bought", s.people, "#10b981"]] as const;
  const rate = (a: unknown, b: unknown) => `${pc(a, b)}%`;
  // The email log with the same period and email type, filtered to one status.
  const log = (status = "") => `/${slug}/emails?${new URLSearchParams({ tab: "log", ...(status ? { status } : {}), ...(kind ? { kind } : {}), ...spanParams(span) })}`;
  const perf = (rows: Row[], key: string, href?: (r: Row) => string, action?: (r: Row) => ReactNode) => (
    <Table head={["Name", "Sent", "Opened", "Clicked", "Failed", "Bought after a click", ...(action ? ["Follow up"] : [])]}>
      {rows.map((r) => (
        <tr key={String(r.id)}>
          <td className="max-w-[260px] break-words font-semibold text-ink" title={String(r[key])}>{href ? <Link href={href(r)} className="hover:text-brand">{String(r[key])}</Link> : String(r[key])}</td>
          <td className="tabular-nums">{n(r.sent)}</td><td className="tabular-nums">{n(r.opened)} <span className="text-mute">({rate(r.opened, r.sent)})</span></td>
          <td className="tabular-nums">{n(r.clicked)} <span className="text-mute">({rate(r.clicked, r.sent)})</span></td>
          <td className={`tabular-nums ${Number(r.failed) ? "font-semibold text-red-700" : ""}`}>{n(r.failed)}</td><td className="tabular-nums font-semibold text-emerald-700">{n(r.buyers)}</td>{action && <td>{action(r) ?? <span className="text-mute">—</span>}</td>}
        </tr>
      ))}
    </Table>
  );

  return (
    <div className="space-y-3">
      {bad.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="status">Some sections could not load ({bad.join(", ")}). The rest of the report is correct.</p>}

      <div className="stagger grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-6">
        <Stat href={log()} icon={<Mail />} tone="blue" label="Emails" value={n(t.total)} change={ch(t.total, p.total)} sub={`${n(t.people)} people${Number(t.waiting) ? ` · ${n(t.waiting)} waiting` : ""} · vs the period before`} />
        <Stat href={log("sent")} icon={<MailCheck />} tone="green" label="Delivered" value={n(t.sent)} change={ch(t.sent, p.sent)} sub={`${pc(t.sent, t.total)}% of emails`} />
        <Stat href={log("opened")} icon={<Eye />} tone="teal" label="Opened" value={n(t.opened)} change={ch(pc(t.opened, t.sent), pc(p.opened, p.sent))} sub={`${openRate}% of delivered`} />
        <Stat href={log("clicked")} icon={<MousePointerClick />} tone="orange" label="Clicked" value={n(t.clicked)} change={ch(pc(t.clicked, t.sent), pc(p.clicked, p.sent))} sub={`${clickRate}% of delivered`} />
        <Stat href={log("bought")} icon={<ShoppingCart />} tone="green" label="Revenue after a click" value={money(s.revenue)} sub={`${n(s.purchases)} purchases within 7 days`} />
        <Stat icon={<CircleX />} tone="red" invert label="Failed" value={n(t.failed)} change={ch(t.failed, p.failed)} sub={`${failRate}% · ${n(t.bounced)} bounced · ${n(t.skipped)} not sent`} href={log("undelivered")} />
      </div>

      {Number(t.total) === 0 ? (
        // Nothing was sent in this period: one short panel instead of ten empty cards. The list health below is still true.
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ico ico-royal"><Mail className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold text-ink">No emails in this period</div><div className="text-[12.5px] text-mute">Charts, campaigns, best times and subject lines appear here once emails go out. Try a longer period:</div></div>
            <div className="flex flex-wrap gap-1.5">{([["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "3 months"]] as const).map(([r, l]) => <Link key={r} href={`/${slug}/reports?${new URLSearchParams({ range: r, ...(kind ? { kind } : {}) })}`} className="sub-pill">{l}</Link>)}</div>
          </div>
        </Card>
      ) : <>
      <div className="grid gap-3 xl:grid-cols-[1.6fr_1fr]">
        <Card title={oneDay ? "By hour" : "By day"} icon={<CalendarClock />} sub="Delivered, opened and clicked. Hover for numbers" info={<ul><li>Each point counts the emails created on that {oneDay ? "hour" : "day"} (your timezone): delivered, opened, clicked, and failed (failed plus bounced).</li><li>Only emails to a student in your list are counted.</li><li>Opens are approximate: some email apps block the tracking image.</li></ul>}>
          {series.length === 0 ? <Empty title="No emails in this period" desc="Pick a longer period." /> : (
            <AreaChart per={oneDay ? "hour" : "day"} labels={labels} series={[{ name: "Delivered", color: "#2f56d6", values: val("sent") }, { name: "Opened", color: "#10b981", values: val("opened") }, { name: "Clicked", color: "#f59e0b", values: val("clicked") }, { name: "Failed", color: "#ef4444", values: val("failed") }]} />
          )}
        </Card>
        <Card title="From sent to sale" icon={<Users />} sub="Distinct people" info={<ul><li>Each student is counted once, however many emails they got in this period.</li><li><b>Emailed</b>: got at least one delivered email. <b>Opened</b> and <b>Clicked</b>: did that on at least one of them.</li><li><b>Clicked, then bought</b>: paid (not refunded) within 7 days after clicking one of these emails.</li></ul>}>
          {Number(t.people) === 0 ? <Empty title="Nothing sent" /> : <Funnel steps={funnel.map(([label, v, color]) => ({ label, value: v, color }))} />}
        </Card>
      </div>

      <ClickSalesCard sales={s} sub="Emails of this period · clicked, then paid within 7 days" />

      <Card title="Campaigns" pad={false} sub="Every campaign sent in this period. “Bought” counts students who clicked the email and paid within 7 days." info={<ul><li>Campaign emails created in this period, grouped by campaign (up to 50, most delivered first).</li><li><b>Failed</b> includes bounced. <b>Bought after a click</b>: students who clicked the email and paid (not refunded) within 7 days.</li><li>Click a name for its full report. <b>Retarget</b> opens a new draft for students who, for example, opened but did not click.</li></ul>}>
        {camps.length === 0 ? <Empty title="No campaign emails in this period" /> : perf(camps, "name", (r) => `/${slug}/campaigns/${r.id}`, canAct ? (r) => (["sent", "sending"].includes(String(r.cstatus)) ? (
          <ActionForm action={retargetCampaign.bind(null, slug)} className="flex items-center gap-1.5"><input type="hidden" name="campaign_id" value={String(r.id)} />
            <select name="state" className="input" style={{ width: 175 }} aria-label={`Retarget ${r.name}`}>{Object.entries(RETARGET).map(([k, v]) => <option key={k} value={k}>{v.label[0].toUpperCase() + v.label.slice(1)}</option>)}</select><Submit className="btn btn-sm">Retarget</Submit></ActionForm>
        ) : null) : undefined)}
      </Card>
      <Card title="Automatic emails" pad={false} sub="Each automation, all its emails together" info={<ul><li>Emails sent by workflows in this period, all steps of one workflow added together. Test runs are left out.</li><li>Counts work the same as for campaigns: failed includes bounced, bought means paid within 7 days after clicking the email.</li><li><b>Retry failed</b> queues that workflow&apos;s failed emails again.</li></ul>}>
        {autos.length === 0 ? <Empty title="No automatic emails in this period" /> : perf(autos, "name", (r) => `/${slug}/automations/${r.id}`, canAct ? (r) => (Number(r.failed) > 0 ? (
          <ActionForm action={retryWorkflowFailed.bind(null, slug)} className="flex items-center gap-1.5"><input type="hidden" name="workflow_id" value={String(r.id)} /><Submit className="btn btn-sm">Retry {n(r.failed)} failed</Submit></ActionForm>
        ) : null) : undefined)}
      </Card>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))]">
        {heat.length > 0 && (
        <Card title="Best time to send" icon={<Clock />} info={<ul><li>Open rate of delivered emails by the weekday and hour they went out, in your timezone.</li><li>The best hour and day are picked only from slots with at least 20 emails, so one lucky email does not decide it.</li><li>Use it to schedule your next campaign.</li></ul>} sub={bestHour ? `Opens are highest around ${hr(bestHour.b)}${bestDay ? ` on ${DAYS[Number(bestDay.b)]}` : ""}` : "Needs at least 20 emails in an hour"}>
          {heat.length === 0 ? <Empty title="Not enough data" /> : <Heatmap unit="%" min={0} fmt={(v) => String(v)} cells={heat.map((r) => ({ day: Number(r.d), hour: Number(r.h), value: Number(r.sent) >= 5 ? pc(r.opened, r.sent) : 0, hint: `${n(r.sent)} sent` }))} />}
          <p className="hint mt-2">Each square is the open rate of emails sent at that weekday and hour. Squares with fewer than 5 emails are left empty.</p>
        </Card>
        )}
        {domains.length > 0 && (
        <Card title="Inbox providers" icon={<AtSign />} pad={false} sub="Where your emails land" info={<ul><li>Emails in this period grouped by the part of the address after @ (gmail.com, yahoo.com...), the 8 largest.</li><li>Opened and clicked are shares of delivered emails. Failed counts failed and bounced.</li><li>Many failures at one provider usually means it is blocking or spam-filtering your sender: check your DNS records in Email sending.</li></ul>}>
          {domains.length === 0 ? <Empty title="No data" /> : (
            <Table head={["Domain", "Emails", "Opened", "Clicked", "Failed"]}>
              {domains.map((r) => <tr key={String(r.d)}><td className="font-semibold text-ink">{String(r.d)}</td><td className="tabular-nums">{n(r.total)}</td><td className="tabular-nums">{rate(r.opened, r.sent)}</td><td className="tabular-nums">{rate(r.clicked, r.sent)}</td><td className={`tabular-nums ${Number(r.failed) ? "font-semibold text-red-700" : ""}`}>{n(r.failed)}</td></tr>)}
            </Table>
          )}
        </Card>
        )}
      </div>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
        {subjects.length > 0 && (
        <Card title="Best subject lines" pad={false} sub="Open rate, campaigns with at least 30 sent" info={<p>Campaign subjects delivered at least 30 times in this period, ranked by open rate (opened ÷ delivered). Automatic emails are left out. Reuse the style of the top ones.</p>}>
          {subjects.length === 0 ? <Empty title="Not enough data" /> : (
            <RankBars unit="%" data={subjects.map((r) => ({ label: String(r.subject), value: pc(r.opened, r.sent), sub: `${n(r.sent)} sent · ${rate(r.clicked, r.sent)} clicked` }))} />
          )}
        </Card>
        )}
        {kinds.length > 0 && (
        <Card title="By product type" pad={false} sub="Students by the type of course they follow" info={<p>Delivered emails grouped by the type of the course on the student&apos;s record (course, test series, digital product...). Opened and clicked are shares of delivered. Shows which kind of student reads your emails most.</p>}>
          {kinds.length === 0 ? <Empty title="No data" /> : (
            <Table head={["Type", "Delivered", "Opened", "Clicked"]}>
              {kinds.map((r) => <tr key={String(r.k)}><td className="font-semibold text-ink">{KINDS.find(([k]) => k === r.k)?.[1] ?? String(r.k)}</td><td className="tabular-nums">{n(r.sent)}</td><td className="tabular-nums">{rate(r.opened, r.sent)}</td><td className="tabular-nums">{rate(r.clicked, r.sent)}</td></tr>)}
            </Table>
          )}
        </Card>
        )}
        <Card title="Why emails failed" icon={<CircleX />} pad={false} info={<ul><li>Failed and bounced emails in this period, grouped by the error the mail server gave (the 6 most common).</li><li>The count is emails; “people” is different addresses.</li><li><b>Open failed</b> lists them in the email log, where you can see each one.</li></ul>} actions={Number(t.failed) > 0 && <Link href={log("undelivered")} className="btn btn-sm">Open failed</Link>}>
          {reasons.length === 0 ? <Empty title="No failures" desc="Nothing failed in this period." /> : (
            <ul className="divide-y divide-line/70 text-[12.5px]">{reasons.map((r) => <li key={String(r.reason)} className="flex items-start gap-2 px-4 py-2.5"><span className="min-w-0 flex-1 break-words text-ink">{String(r.reason || "No reason given")}</span><span className="shrink-0 tabular-nums text-mute">{n(r.cnt)} · {n(r.people)} people</span></li>)}</ul>
          )}
        </Card>
      </div>

      {(() => { const none = [heat.length === 0 && "Best time to send", domains.length === 0 && "Inbox providers", subjects.length === 0 && "Best subject lines", kinds.length === 0 && "By product type"].filter(Boolean);
        return none.length > 0 && <p className="text-[12px] text-mute">Not enough emails yet for: {none.join(" · ")}. They fill in as more emails go out.</p>; })()}
      </>}

      <Card title="List health" icon={<UserMinus />} sub="Your whole contact list, today" info={<ul><li>Your whole student list right now, not only this period.</li><li><b>Can be emailed</b>: has consent, has not unsubscribed and the address has not bounced. Only these get campaigns.</li><li>The “in this period” number counts students who unsubscribed during the selected dates.</li></ul>}>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {([["Contacts", h.leads, ""], ["Can be emailed", h.mailable, `${pc(h.mailable, h.leads)}% of contacts`], ["Unsubscribed", h.unsub, `${n(unsubs[0]?.n)} in this period`], ["Bounced addresses", h.bounced, "Their address does not work"]] as [string, unknown, string][]).map(([l, v, sub]) => (
            <div key={l} className="rounded-xl bg-gray-50 p-3"><div className="text-[11.5px] text-mute">{l}</div><div className="text-[20px] font-bold text-ink">{n(v)}</div><div className="text-[11.5px] text-mute">{sub}</div></div>
          ))}
        </div>
        <p className="hint mt-2">{Number(t.sent) > 0 && Number(unsubs[0]?.n) > 0 ? `Unsubscribe rate this period: ${pc(unsubs[0]?.n, t.sent)}% of delivered emails. ` : ""}<Badge tone="gray">Tip</Badge> Under 0.5% is healthy. Remove bounced addresses and never mail people who unsubscribed.</p>
      </Card>
    </div>
  );
}

