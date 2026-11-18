import Link from "next/link";
import { BadgeIndianRupee, Ban, Contact, Crown, Download, MailCheck, MailOpen, MailX, Repeat, Search, ShieldOff, Users } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, NewBadge, PageHeader, Stat, Table } from "@/components/ui";
import { MoreMenu } from "@/components/client";

export const metadata = { title: "Customers & emails" };
const PER = 50;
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
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/w/${slug}`;
  const tab = sp.tab === "emails" ? "emails" : "customers";
  const page = Math.max(1, Number(sp.page) || 1), search = (sp.q ?? "").trim().slice(0, 100), like = `%${search}%`;
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ tab, q: search, status: sp.status ?? "", sort: sp.sort ?? "", ...x }).filter(([, v]) => v)).toString();

  const k = (await one(
    `SELECT (SELECT COUNT(DISTINCT lead_id) FROM enrollments WHERE workspace_id=? AND status='active') customers,
            (SELECT COALESCE(SUM(amount),0) FROM enrollments WHERE workspace_id=? AND status='active') revenue,
            (SELECT COUNT(*) FROM (SELECT lead_id FROM enrollments WHERE workspace_id=? AND status='active' GROUP BY lead_id HAVING COUNT(*)>1) x) repeaters,
            (SELECT COUNT(DISTINCT lead_id) FROM enrollments WHERE workspace_id=? AND status='active' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)) new7,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=?) emails,
            (SELECT COUNT(*) FROM leads l WHERE l.workspace_id=? AND l.consent=1 AND l.unsubscribed_at IS NULL AND l.bounced_at IS NULL) mailable,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND unsubscribed_at IS NOT NULL) unsub,
            (SELECT COUNT(*) FROM leads WHERE workspace_id=? AND bounced_at IS NOT NULL) bounced`,
    [id, id, id, id, id, id, id, id],
  ))!;

  let rows: Record<string, unknown>[] = [], total = 0;
  if (tab === "customers") {
    const sort = sp.sort === "recent" ? "last_at DESC" : sp.sort === "orders" ? "orders DESC, spent DESC" : "spent DESC";
    const where = `l.workspace_id=? AND e.status='active'${search ? " AND (l.email LIKE ? OR l.name LIKE ? OR l.phone LIKE ?)" : ""}`;
    const p = search ? [id, like, like, like] : [id];
    total = Number((await one(`SELECT COUNT(DISTINCT l.id) t FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id WHERE ${where}`, p))?.t ?? 0);
    rows = await q(
      `SELECT l.id, MAX(l.name) name, MAX(l.email) email, MAX(l.phone) phone, COUNT(e.id) orders, COALESCE(SUM(e.amount),0) spent, MIN(e.created_at) first_at, MAX(e.created_at) last_at,
         GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ' · ') courses
       FROM leads l JOIN enrollments e ON e.lead_id=l.id AND e.workspace_id=l.workspace_id LEFT JOIN courses c ON c.id=e.course_id
       WHERE ${where} GROUP BY l.id ORDER BY ${sort} LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]);
  } else {
    const st = MAIL_STATUS[sp.status ?? ""] ? sp.status : "";
    const where = `l.workspace_id=?${search ? " AND (l.email LIKE ? OR l.name LIKE ?)" : ""}${st ? ` AND (${STATUS_SQL})=?` : ""}`;
    const p = [id, ...(search ? [like, like] : []), ...(st ? [st] : [])];
    total = Number((await one(`SELECT COUNT(*) t FROM leads l WHERE ${where}`, p))?.t ?? 0);
    rows = await q(`SELECT l.id, l.name, l.email, l.source, l.created_at, ${STATUS_SQL} mail FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...p, PER, (page - 1) * PER]);
    const ids = rows.map((r) => r.id);
    const eng = new Map(ids.length ? (await q(
      `SELECT lead_id, COUNT(*) sent, SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked, MAX(sent_at) last_sent
       FROM messages WHERE workspace_id=? AND lead_id IN (?) AND status='sent' GROUP BY lead_id`, [id, ids])).map((r) => [r.lead_id, r]) : []);
    rows = rows.map((r) => ({ ...r, ...(eng.get(r.id) ?? {}) }));
  }
  const pages = Math.max(1, Math.ceil(total / PER));
  const fresh = (d: unknown) => !!d && Date.now() - +new Date(d as string) < 7 * 864e5;

  return (
    <>
      <PageHeader title="Customers & emails" icon={<Contact />} tone="green" desc="Your paying students with lifetime value, and every email address with its mail status and engagement.">
        {ctx.can("leads.export") && <a href={`${base}/leads/export${tab === "emails" ? "" : "?smart=buyers"}`} className="btn btn-sm"><Download className="h-3.5 w-3.5" />Export CSV</a>}
      </PageHeader>

      <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tab === "customers" ? <>
          <Stat icon={<Crown />} tone="green" label="Paying customers" value={n(k.customers)} sub={`${n(k.new7)} new this week`} />
          <Stat icon={<BadgeIndianRupee />} tone="purple" label="Lifetime revenue" value={money(Number(k.revenue))} />
          <Stat icon={<Users />} tone="blue" label="Average lifetime value" value={money(k.customers ? Math.round(Number(k.revenue) / Number(k.customers)) : 0)} />
          <Stat icon={<Repeat />} tone="orange" label="Repeat customers" value={n(k.repeaters)} sub={k.customers ? `${Math.round((Number(k.repeaters) / Number(k.customers)) * 100)}% of customers` : undefined} />
        </> : <>
          <Stat icon={<Users />} tone="blue" label="Email addresses" value={n(k.emails)} />
          <Stat icon={<MailCheck />} tone="green" label="Can be emailed" value={n(k.mailable)} sub={k.emails ? `${Math.round((Number(k.mailable) / Number(k.emails)) * 100)}% of list` : undefined} />
          <Stat icon={<MailX />} tone="orange" label="Unsubscribed" value={n(k.unsub)} />
          <Stat icon={<Ban />} tone="red" label="Bounced" value={n(k.bounced)} />
        </>}
      </div>

      <nav className="seg-tabs" aria-label="Sections">
        <Link href={`${base}/customers`} aria-current={tab === "customers" ? "page" : undefined} className="seg-tab"><Crown />Customer database</Link>
        <Link href={`${base}/customers?tab=emails`} aria-current={tab === "emails" ? "page" : undefined} className="seg-tab"><MailOpen />Email database</Link>
      </nav>

      <Card pad={false}>
        <form className="flex flex-wrap items-end gap-2 border-b border-line/80 p-3" role="search">
          <input type="hidden" name="tab" value={tab} />
          <label className="min-w-[200px] flex-1"><span className="sr-only">Search</span><span className="relative block"><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input name="q" defaultValue={search} placeholder="Search name, email or phone" className="input pl-8" /></span></label>
          {tab === "customers"
            ? <select name="sort" defaultValue={sp.sort ?? ""} className="input w-auto" aria-label="Sort"><option value="">Highest spend</option><option value="recent">Latest purchase</option><option value="orders">Most orders</option></select>
            : <select name="status" defaultValue={sp.status ?? ""} className="input w-auto" aria-label="Mail status"><option value="">Every status</option>{Object.entries(MAIL_STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select>}
          <button className="btn">Apply</button>
          <span className="ml-auto text-[12px] text-mute">{n(total)} {tab === "customers" ? "customers" : "addresses"}</span>
        </form>
        {rows.length === 0 ? <Empty title={tab === "customers" ? "No paying customers yet" : "No email addresses yet"} desc={tab === "customers" ? "Purchases from your Appx app appear here automatically." : "Signups, demos and imports add addresses here."} /> : tab === "customers" ? (
          <Table head={["Customer", "Courses bought", "Orders", "Lifetime value", "First purchase", "Last purchase", ""]}>
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td className="max-w-[230px]"><Link href={`${base}/leads/${r.id}`} className="flex items-center gap-1.5 truncate font-semibold text-ink hover:text-brand">{String(r.name || r.email)}{fresh(r.first_at) ? <NewBadge /> : null}</Link><span className="block truncate text-[11px] text-mute">{String(r.email)}</span></td>
                <td className="max-w-[280px] truncate" title={String(r.courses ?? "")}>{String(r.courses ?? "—")}</td>
                <td className="tabular-nums">{n(r.orders)}{Number(r.orders) > 1 && <Badge tone="purple">repeat</Badge>}</td>
                <td className="tabular-nums font-semibold text-ink">{money(Number(r.spent))}</td>
                <td className="whitespace-nowrap">{fmtDate(r.first_at as Date, tz)}</td><td className="whitespace-nowrap">{fmtDate(r.last_at as Date, tz)}</td>
                <td className="text-right"><MoreMenu><Link href={`${base}/leads/${r.id}`}>Open profile</Link>{r.phone ? <a href={`tel:${r.phone}`}>Call {String(r.phone)}</a> : null}<a href={`mailto:${r.email}`}>Write an email</a></MoreMenu></td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table head={["Email", "Mail status", "Source", "Emails sent", "Opened", "Clicked", "Last email", "Added"]}>
            {rows.map((r) => {
              const [label, tone] = MAIL_STATUS[String(r.mail)] ?? ["—", "gray"];
              return (
                <tr key={String(r.id)}>
                  <td className="max-w-[240px]"><Link href={`${base}/leads/${r.id}`} className="block truncate font-semibold text-ink hover:text-brand">{String(r.email)}</Link><span className="block truncate text-[11px] text-mute">{String(r.name || "")}</span></td>
                  <td><Badge tone={tone}>{r.mail === "suppressed" ? <><ShieldOff className="h-3 w-3" />{label}</> : label}</Badge></td>
                  <td>{String(r.source).replace(/_/g, " ")}</td><td className="tabular-nums">{n(r.sent)}</td>
                  <td className="tabular-nums">{n(r.opened)}{Number(r.sent) > 0 && <span className="text-mute"> ({Math.round((Number(r.opened ?? 0) / Number(r.sent)) * 100)}%)</span>}</td>
                  <td className="tabular-nums">{n(r.clicked)}</td><td className="whitespace-nowrap">{r.last_sent ? fmtDate(r.last_sent as Date, tz) : "—"}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.created_at as Date, tz)}{fresh(r.created_at) ? <> <NewBadge /></> : null}</td>
                </tr>
              );
            })}
          </Table>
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
