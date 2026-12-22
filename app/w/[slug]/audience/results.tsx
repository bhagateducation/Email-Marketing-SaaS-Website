import Link from "@/components/panel-link";
import { Banknote, Ticket, UsersRound, Wallet } from "@/components/ico";
import { AudienceTable } from "@/components/audience-table";
import { Card, Empty, Stat } from "@/components/ui";
import { actionNames, activityWindow, audienceQuery, type AudienceRule } from "@/lib/audience";
import { q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { fmtDate } from "@/lib/pure";
import { waNumber } from "@/lib/hot-leads";

const PER = 50;

export async function AudienceResults({ id, slug, rule, page, qs, tz, canExport }: {
  id: number; slug: string; rule: AudienceRule; page: number; qs: string; tz: string; canExport: boolean;
}) {
  const now = new Date(), offset = (page - 1) * PER, query = audienceQuery(id, rule, now);
  // Recheck visible contacts on every request while reusing the matching IDs briefly.
  const matching = await memo(`aud|${id}|${JSON.stringify([rule, activityWindow(rule, now).from.getTime(), offset])}`, 10_000,
    () => q(query.page + " LIMIT ? OFFSET ?", [...query.params, PER, offset]), 30_000);
  const summary = matching[0] ?? (offset ? (await q(query.stats, query.params))[0] : { total: 0, paid: 0, unclaimed: 0 });
  const details = audienceQuery(id, rule, now, matching.map((r) => r.id));
  const rows = matching.length ? await q(details.list, details.params) : [];
  const total = Number(summary.total), paid = Number(summary.paid ?? 0), pages = Math.ceil(total / PER);
  const base = `/${slug}/audience`, pageLink = (n: number) => `${base}?${qs}&page=${n}`;
  return <>
    <div className="metric-grid">
      <Stat label="Students" value={total} icon={<UsersRound />} />
      <Stat label="Unpaid" value={total - paid} icon={<Wallet />} tone="amber" />
      <Stat label="Paid" value={paid} icon={<Banknote />} tone="green" />
      <Stat label="No offer claimed" value={Number(summary.unclaimed ?? 0)} icon={<Ticket />} tone="violet" />
    </div>
    <Card title="Matching students" sub={rows.length ? `${offset + 1}–${offset + rows.length} of ${total.toLocaleString("en-IN")}` : undefined} pad={false}>
      {!rows.length ? <Empty title={total ? "This page is empty" : "No matching students"} desc="Try a longer period or remove a filter."><Link className="btn btn-sm" href={total ? pageLink(1) : base}>{total ? "First page" : "Reset filters"}</Link></Empty> :
        <AudienceTable slug={slug} offset={offset} canExport={canExport} rows={rows.map(r => ({
          id: r.id, name: r.name, phone: r.phone, whatsapp: r.phone ? waNumber(String(r.phone)) : "", email: r.email,
          course: r.course, activity: actionNames(r.actions), hits: Number(r.hits), date: fmtDate(r.last_seen, tz, true),
          claimed: !!r.claimed, answered: !!r.answered,
        }))} />}
      {pages > 1 && <nav className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs" aria-label="Audience pages">
        <span>Page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link href={pageLink(page - 1)} className="btn btn-sm">Previous</Link>}
          {page < pages && <Link href={pageLink(page + 1)} className="btn btn-sm">Next</Link>}
        </div>
      </nav>}
    </Card>
  </>;
}
