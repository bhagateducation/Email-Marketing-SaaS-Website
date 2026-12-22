import { Suspense } from "react";
import Link from "@/components/panel-link";
import Form from "next/form";
import { redirect } from "next/navigation";
import { BadgeIndianRupee, CornerUpRight, Download, Mail, ShoppingBag } from "@/components/ico";
import { DateRange } from "@/components/date-range";
import { SaleEmailCell, SaleType } from "@/components/sale-cells";
import { Card, Empty, PageHeader, Select, Stat, Table } from "@/components/ui";
import { FilterMenu } from "@/components/client";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { one, q } from "@/lib/db";
import { fast } from "@/lib/fast";
import { memoTime } from "@/lib/memo";
import { fmtDate } from "@/lib/pure";
import { spanParams } from "@/lib/range";
import { SALES_PER_PAGE, SALES_EXPORT_LIMIT, matchLabel, salesFilters, salesRows } from "@/lib/sales-report";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Sales" };
const num = (n: number) => Number(n).toLocaleString("en-IN");

export default async function Sales({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const [{ slug }, sp, scope] = await Promise.all([params, searchParams, readScope()]);
  const { ws, can } = await wsPage(slug, "reports.view");
  const filters = salesFilters(sp, ws.timezone), { keep, span, page } = filters;
  const showStudent = can("leads.view"), allowExport = showStudent && can("leads.export");
  const rules = await q("SELECT id,name FROM workflows WHERE workspace_id=? ORDER BY name,id", [ws.id]);
  const base = `/${slug}/sales`, dates = spanParams(span);
  const query = new URLSearchParams({ ...dates, ...keep });
  const firstPage = `${base}?${query}`, reset = `${base}?${new URLSearchParams(dates)}`;
  return (
    <>
      <PageHeader title="Sales" icon={<ShoppingBag />} desc="See which email students clicked before they paid."
        info={<p>Each paid enrollment goes to the last email clicked before purchase, within the selected window. Free and refunded orders are excluded. Filters apply after attribution, so a sale stays with one email.</p>}>
        <DateRange href={base} span={span} keep={keep} all />
        <Form action={base} key={query.toString()}>
          {Object.entries(dates).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <FilterMenu count={[keep.source, keep.workflow, keep.type, keep.window !== "168"].filter(Boolean).length} clearHref={reset}>
            <Select name="source" label="Email source" blank="All emails" defaultValue={keep.source}
              options={[["workflow", "Workflow"], ["campaign", "Campaign"], ["other", "Other email"]]} />
            <Select name="workflow" label="Workflow" blank="Any workflow" defaultValue={keep.workflow}
              options={rules.map((r) => [r.id, r.name] as [number, string])} />
            <Select name="type" label="Purchase type" blank="All types" defaultValue={keep.type} options={Object.entries(matchLabel)} />
            <Select name="window" label="Time after click" defaultValue={keep.window} options={[["168", "7 days"], ["72", "72 hours"]]} />
          </FilterMenu>
        </Form>
      </PageHeader>
      <Suspense key={query.toString() + page} fallback={<Card title="Attributed sales"><p role="status" className="text-sm text-mute">Loading sales attribution…</p></Card>}>
        <SalesResults slug={slug} ws={ws} scope={scope} filters={filters} showStudent={showStudent} allowExport={allowExport} />
      </Suspense>
    </>
  );
}

async function SalesResults({ slug, ws, scope, filters, showStudent, allowExport }: {
  slug: string; ws: Awaited<ReturnType<typeof wsPage>>["ws"]; scope: Awaited<ReturnType<typeof readScope>>; filters: ReturnType<typeof salesFilters>; showStudent: boolean; allowExport: boolean;
}) {
  const { keep, span, page } = filters;
  const [rows, mailed] = await Promise.all([
    salesRows(ws.id, scope, filters, showStudent),
    fast(`sm|${ws.id}|${memoTime(span?.from)}|${memoTime(span?.to)}`, ws.id, () => one(`SELECT COUNT(*) n FROM messages WHERE workspace_id=? AND status='sent'${span ? " AND sent_at>=? AND sent_at<?" : ""}`, [ws.id, ...(span ? [span.from, span.to] : [])])),
  ]);
  const totals = rows[0], orders = Number(totals?.orders ?? 0), pages = Math.max(1, Math.ceil(orders / SALES_PER_PAGE));
  const sent = Number(mailed?.n ?? 0), revenue = Number(totals?.revenue ?? 0), others = Number(totals?.buyers_other ?? 0);
  const plain = !scope && !keep.source && !keep.type && !keep.workflow; // a filtered revenue must not be divided by every email sent
  const base = `/${slug}/sales`, dates = spanParams(span);
  const query = new URLSearchParams({ ...dates, ...keep });
  const firstPage = `${base}?${query}`, reset = `${base}?${new URLSearchParams(dates)}`;
  if (!totals && page > 1) redirect(firstPage);
  return (
    <>
      <div className="metric-grid mb-3">
        <Stat icon={<BadgeIndianRupee />} label="Sales from email" value={money(revenue)} tone="green" sub={`${num(orders)} ${orders === 1 ? "sale" : "sales"} within ${keep.window === "72" ? "72 hours" : "7 days"} of a click`} />
        <Stat icon={<CornerUpRight />} label="Bought another course" value={money(Number(totals?.revenue_other ?? 0))} tone="amber" sub={`${num(others)} ${others === 1 ? "sale" : "sales"} of a different course than the email`} />
        <Stat icon={<Mail />} label="Sales per 1,000 emails" value={plain && sent ? money(Math.round((revenue / sent) * 1000)) : "—"} tone="blue"
          sub={plain ? `${num(sent)} emails delivered, ${(span?.label ?? "all time").toLowerCase()}` : "Clear the filters to see this"} />
      </div>
      <Card title="Attributed sales" className="ctl-in-head" sub={`${num(orders)} paid orders · ${ws.timezone}`} pad={false}
        actions={allowExport && orders > 0 && orders <= SALES_EXPORT_LIMIT ? <a href={`${base}/export?${query}`} className="btn btn-sm" title="Download all these sales as a CSV"><Download className="h-3.5 w-3.5" /><span className="max-sm:sr-only">Download CSV</span></a> : undefined}>
        {!orders ? <Empty title="No sales in this selection" desc="Try a longer period or clear the filters to see more purchases.">
          <Link className="btn btn-sm" href={`${base}?range=30`}>Last 30 days</Link>
        </Empty> : (
          <Table canExport={allowExport} start={(page - 1) * SALES_PER_PAGE} head={[...(showStudent ? ["Student"] : []), "Amount", "Course", "Type", "Email that was sent", "Purchased"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                {showStudent && <td className="max-w-[200px] break-words">{r.lead_id ?
                  <Link className="font-semibold text-ink hover:text-brand" href={`/${slug}/leads/${r.lead_id}`}>{r.student || r.email}</Link> : "Deleted student"}</td>}
                <td className="font-bold tabular-nums text-[var(--ok-ink)]">{money(r.amount)}</td>
                <td className="max-w-[220px] break-words">{r.product || "Archived course"}</td>
                <td><SaleType sale={r} />{r.relation === "other" && r.context_name && <span className="mt-1 block text-xs text-mute">Email was about {r.context_name}</span>}</td>
                <td><SaleEmailCell sale={r} tz={ws.timezone} subject={showStudent} /></td>
                <td className="whitespace-nowrap">{fmtDate(r.purchased, ws.timezone, true)}</td>
              </tr>
            ))}
          </Table>
        )}
        {pages > 1 && <nav aria-label="Sales pages" className="flex flex-wrap items-center justify-end gap-2 p-3 text-sm">
          {page > 1 && <Link href={`${firstPage}&page=${page - 1}`} className="btn btn-sm">Previous</Link>}
          Page {page} of {num(pages)}
          {page < pages && <Link href={`${firstPage}&page=${page + 1}`} className="btn btn-sm">Next</Link>}
        </nav>}
      </Card>
      <p className="mt-3 text-xs text-mute">Course match compares the purchased course with the course recorded on the workflow. Emails with no course on them are marked &ldquo;After an email&rdquo;.</p>
      {allowExport && orders > SALES_EXPORT_LIMIT && <p className="mt-2 text-xs text-mute">Narrow the selection to 10,000 sales or fewer to download a CSV.</p>}
    </>
  );
}
