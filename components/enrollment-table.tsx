"use client";
import Link from "@/components/panel-link";
import { Badge, Table } from "@/components/ui";

type Enrollment = {
  id: number; lead_id: number; name: string; email: string; course: string; batch: string | null;
  status: string; amount: string; source: string; offer: string | null; campaign: string | null; date: string;
};

export function EnrollmentTable({ rows, start, slug, canExport }: {
  rows: Enrollment[]; start: number; slug: string; canExport: boolean;
}) {
  return (
    <Table canExport={canExport} start={start} head={["Student", "Course", "Amount", "Recorded by", "Offer", "Campaign", "Date"]}>
      {rows.map((e) => (
        <tr key={e.id}>
          <td className="max-w-[220px]"><Link href={`/${slug}/leads/${e.lead_id}`} className="block break-words font-semibold text-ink hover:text-brand">{e.name || e.email}</Link>{e.name && <span className="block break-words text-[11.5px] text-mute">{e.email}</span>}</td>
          <td className="max-w-[200px]"><span className="block break-words">{e.course}</span>{e.batch && <span className="block break-words text-[11px] text-mute">{e.batch}</span>}</td>
          <td className="tabular-nums font-semibold text-ink sm:text-right"><span className="inline-flex flex-wrap items-center gap-1.5">{e.status === "refunded" ? <s className="font-normal text-mute">{e.amount}</s> : e.amount}{e.status === "refunded" && <Badge tone="red">refunded</Badge>}</span></td>
          <td><Badge tone={e.source === "manual" ? "blue" : "green"}>{e.source === "appx" ? "AppX purchase" : e.source === "checkout" ? "verified checkout" : "manual"}</Badge></td>
          <td className="max-w-[140px] break-words">{e.offer ?? "—"}</td><td className="max-w-[160px] break-words">{e.campaign ?? "—"}</td>
          <td className="whitespace-nowrap">{e.date}</td>
        </tr>
      ))}
    </Table>
  );
}
