import Link from "@/components/panel-link";
import { Suspense } from "react";
import { StudentTable, CustomerTable, MailTable } from "@/components/customer-tables";
import { StudentTabs } from "@/components/student-tabs";
import { LabelIcon } from "@/components/icons";
import { BadgeIndianRupee, Ban, Contact, Crown, Download, MailCheck, MailX, Repeat, Search, Users } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { memo, memoTime } from "@/lib/memo";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";
import { FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { readScope } from "@/lib/scope";
import { kindSql, leadKindSql } from "@/lib/pure";
import { listDefault, spanOf, spanParams } from "@/lib/range";
import { bulkLeads } from "@/app/actions/leads";
import { LEAD_STATUSES, SCORE_SQL, JOINED_BASE, JOINED_SCORE, HOT_BASE } from "@/lib/domain";
import { HOT_FROM, SCORED_FROM } from "@/lib/hot-leads";
import { SegmentChips } from "@/components/segments";
import { sentence } from "@/lib/fmt";
import { searchSql } from "@/lib/search";

export const metadata = { title: "Student database" };
const PER = 50;
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const MAIL_STATUS: Record<string, [string, string]> = {
  mailable: ["Can be emailed", "green"], no_consent: ["No consent", "gray"], unsubscribed: ["Unsubscribed", "orange"], bounced: ["Bounced", "red"], suppressed: ["Suppressed", "red"],
};
const STATUS_SQL = `CASE WHEN l.bounced_at IS NOT NULL THEN 'bounced' WHEN l.unsubscribed_at IS NOT NULL THEN 'unsubscribed'
  WHEN EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id=l.workspace_id AND s.email=l.email) THEN 'suppressed' WHEN l.consent=0 THEN 'no_consent' ELSE 'mailable' END`;

function logDirectoryTiming(part: string, started: number) {
  const ms = Date.now() - started;
  if (ms > 500) console.info(`[students] ${part}: ${ms}ms`);
}

async function directoryRead<T>(part: string, read: () => Promise<T>) {
  const started = Date.now();
  try { return await read(); } finally { logDirectoryTiming(part, started); }
}

/** Keep the directory usable while the all-time totals are being counted. */
async function DirectoryMetrics({ id, slug, emails, scopeSql, eScope, scopeKind }: {
  id: number; slug: string; emails: boolean; scopeSql: string; eScope: string; scopeKind: string;
}) {
  const started = Date.now();
  const base = `/${slug}`;
  const k = await memo(`ck|${id}|${emails}|${scopeKind}`, 30_000, async () => (await one(emails
    ? `SELECT COUNT(*) emails,
         COALESCE(SUM(l.bounced_at IS NULL AND l.unsubscribed_at IS NULL AND s.email IS NULL AND l.consent<>0),0) mailable,
         COALESCE(SUM(l.bounced_at IS NULL AND l.unsubscribed_at IS NOT NULL),0) unsub,
         COALESCE(SUM(l.bounced_at IS NOT NULL),0) bounced
       FROM leads l LEFT JOIN suppressions s ON s.workspace_id=l.workspace_id AND s.email=l.email
       WHERE l.workspace_id=?${scopeSql}`
    : `SELECT COUNT(*) customers, COALESCE(SUM(x.paid),0) revenue, COALESCE(SUM(x.orders>1),0) repeaters, COALESCE(SUM(x.first_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)),0) new7
       FROM (SELECT SUM(e.amount) paid, COUNT(*) orders, MIN(e.created_at) first_at FROM enrollments e WHERE e.workspace_id=? AND e.status='active'${eScope} GROUP BY e.lead_id) x`, [id]))!, 90_000);
  logDirectoryTiming(emails ? "email totals" : "customer totals", started);
  return <div className="metric-grid mb-3">
    {!emails ? <>
      <Stat href={`${base}/customers?tab=customers&range=all`} icon={<Crown />} tone="green" label="Paying customers" value={n(k.customers)} sub={`${n(k.new7)} new this week`} />
      <Stat href={`${base}/enrollments?range=all`} icon={<BadgeIndianRupee />} tone="purple" label="Lifetime revenue" value={money(Number(k.revenue))} />
      <Stat href={`${base}/customers?tab=customers&range=all`} icon={<Users />} tone="blue" label="Average lifetime value" value={money(k.customers ? Math.round(Number(k.revenue) / Number(k.customers)) : 0)} />
      <Stat href={`${base}/customers?tab=customers&sort=orders&range=all`} icon={<Repeat />} tone="orange" label="Repeat customers" value={n(k.repeaters)} sub={k.customers ? `${Math.round((Number(k.repeaters) / Number(k.customers)) * 100)}% of customers` : undefined} />
    </> : <>
      <Stat href={`${base}/customers?tab=emails&range=all`} icon={<Users />} tone="blue" label="Email addresses" value={n(k.emails)} />
      <Stat href={`${base}/customers?tab=emails&status=mailable&range=all`} icon={<MailCheck />} tone="green" label="Can be emailed" value={n(k.mailable)} sub={k.emails ? `${Math.round((Number(k.mailable) / Number(k.emails)) * 100)}% of list` : undefined} />
      <Stat href={`${base}/customers?tab=emails&status=unsubscribed&range=all`} icon={<MailX />} tone="orange" label="Unsubscribed" value={n(k.unsub)} />
      <Stat href={`${base}/customers?tab=emails&status=bounced&range=all`} icon={<Ban />} tone="red" label="Bounced" value={n(k.bounced)} />
    </>}
  </div>;
}

export default async function Customers({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const started = Date.now();
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}`;
  const tab = sp.tab === "emails" ? "emails" : sp.tab === "customers" ? "customers" : "all";
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1))), search = (sp.q ?? "").trim().slice(0, 100), find = searchSql(search); // indexed search: see lib/search.ts
  const span = spanOf(sp, tz, listDefault(sp)); // date filter: students added (or, for paid customers, purchases made) in the period; none = all time
  const dateSql = (col: string) => (span ? ` AND ${col} >= ? AND ${col} < ?` : ""), dateP = span ? [span.from, span.to] : [];
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ tab, q: search, status: sp.status ?? "", sort: sp.sort ?? "", bought: sp.bought ?? "", ...spanParams(span), ...x }).filter(([, v]) => v)).toString();

  const scopeKind = await readScope(), scopeSql = scopeKind ? ` AND ${leadKindSql(scopeKind)}` : "";
  const countCached = (key: string, read: () => Promise<Record<string, unknown> | null>) =>
    memo(`ck|${id}|count|${key}`, 5_000, read, 20_000);
  // KPI cards follow the same product-type scope as the tables below.
  const eScope = scopeKind ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scopeKind}')` : "";
  let rows: Record<string, unknown>[] = [], total = 0;
  if (tab === "all") {
    const hot = sp.bought === "hot" ? ` AND ${JOINED_BASE} >= ${HOT_BASE} AND ${JOINED_SCORE} >= 50 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')` : "";
    const from = hot ? SCORED_FROM : sp.sort === "score" ? HOT_FROM : "leads l";
    const bought = sp.bought === "yes" ? " AND EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')" : sp.bought === "no" ? " AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')" : "";
    const where = `l.workspace_id=?${find ? ` AND ${find.sql}` : ""}${bought}${hot}${scopeSql}${dateSql("l.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...dateP];
    // Limit before the correlated score and purchase reads. Score ordering itself needs every candidate.
    const ranked = sp.sort === "score" || !!hot;
    const candidates = ranked ? `${from} WHERE ${where}` : `(SELECT l.id FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?) page JOIN leads l ON l.id=page.id`;
    const [t, list] = await Promise.all([countCached(JSON.stringify(["all", where, p.map(memoTime)]), () => directoryRead("all count", () => one(`SELECT COUNT(*) t FROM ${hot ? from : "leads l"} WHERE ${where}`, p))), directoryRead("all rows", () => q(
      `SELECT l.id, l.name, l.email, l.phone, l.status, l.source, l.created_at, ${STATUS_SQL} mail, ${ranked ? JOINED_SCORE : SCORE_SQL} score,
         (SELECT COALESCE(SUM(e.amount),0) FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') spent,
         (SELECT GROUP_CONCAT(c.name SEPARATOR ' · ') FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') courses
       FROM ${candidates} ORDER BY ${ranked ? "score DESC, l.id DESC LIMIT ? OFFSET ?" : "l.id DESC"}`, [...p, PER, (page - 1) * PER]))]);
    total = Number(t?.t ?? 0); rows = list;
  } else if (tab === "customers") {
    const sort = sp.sort === "recent" ? "last_at DESC" : sp.sort === "orders" ? "orders DESC, spent DESC" : "spent DESC";
    const where = `l.workspace_id=? AND e.status='active'${find ? ` AND ${find.sql}` : ""}${scopeKind ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = l.workspace_id AND ${kindSql("kc")} = '${scopeKind}')` : ""}${dateSql("e.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...dateP];
    const [t, list] = await Promise.all([countCached(JSON.stringify(["customers", where, p.map(memoTime)]), () => directoryRead("customer count", () => one(`SELECT COUNT(DISTINCT l.id) t FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id WHERE ${where}`, p))), directoryRead("customer rows", () => q(
      `SELECT l.id, MAX(l.name) name, MAX(l.email) email, MAX(l.phone) phone, COUNT(e.id) orders, COALESCE(SUM(e.amount),0) spent, MIN(e.created_at) first_at, MAX(e.created_at) last_at,
         GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ' · ') courses
       FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id LEFT JOIN courses c ON c.id=e.course_id
       WHERE ${where} GROUP BY l.id ORDER BY ${sort}, l.id DESC LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]))]);
    total = Number(t?.t ?? 0); rows = list;
  } else {
    const st = MAIL_STATUS[sp.status ?? ""] ? sp.status : "";
    const where = `l.workspace_id=?${find ? ` AND ${find.sql}` : ""}${st ? ` AND (${STATUS_SQL})=?` : ""}${scopeSql}${dateSql("l.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...(st ? [st] : []), ...dateP];
    const [t, list] = await Promise.all([
      countCached(JSON.stringify(["emails", where, p.map(memoTime)]), () => directoryRead("email count", () => one(`SELECT COUNT(*) t FROM leads l WHERE ${where}`, p))),
      directoryRead("email rows", () => q(`SELECT l.id, l.name, l.email, l.source, l.created_at, ${STATUS_SQL} mail FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER])),
    ]);
    total = Number(t?.t ?? 0); rows = list;
    const ids = rows.map((r) => r.id);
    const eng = new Map(ids.length ? (await q(
      `SELECT lead_id, COUNT(*) sent, SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked, MAX(sent_at) last_sent
       FROM messages WHERE workspace_id=? AND lead_id IN (?) AND status='sent' GROUP BY lead_id`, [id, ids])).map((r) => [r.lead_id, r]) : []);
    rows = rows.map((r) => ({ ...r, ...(eng.get(r.id) ?? {}) }));
  }
  logDirectoryTiming(`${tab} directory`, started);
  const pages = Math.max(1, Math.ceil(total / PER));
  const listProps = { base, start: (page - 1) * PER, canExport: ctx.can("leads.export") };
  const identity = (r: Record<string, unknown>) => ({ id: String(r.id), name: String(r.name ?? ""), email: String(r.email) });
  const mailStatus = (r: Record<string, unknown>): [string, string] => MAIL_STATUS[String(r.mail)] ?? ["—", "gray"];
  const fresh = (d: unknown) => !!d && Date.now() - +new Date(d as string) < 7 * 864e5;

  return (
    <>
      <PageHeader title="Student database" icon={<Contact />} tone="green" desc="Purchases, lead scores and email activity." info={<><p>Three views of the same students, kept up to date by your Appx webhooks.</p><ul><li><b>All students</b>: everyone, with courses bought and total paid. Tick rows to change status, tag or delete in bulk.</li><li><b>Paid customers</b>: lifetime value, repeat buyers, first and last purchase.</li><li><b>Email database</b>: who can be emailed, who unsubscribed or bounced, and opens and clicks.</li></ul><p>The four tiles count all time and skip refunded orders; the dates you pick filter only the table (students added, or for paid customers, purchases made). Click a tile to open its list.</p></>}>
        <DateRange href={`${base}/customers`} span={span} all keep={{ tab, q: search, status: sp.status, bought: sp.bought, sort: sp.sort }} />
        {ctx.can("leads.export") && <a href={`${base}/leads/export?${new URLSearchParams(Object.entries({ q: search, ...spanParams(span), smart: tab === "customers" ? "buyers" : "" }).filter(([, v]) => v))}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
      </PageHeader>

      <StudentTabs slug={slug} current={tab} qs={new URLSearchParams(Object.entries({ q: search, ...spanParams(span) }).filter(([, v]) => v)).toString()} />
      <Suspense fallback={<div className="metric-grid mb-3" aria-label="Loading student totals" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="card h-20 animate-pulse bg-page" />)}</div>}>
        <DirectoryMetrics id={id} slug={slug} emails={tab === "emails"} scopeSql={scopeSql} eScope={eScope} scopeKind={scopeKind} />
      </Suspense>

      <SegmentChips href={(k) => `${base}/leads?smart=${k}`} />

      <Card title={tab === "emails" ? "Email directory" : tab === "customers" ? "Customer directory" : "Student directory"} icon={<Users />} pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/80 p-3">
        <form className="filters min-w-0 flex-1" role="search" aria-label="Search and filter students">
          <input type="hidden" name="tab" value={tab} />
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={search} placeholder="Search name, email or phone" className="input pl-8" /></span></label>
          <FilterMenu count={[sp.bought, sp.sort, sp.status].filter(Boolean).length} clearHref={`${base}/customers${tab === "all" ? "" : `?tab=${tab}`}`}>
          {tab === "all" ? <><label className="block"><span className="label"><LabelIcon text="Paid" />Paid or not</span><select name="bought" defaultValue={sp.bought ?? ""} className="input" aria-label="Paid or not"><option value="">Paid and not paid</option><option value="hot">Hot leads, not paid</option><option value="yes">Paid students</option><option value="no">Not paid yet</option></select></label>
              <label className="block"><span className="label"><LabelIcon text="Sort" />Sort</span><select name="sort" defaultValue={sp.sort ?? ""} className="input" aria-label="Sort"><option value="">Newest first</option><option value="score">Highest lead score</option></select></label></>
            : tab === "customers"
            ? <label className="block"><span className="label"><LabelIcon text="Sort" />Sort</span><select name="sort" defaultValue={sp.sort ?? ""} className="input" aria-label="Sort"><option value="">Highest spend</option><option value="recent">Latest purchase</option><option value="orders">Most orders</option></select></label>
            : <label className="block"><span className="label"><LabelIcon text="Status" />Mail status</span><select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Mail status"><option value="">Every status</option>{Object.entries(MAIL_STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          </FilterMenu>
          <span className="ml-auto text-[12px] text-mute">{n(total)} {tab === "emails" ? "addresses" : tab === "all" ? "students" : "customers"}{span ? ` · ${span.label}` : ""}</span>
        </form>
        </div>
        {rows.length === 0 ? <Empty title={search || sp.status || sp.bought || span ? "Nothing matches these filters" : tab === "customers" ? "No paying customers yet" : tab === "all" ? "No students found" : "No email addresses yet"} desc={search || sp.status || sp.bought || span ? "Try another search, period or filter." : tab === "customers" ? "Purchases from your Appx app appear here automatically." : "Signups, demos and imports add students here."} /> : tab === "all" ? (
          <StudentTable {...listProps}
            bulk={ctx.can("leads.edit") ? { action: bulkLeads.bind(null, slug), noun: "students", withText: "Tag name", options: [...LEAD_STATUSES.map((x) => [`status:${x}`, `Set status: ${sentence(x)}`] as [string, string]), ["tag", "Add a tag"], ["untag", "Remove a tag"], ["delete", "Delete"]] } : undefined}
            rows={rows.map((r) => ({
              ...identity(r), phone: String(r.phone ?? ""), status: String(r.status), courses: String(r.courses ?? ""),
              spent: Number(r.spent) ? money(Number(r.spent)) : "—", source: String(r.source), score: Number(r.score),
              fresh: fresh(r.created_at), date: fmtDate(r.created_at as Date, tz), mail: mailStatus(r),
            }))} />
        ) : tab === "customers" ? (
          <CustomerTable {...listProps} rows={rows.map((r) => ({
            ...identity(r), phone: String(r.phone ?? ""), orders: Number(r.orders), courses: String(r.courses ?? "—"),
            spent: money(Number(r.spent)), first: fmtDate(r.first_at as Date, tz), last: fmtDate(r.last_at as Date, tz),
          }))} />
        ) : (
          <MailTable {...listProps} rows={rows.map((r) => ({
            ...identity(r), source: String(r.source), date: fmtDate(r.created_at as Date, tz), mail: mailStatus(r),
            suppressed: r.mail === "suppressed", sent: Number(r.sent ?? 0), opened: Number(r.opened ?? 0),
            clicked: Number(r.clicked ?? 0), last: fmtDate(r.last_sent as Date | undefined, tz),
          }))} />
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line/80 px-3 py-2 text-[12px]">
            <span className="text-mute">Page {page} of {pages}</span>
            <div className="flex gap-1.5">{page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}{page < pages && <Link href={qs({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}</div>
          </div>
        )}
      </Card>
    </>
  );
}
