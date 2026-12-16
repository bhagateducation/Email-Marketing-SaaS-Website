import Link from "next/link";
import { StudentTabs } from "@/components/student-tabs";
import { LabelIcon } from "@/components/icons";
import { BadgeIndianRupee, Ban, Contact, Crown, Download, MailCheck, MailOpen, MailX, Repeat, Search, ShieldOff, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, NewBadge, PageHeader, ScoreBadge, Stat, Table } from "@/components/ui";
import { LinkSpinner, MoreMenu, FilterMenu } from "@/components/client";
import { DateRange } from "@/components/date-range";
import { readScope } from "@/lib/scope";
import { kindSql, leadKindSql } from "@/lib/pure";
import { listDefault, spanOf, spanParams } from "@/lib/range";
import { bulkLeads } from "@/app/actions/leads";
import { LEAD_STATUSES, SCORE_SQL } from "@/lib/domain";
import { SegmentChips } from "@/components/segments";
import { sentence } from "@/lib/fmt";
import { searchSql } from "@/lib/search";
import { pickSort, sortLinks, type SortCols } from "@/lib/table-sort";

export const metadata = { title: "Student database" };
const PER = 50;
/** Columns each list can sort by (every page, on the server). "score", "recent" and "orders" are also the Sort menu's choices. */
const SORTS: Record<"all" | "customers" | "emails", SortCols> = {
  all: { name: ["l.name", "asc"], score: ["score", "desc"], phone: ["l.phone", "asc"], spent: ["spent", "desc"], status: ["l.status", "asc"], mail: ["mail", "asc"], source: ["l.source", "asc"], joined: ["l.id", "desc"] },
  customers: { name: ["name", "asc"], orders: ["orders", "desc"], spent: ["spent", "desc"], first: ["first_at", "desc"], recent: ["last_at", "desc"] },
  emails: { email: ["l.email", "asc"], mail: ["mail", "asc"], source: ["l.source", "asc"], added: ["l.id", "desc"] },
};
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const MAIL_STATUS: Record<string, [string, string]> = {
  mailable: ["Can be emailed", "green"], no_consent: ["No consent", "gray"], unsubscribed: ["Unsubscribed", "orange"], bounced: ["Bounced", "red"], suppressed: ["Suppressed", "red"],
};
const STATUS_SQL = `CASE WHEN l.bounced_at IS NOT NULL THEN 'bounced' WHEN l.unsubscribed_at IS NOT NULL THEN 'unsubscribed'
  WHEN EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id=l.workspace_id AND s.email=l.email) THEN 'suppressed' WHEN l.consent=0 THEN 'no_consent' ELSE 'mailable' END`;

export default async function Customers({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await wsPage(slug, "leads.view");
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}`;
  const tab = sp.tab === "emails" ? "emails" : sp.tab === "customers" ? "customers" : "all";
  const page = Math.max(1, Number(sp.page) || 1), search = (sp.q ?? "").trim().slice(0, 100), find = searchSql(search); // indexed search: see lib/search.ts
  const span = spanOf(sp, tz, listDefault(sp)); // date filter: students added (or, for paid customers, purchases made) in the period; none = all time
  const dateSql = (col: string) => (span ? ` AND ${col} >= ? AND ${col} < ?` : ""), dateP = span ? [span.from, span.to] : [];
  const sort = pickSort(SORTS[tab], sp.sort, sp.dir);
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ tab, q: search, status: sp.status ?? "", sort: sort?.key ?? "", dir: sort && sp.dir ? sort.dir : "", bought: sp.bought ?? "", ...spanParams(span), ...x }).filter(([, v]) => v)).toString();
  const links = (keys: (string | null)[]) => sortLinks(keys, SORTS[tab], sort, (k, d) => `${base}/customers${qs({ sort: k, dir: d, page: "" })}`);

  const scopeKind = await readScope(), scopeSql = scopeKind ? ` AND ${leadKindSql(scopeKind)}` : "";
  // KPI cards follow the same product-type scope as the tables below.
  const eScope = scopeKind ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = e.workspace_id AND ${kindSql("kc")} = '${scopeKind}')` : "";
  // Only the open tab's four tiles are counted, side by side with the table's own queries.
  const tiles = memo(`ck|${id}|${tab === "emails"}|${scopeKind}`, 30_000, async () => (await one(tab === "emails"
    ? `SELECT COUNT(*) emails, COALESCE(SUM(x.mail='mailable'),0) mailable, COALESCE(SUM(x.mail='unsubscribed'),0) unsub, COALESCE(SUM(x.mail='bounced'),0) bounced
       FROM (SELECT ${STATUS_SQL} mail FROM leads l WHERE l.workspace_id=?${scopeSql}) x`
    : `SELECT COUNT(*) customers, COALESCE(SUM(x.paid),0) revenue, COALESCE(SUM(x.orders>1),0) repeaters, COALESCE(SUM(x.first_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)),0) new7
       FROM (SELECT SUM(e.amount) paid, COUNT(*) orders, MIN(e.created_at) first_at FROM enrollments e WHERE e.workspace_id=? AND e.status='active'${eScope} GROUP BY e.lead_id) x`, [id]))!);
  tiles.catch(() => {}); // awaited below; if a table query fails first, this must not become an unhandled rejection

  let rows: Record<string, unknown>[] = [], total = 0;
  if (tab === "all") {
    const hot = sp.bought === "hot" ? ` AND ${SCORE_SQL} >= 50 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')` : "";
    const bought = sp.bought === "yes" ? " AND EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')" : sp.bought === "no" ? " AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active')" : "";
    const where = `l.workspace_id=?${find ? ` AND ${find.sql}` : ""}${bought}${hot}${scopeSql}${dateSql("l.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...dateP];
    const [t, list] = await Promise.all([one(`SELECT COUNT(*) t FROM leads l WHERE ${where}`, p), q(
      `SELECT l.id, l.name, l.email, l.phone, l.status, l.source, l.tags, l.created_at, ${STATUS_SQL} mail, ${SCORE_SQL} score,
         (SELECT COALESCE(SUM(e.amount),0) FROM enrollments e WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') spent,
         (SELECT GROUP_CONCAT(c.name SEPARATOR ' · ') FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.lead_id=l.id AND e.workspace_id=l.workspace_id AND e.status='active') courses
       FROM leads l WHERE ${where} ORDER BY ${sort ? `${sort.sql}, l.id DESC` : sp.bought === "hot" ? "score DESC, l.id DESC" : "l.id DESC"} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER])]);
    total = Number(t?.t ?? 0); rows = list;
  } else if (tab === "customers") {
    const order = sort ? (sort.key === "spent" ? sort.sql : `${sort.sql}, spent DESC`) : "spent DESC";
    const where = `l.workspace_id=? AND e.status='active'${find ? ` AND ${find.sql}` : ""}${scopeKind ? ` AND e.course_id IN (SELECT kc.id FROM courses kc WHERE kc.workspace_id = l.workspace_id AND ${kindSql("kc")} = '${scopeKind}')` : ""}${dateSql("e.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...dateP];
    // The count and the page are independent reads: side by side.
    const [t, list] = await Promise.all([one(`SELECT COUNT(DISTINCT l.id) t FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id WHERE ${where}`, p), q(
      `SELECT l.id, MAX(l.name) name, MAX(l.email) email, MAX(l.phone) phone, COUNT(e.id) orders, COALESCE(SUM(e.amount),0) spent, MIN(e.created_at) first_at, MAX(e.created_at) last_at,
         GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ' · ') courses
       FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id LEFT JOIN courses c ON c.id=e.course_id
       WHERE ${where} GROUP BY l.id ORDER BY ${order} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER])]);
    total = Number(t?.t ?? 0); rows = list;
  } else {
    const st = MAIL_STATUS[sp.status ?? ""] ? sp.status : "";
    const where = `l.workspace_id=?${find ? ` AND ${find.sql}` : ""}${st ? ` AND (${STATUS_SQL})=?` : ""}${scopeSql}${dateSql("l.created_at")}`;
    const p = [id, ...(find?.params ?? []), ...(st ? [st] : []), ...dateP];
    const [t, list] = await Promise.all([one(`SELECT COUNT(*) t FROM leads l WHERE ${where}`, p),
      q(`SELECT l.id, l.name, l.email, l.source, l.created_at, ${STATUS_SQL} mail FROM leads l WHERE ${where} ORDER BY ${sort ? `${sort.sql}, l.id DESC` : "l.id DESC"} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER])]);
    total = Number(t?.t ?? 0); rows = list;
    const ids = rows.map((r) => r.id);
    const eng = new Map(ids.length ? (await q(
      `SELECT lead_id, COUNT(*) sent, SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked, MAX(sent_at) last_sent
       FROM messages WHERE workspace_id=? AND lead_id IN (?) AND status='sent' GROUP BY lead_id`, [id, ids])).map((r) => [r.lead_id, r]) : []);
    rows = rows.map((r) => ({ ...r, ...(eng.get(r.id) ?? {}) }));
  }
  const k = await tiles;
  const pages = Math.max(1, Math.ceil(total / PER));
  const fresh = (d: unknown) => !!d && Date.now() - +new Date(d as string) < 7 * 864e5;

  return (
    <>
      <PageHeader title="Student database" icon={<Contact />} tone="green" desc="Every student in one place: paid or not, what they bought, and whether you can email them." info={<><p>Three views of the same students, kept up to date by your Appx webhooks.</p><ul><li><b>All students</b>: everyone, with courses bought and total paid. Tick rows to change status, tag or delete in bulk.</li><li><b>Paid customers</b>: lifetime value, repeat buyers, first and last purchase.</li><li><b>Email database</b>: who can be emailed, who unsubscribed or bounced, and opens and clicks.</li></ul><p>The four tiles count all time and skip refunded orders; the dates you pick filter only the table (students added, or for paid customers, purchases made). Click a tile to open its list.</p></>}>
        <DateRange href={`${base}/customers`} span={span} all keep={{ tab, q: search, status: sp.status, bought: sp.bought, sort: sp.sort, dir: sort && sp.dir ? sort.dir : undefined }} />
        {ctx.can("leads.export") && <a href={`${base}/leads/export?${new URLSearchParams(Object.entries({ q: search, ...spanParams(span), smart: tab === "customers" ? "buyers" : "" }).filter(([, v]) => v))}`} className="btn"><Download className="h-3.5 w-3.5" />Export CSV</a>}
      </PageHeader>

      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tab !== "emails" ? <>
          <Stat href={`${base}/customers?tab=customers`} icon={<Crown />} tone="green" label="Paying customers" value={n(k.customers)} sub={`${n(k.new7)} new this week`} />
          <Stat href={`${base}/enrollments`} icon={<BadgeIndianRupee />} tone="purple" label="Lifetime revenue" value={money(Number(k.revenue))} />
          <Stat href={`${base}/customers?tab=customers`} icon={<Users />} tone="blue" label="Average lifetime value" value={money(k.customers ? Math.round(Number(k.revenue) / Number(k.customers)) : 0)} />
          <Stat href={`${base}/customers?tab=customers&sort=orders`} icon={<Repeat />} tone="orange" label="Repeat customers" value={n(k.repeaters)} sub={k.customers ? `${Math.round((Number(k.repeaters) / Number(k.customers)) * 100)}% of customers` : undefined} />
        </> : <>
          <Stat href={`${base}/customers?tab=emails`} icon={<Users />} tone="blue" label="Email addresses" value={n(k.emails)} />
          <Stat href={`${base}/customers?tab=emails&status=mailable`} icon={<MailCheck />} tone="green" label="Can be emailed" value={n(k.mailable)} sub={k.emails ? `${Math.round((Number(k.mailable) / Number(k.emails)) * 100)}% of list` : undefined} />
          <Stat href={`${base}/customers?tab=emails&status=unsubscribed`} icon={<MailX />} tone="orange" label="Unsubscribed" value={n(k.unsub)} />
          <Stat href={`${base}/customers?tab=emails&status=bounced`} icon={<Ban />} tone="red" label="Bounced" value={n(k.bounced)} />
        </>}
      </div>

      <StudentTabs slug={slug} current={tab} qs={new URLSearchParams(Object.entries({ q: search, ...spanParams(span) }).filter(([, v]) => v)).toString()} />
      <SegmentChips href={(k) => `${base}/leads?smart=${k}`} />

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/80 p-3">
        <form className="filters min-w-[260px] flex-1" role="search" aria-label="Search and filter students">
          <input type="hidden" name="tab" value={tab} />
          {Object.entries(spanParams(span)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {sort && sp.dir && <input type="hidden" name="dir" value={sort.dir} />}
          <label className="grow-field"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={search} placeholder="Search name, email or phone" className="input pl-8" /></span></label>
          <FilterMenu count={[sp.bought, sp.sort, sp.status].filter(Boolean).length} clearHref={`${base}/customers${tab === "all" ? "" : `?tab=${tab}`}`}>
          {tab === "all" ? <><label className="block"><span className="label"><LabelIcon text="Paid" />Paid or not</span><select name="bought" defaultValue={sp.bought ?? ""} className="input" aria-label="Paid or not"><option value="">Paid and not paid</option><option value="hot">Hot leads, not paid</option><option value="yes">Paid students</option><option value="no">Not paid yet</option></select></label>
              <label className="block"><span className="label"><LabelIcon text="Sort" />Sort</span><select name="sort" defaultValue={sp.sort ?? ""} className="input" aria-label="Sort"><option value="">Newest first</option><option value="score">Highest lead score</option>{sort && sort.key !== "score" && <option value={sort.key}>By the sorted column</option>}</select></label></>
            : tab === "customers"
            ? <label className="block"><span className="label"><LabelIcon text="Sort" />Sort</span><select name="sort" defaultValue={sp.sort ?? ""} className="input" aria-label="Sort"><option value="">Highest spend</option><option value="recent">Latest purchase</option><option value="orders">Most orders</option>{sort && !["recent", "orders"].includes(sort.key) && <option value={sort.key}>By the sorted column</option>}</select></label>
            : <label className="block"><span className="label"><LabelIcon text="Status" />Mail status</span><select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Mail status"><option value="">Every status</option>{Object.entries(MAIL_STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          </FilterMenu>
          <span className="ml-auto text-xs text-mute">{n(total)} {tab === "emails" ? "addresses" : tab === "all" ? "students" : "customers"}{span ? ` · ${span.label}` : ""}</span>
        </form>
        </div>
        {rows.length === 0 ? <Empty title={search || sp.status || sp.bought || span ? "Nothing matches these filters" : tab === "customers" ? "No paying customers yet" : tab === "all" ? "No students found" : "No email addresses yet"} desc={search || sp.status || sp.bought || span ? "Try another search, period or filter." : tab === "customers" ? "Purchases from your Appx app appear here automatically." : "Signups, demos and imports add students here."} /> : tab === "all" ? (
          <Table start={(page - 1) * PER} bulk={ctx.can("leads.edit") ? { action: bulkLeads.bind(null, slug), noun: "students", withText: "Tag name", options: [...LEAD_STATUSES.map((x) => [`status:${x}`, `Set status: ${sentence(x)}`] as [string, string]), ["tag", "Add a tag"], ["untag", "Remove a tag"], ["delete", "Delete"]] } : undefined}
            head={["Student", "Score", "Phone", "Courses bought", "Paid", "Status", "Mail", "Source", "Joined", ""]} sortLinks={links(["name", "score", "phone", null, "spent", "status", "mail", "source", "joined", null])}>
            {rows.map((r) => {
              const [ml, mt] = MAIL_STATUS[String(r.mail)] ?? ["—", "gray"];
              return (
                <tr key={String(r.id)} data-id={String(r.id)}>
                  <td className="max-w-[230px]"><Link href={`${base}/leads/${r.id}`} className="flex items-center gap-1.5 truncate font-semibold text-ink hover:text-brand"><span className="truncate">{String(r.name || r.email)}</span>{fresh(r.created_at) && <NewBadge />}</Link><span className="block truncate text-xs text-mute">{String(r.email)}</span></td>
                  <td><ScoreBadge score={Number(r.score)} /></td>
                  <td className="whitespace-nowrap">{r.phone ? String(r.phone) : "—"}</td>
                  <td className="max-w-[240px] truncate" title={String(r.courses ?? "")}>{r.courses ? String(r.courses) : <span className="text-mute">Not paid yet</span>}</td>
                  <td className="tabular-nums font-semibold text-ink">{Number(r.spent) ? money(Number(r.spent)) : "—"}</td>
                  <td><Badge>{String(r.status)}</Badge></td><td><Badge tone={mt}>{ml}</Badge></td>
                  <td>{sentence(r.source)}</td><td className="whitespace-nowrap">{fmtDate(r.created_at as Date, tz)}</td>
                  <td className="text-right"><MoreMenu><Link href={`${base}/leads/${r.id}`}>Open profile</Link>{r.phone ? <a href={`tel:${r.phone}`}>Call</a> : null}{r.phone ? <a href={`https://wa.me/${String(r.phone).replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}<a href={`mailto:${r.email}`}>Write an email</a></MoreMenu></td>
                </tr>
              );
            })}
          </Table>
        ) : tab === "customers" ? (
          <Table start={(page - 1) * PER} head={["Customer", "Courses bought", "Orders", "Lifetime value", "First purchase", "Last purchase", ""]} sortLinks={links(["name", null, "orders", "spent", "first", "recent", null])}>
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td className="max-w-[230px]"><Link href={`${base}/leads/${r.id}`} className="flex items-center gap-1.5 truncate font-semibold text-ink hover:text-brand">{String(r.name || r.email)}</Link><span className="block truncate text-xs text-mute">{String(r.email)}</span></td>
                <td className="max-w-[280px] truncate" title={String(r.courses ?? "")}>{String(r.courses ?? "—")}</td>
                <td className="tabular-nums"><span className="inline-flex items-center gap-1.5">{n(r.orders)}{Number(r.orders) > 1 && <Badge tone="blue">repeat</Badge>}</span></td>
                <td className="tabular-nums font-semibold text-ink">{money(Number(r.spent))}</td>
                <td className="whitespace-nowrap">{fmtDate(r.first_at as Date, tz)}</td><td className="whitespace-nowrap">{fmtDate(r.last_at as Date, tz)}</td>
                <td className="text-right"><MoreMenu><Link href={`${base}/leads/${r.id}`}>Open profile</Link>{r.phone ? <a href={`tel:${r.phone}`}>Call {String(r.phone)}</a> : null}<a href={`mailto:${r.email}`}>Write an email</a></MoreMenu></td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table start={(page - 1) * PER} head={["Email", "Mail status", "Source", "Emails sent", "Opened", "Clicked", "Last email", "Added"]} sortLinks={links(["email", "mail", "source", null, null, null, null, "added"])}>
            {rows.map((r) => {
              const [label, tone] = MAIL_STATUS[String(r.mail)] ?? ["—", "gray"];
              return (
                <tr key={String(r.id)}>
                  <td className="max-w-[240px]"><Link href={`${base}/leads/${r.id}`} className="block truncate font-semibold text-ink hover:text-brand">{String(r.email)}</Link><span className="block truncate text-xs text-mute">{String(r.name || "")}</span></td>
                  <td><Badge tone={tone}>{r.mail === "suppressed" ? <><ShieldOff className="h-3 w-3" />{label}</> : label}</Badge></td>
                  <td>{sentence(r.source)}</td><td className="tabular-nums">{n(r.sent)}</td>
                  <td className="tabular-nums">{n(r.opened)}{Number(r.sent) > 0 && <span className="text-mute"> ({Math.round((Number(r.opened ?? 0) / Number(r.sent)) * 100)}%)</span>}</td>
                  <td className="tabular-nums">{n(r.clicked)}</td><td className="whitespace-nowrap">{r.last_sent ? fmtDate(r.last_sent as Date, tz) : "—"}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.created_at as Date, tz)}</td>
                </tr>
              );
            })}
          </Table>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line/80 px-3 py-2 text-xs">
            <span className="text-mute">Page {page} of {pages}</span>
            <div className="flex gap-1.5">{page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn btn-sm">Previous</Link>}{page < pages && <Link href={qs({ page: String(page + 1) })} className="btn btn-sm">Next</Link>}</div>
          </div>
        )}
      </Card>
    </>
  );
}
