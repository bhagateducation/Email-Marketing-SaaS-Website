import Link from "@/components/panel-link";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { PenLine } from "@/components/ico";
import { one, q } from "@/lib/db";
import { memo } from "@/lib/memo";
import { fmtDate } from "@/lib/pure";

const PER = 30;

export async function CampaignList({ id, slug, tz, page }: { id: number; slug: string; tz: string; page: number }) {
  const [summary, rows] = await Promise.all([
    memo(`campaign-list|${id}`, 10_000, async () => {
      const [counts, clicks] = await Promise.all([
        one("SELECT COUNT(*) n, COALESCE(SUM(status='draft'),0) drafts, COALESCE(SUM(status='sent'),0) sent FROM campaigns WHERE workspace_id=?", [id]),
        one(`SELECT COUNT(*) n FROM messages m JOIN campaigns c ON c.id=m.campaign_id AND c.workspace_id=m.workspace_id
          WHERE m.workspace_id=? AND m.clicked_at IS NOT NULL`, [id]),
      ]);
      return { total: Number(counts?.n ?? 0), drafts: Number(counts?.drafts ?? 0), sent: Number(counts?.sent ?? 0), clicks: Number(clicks?.n ?? 0) };
    }, 30_000),
    q(`SELECT c.id, c.name, c.subject, c.status, c.sent_at, c.scheduled_at, c.created_at, s.name segment,
      (SELECT COUNT(*) FROM messages m WHERE m.workspace_id=c.workspace_id AND m.campaign_id=c.id AND m.status='sent') sent,
      (SELECT COUNT(*) FROM messages m WHERE m.workspace_id=c.workspace_id AND m.campaign_id=c.id AND m.clicked_at IS NOT NULL) clicks,
      (SELECT COUNT(*) FROM messages m WHERE m.workspace_id=c.workspace_id AND m.campaign_id=c.id AND m.status IN ('bounced','failed')) bad
      FROM (SELECT id FROM campaigns WHERE workspace_id=? ORDER BY id DESC LIMIT ? OFFSET ?) p
      JOIN campaigns c ON c.id=p.id LEFT JOIN segments s ON s.id=c.segment_id AND s.workspace_id=c.workspace_id ORDER BY c.id DESC`, [id, PER, (page - 1) * PER]),
  ]);
  const base = `/${slug}/campaigns`, pages = Math.max(1, Math.ceil(summary.total / PER));
  return <>
    <div className="metric-grid mb-3">
      <Stat label="Campaigns" value={summary.total} />
      <Stat label="Drafts" value={summary.drafts} tone="orange" icon={<PenLine />} />
      <Stat label="Sent campaigns" value={summary.sent} tone="green" />
      <Stat label="Email clicks" value={summary.clicks.toLocaleString("en-IN")} tone="purple" />
    </div>
    <Card title="Campaign directory" sub={`${summary.total.toLocaleString("en-IN")} campaigns`} pad={false}>
      {!rows.length ? <Empty title={summary.total ? "This page is empty" : "No campaigns yet"} desc="Create a campaign, preview it, send yourself a test, then send or schedule." /> :
        <Table head={["Campaign", "Audience", "Status", "Sent", "Clicks", "Bounced / failed", "When"]}>
          {rows.map((c) => <tr key={c.id}>
            <td className="max-w-[260px]"><Link href={`${base}/${c.id}`} className="block break-words font-semibold text-ink hover:text-brand">{c.name}</Link><span className="block break-words text-[11px] text-mute">{c.subject || "No subject yet"}</span></td>
            <td className="max-w-[150px] break-words">{c.segment ?? "All mailable leads"}</td><td><Badge>{c.status}</Badge></td>
            <td className="tabular-nums">{Number(c.sent).toLocaleString("en-IN")}</td>
            <td className="tabular-nums">{Number(c.clicks).toLocaleString("en-IN")}{Number(c.sent) > 0 && <span className="text-mute"> ({Math.round(Number(c.clicks) / Number(c.sent) * 1000) / 10}%)</span>}</td>
            <td className={Number(c.bad) ? "font-semibold text-red-700" : ""}>{Number(c.bad).toLocaleString("en-IN")}</td>
            <td className="whitespace-nowrap">{fmtDate(c.sent_at ?? c.scheduled_at ?? c.created_at, tz, true)}</td>
          </tr>)}
        </Table>}
      {pages > 1 && <nav aria-label="Campaign pages" className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs">
        <span>Page {page} of {pages}</span><div className="flex gap-2">
          {page > 1 && <Link href={`${base}?page=${page - 1}`} className="btn btn-sm">Previous</Link>}
          {page < pages && <Link href={`${base}?page=${page + 1}`} className="btn btn-sm">Next</Link>}
        </div>
      </nav>}
    </Card>
  </>;
}
