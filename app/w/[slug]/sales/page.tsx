import Link from "@/components/panel-link";
import { redirect } from "next/navigation";
import { BadgeIndianRupee, Download, Mail, ShoppingBag, Split } from "lucide-react";
import { DateRange } from "@/components/date-range";
import { Badge, Card, Empty, PageHeader, Select, Stat, Table } from "@/components/ui";
import { wsPage } from "@/lib/auth";
import { money } from "@/lib/billing";
import { q } from "@/lib/db";
import { fmtDate } from "@/lib/pure";
import { spanParams } from "@/lib/range";
import { SALES_PER_PAGE, SALES_EXPORT_LIMIT, matchLabel, saleSource, salesFilters, salesRows } from "@/lib/sales-report";
import { readScope } from "@/lib/scope";

export const metadata = { title: "Sales" };
const num = (n: number) => Number(n).toLocaleString("en-IN");

export default async function Sales({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const [{ slug }, sp, scope] = await Promise.all([params, searchParams, readScope()]);
  const { ws, can } = await wsPage(slug, "reports.view");
  const filters = salesFilters(sp, ws.timezone), { keep, span, page } = filters;
  const showStudent = can("leads.view"), allowExport = showStudent && can("leads.export");
  const [rows, rules] = await Promise.all([
    salesRows(ws.id, scope, filters, showStudent),
    q("SELECT id,name FROM workflows WHERE workspace_id=? ORDER BY name,id", [ws.id]),
  ]);
  const totals = rows[0], orders = Number(totals?.orders ?? 0), pages = Math.max(1, Math.ceil(orders / SALES_PER_PAGE));
  const base = `/${slug}/sales`, dates = spanParams(span);
  const query = new URLSearchParams({ ...dates, ...keep });
  const firstPage = `${base}?${query}`, reset = `${base}?${new URLSearchParams(dates)}`;
  if (!totals && page > 1) redirect(firstPage);
  return (
    <>
      <PageHeader title="Sales" icon={<ShoppingBag />} desc="See which email students clicked before they paid."
        info={<p>Each paid enrollment goes to the last email clicked before purchase, within the selected window. Free and refunded orders are excluded. Filters apply after attribution, so a sale stays with one email.</p>}>
        <DateRange href={base} span={span} keep={keep} all />
        {allowExport && orders > 0 && orders <= SALES_EXPORT_LIMIT && <a href={`${base}/export?${query}`} className="btn"><Download className="h-4 w-4" />Download CSV</a>}
      </PageHeader>
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat icon={<BadgeIndianRupee />} label="Email revenue" value={money(Number(totals?.revenue ?? 0))} tone="green" sub={span?.label ?? "All time"} />
        <Stat icon={<Mail />} label="Sales after a click" value={num(orders)} sub={keep.window === "72" ? "Within 72 hours" : "Within 7 days"} />
        <div className="col-span-2 md:col-span-1"><Stat icon={<Split />} label="Bought another course" value={num(totals?.buyers_other ?? 0)} tone="purple"
          sub={`${num(totals?.unknowns ?? 0)} without a course reference`} /></div>
      </div>
      <Card className="mb-3">
        <form method="get" action={base} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1.2fr_1fr_1fr_auto]" key={query.toString()}>
          {Object.entries(dates).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Select name="source" label="Email source" blank="All emails" defaultValue={keep.source}
            options={[["workflow", "Workflow"], ["campaign", "Campaign"], ["other", "Other email"]]} />
          <Select name="workflow" label="Workflow" blank="Any workflow" defaultValue={keep.workflow}
            options={rules.map((r) => [r.id, r.name] as [number, string])} />
          <Select name="type" label="Purchase type" blank="All types" defaultValue={keep.type}
            options={Object.entries(matchLabel)} />
          <Select name="window" label="Time after click" defaultValue={keep.window} options={[["168", "7 days"], ["72", "72 hours"]]} />
          <div className="flex items-center gap-2"><button type="submit" className="btn-primary">Apply</button><Link className="btn" href={reset}>Reset</Link></div>
        </form>
      </Card>
      <Card title="Attributed sales" sub={`${num(orders)} paid orders · ${ws.timezone}`} pad={false}>
        {!orders ? <Empty title="No sales in this selection" desc="Try a longer period or clear the filters to see more purchases.">
          <Link className="btn btn-sm" href={`${base}?range=30`}>Last 30 days</Link>
        </Empty> : (
          <Table canExport={allowExport} start={(page - 1) * SALES_PER_PAGE} head={["Purchased", ...(showStudent ? ["Student"] : []), "Course", "Amount", "Email source", "Clicked", "Course match"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{fmtDate(r.purchased, ws.timezone, true)}</td>
                {showStudent && <td className="max-w-[200px] break-words">{r.lead_id ?
                  <Link className="font-semibold text-ink hover:text-brand" href={`/${slug}/leads/${r.lead_id}`}>{r.student || r.email}</Link> : "Deleted student"}</td>}
                <td className="max-w-[220px] break-words">{r.product || "Archived course"}</td>
                <td className="font-semibold tabular-nums">{money(r.amount)}</td>
                <td className="max-w-[200px] break-words">{saleSource(r)}{r.channel !== "other" && <span className="block text-xs capitalize text-mute">{r.channel}</span>}</td>
                <td>{fmtDate(r.clicked, ws.timezone, true)}</td>
                <td><Badge tone={r.relation === "same" ? "green" : r.relation === "other" ? "purple" : "gray"}>{matchLabel[r.relation]}</Badge>
                  {r.relation === "other" && r.context_name && <span className="block text-xs text-mute">From {r.context_name}</span>}</td>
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
      <p className="mt-3 text-xs text-mute">Course match compares the purchased course with the course recorded on the workflow. Emails without that reference are marked unspecified.</p>
      {allowExport && orders > SALES_EXPORT_LIMIT && <p className="mt-2 text-xs text-mute">Narrow the selection to 10,000 sales or fewer to download a CSV.</p>}
    </>
  );
}
