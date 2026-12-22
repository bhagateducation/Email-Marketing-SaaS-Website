"use client";
import Link from "@/components/panel-link";
import { Phone, UserRound } from "@/components/ico";
import { Badge, Table } from "@/components/ui";

type Match = {
  id: number; name: string; phone: string | null; whatsapp: string; email: string;
  course: string | null; activity: string; hits: number; date: string; claimed: boolean; answered: boolean;
};

export function AudienceTable({ slug, rows, offset, canExport }: {
  slug: string; rows: Match[]; offset: number; canExport: boolean;
}) {
  return (
    <Table start={offset} canExport={canExport} head={["Student", "Phone", "Latest course", "Activity", "Times", "Last active", "Claim / call", ""]}>
      {rows.map((r) => {
        const detail = `/${slug}/leads/${r.id}`;
        return <tr key={r.id}>
          <td className="max-w-[240px]"><div className="min-w-0 break-words"><Link className="font-semibold text-ink hover:text-brand" href={detail}>{r.name || r.email}</Link>{r.name && <span className="block text-[11.5px] text-mute">{r.email}</span>}</div></td>
          <td>{r.phone ? <span className="inline-flex flex-wrap items-center gap-1.5">
            <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-brand"><Phone className="size-3" aria-hidden />{r.phone}</a>
            <a className="text-xs text-emerald-700" href={`https://wa.me/${r.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </span> : "—"}</td>
          <td className="max-w-[210px] break-words">{r.course || "—"}</td>
          <td className="max-w-[210px] break-words">{r.activity}</td>
          <td>{r.hits}</td>
          <td>{r.date}</td>
          <td><div className="flex flex-wrap gap-1">{!!r.claimed && <Badge tone="violet">Claimed</Badge>}{!!r.answered && <Badge tone="green">Answered</Badge>}{!r.claimed && !r.answered && "—"}</div></td>
          <td><Link href={detail} aria-label={`Detail for ${r.name || r.email}`} className="btn btn-sm max-sm:size-9 max-sm:p-0"><UserRound className="size-3.5" aria-hidden /><span className="max-sm:hidden">Detail</span></Link></td>
        </tr>;
      })}
    </Table>
  );
}
