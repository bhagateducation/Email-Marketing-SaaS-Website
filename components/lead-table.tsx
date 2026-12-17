"use client";
import Link from "@/components/panel-link";
import { Badge, Table } from "@/components/ui";
import { MoreMenu, type Bulk } from "@/components/client";
import { LeadForm } from "@/components/lead-form";
import { RecordEditor } from "@/components/record-editor";
import { sentence } from "@/lib/fmt";

type Lead = {
  id: number; name: string; email: string; phone: string | null; course_id: number | null;
  course: string | null; status: string; tags: string | null; source: string; date: string;
  mailStatus: "bounced" | "unsubscribed" | "can email" | "no consent";
  latest: string | null; sent: number; opened: number; purchases: number; spent: string; refunds: number;
};

const MAIL: Record<string, [string, "green" | "blue" | "red" | "gray" | "orange" | "teal" | "purple"]> = { opened: ["Opened", "teal"], clicked: ["Clicked", "purple"], queued: ["Waiting", "blue"], sending: ["Sending", "blue"], sent: ["Delivered", "green"], failed: ["Failed", "red"], bounced: ["Bounced", "red"], skipped: ["Not sent", "gray"], paused: ["On hold", "orange"] };
const mailTones = { bounced: "red", unsubscribed: "orange", "can email": "green", "no consent": "gray" };

export function LeadTable({ rows, slug, start, canExport, bulk, statuses, courses }: {
  rows: Lead[]; slug: string; start: number; canExport: boolean; bulk?: Bulk; statuses: string[]; courses: [number, string][];
}) {
  const base = `/${slug}/leads`;
  return (
    <Table canExport={canExport} start={start} bulk={bulk}
      head={["Lead", "Phone", "Course", "Source", "Tags", "Email", "Emails sent", "Purchase", "Status", "Added", ""]}>
      {rows.map((l) => {
        const tags = (l.tags ?? "").split(",").filter(Boolean);
        const [label, tone] = MAIL[l.latest ?? ""] ?? [sentence(l.latest), "gray"];
        return (
          <tr key={l.id} data-id={l.id}>
            <td className="max-w-[230px]">
              <Link href={`${base}/${l.id}`} className="block break-words font-semibold text-ink hover:text-brand">{l.name || l.email}</Link>
              {l.name && <span className="block break-words text-[11.5px] text-mute">{l.email}</span>}
            </td>
            <td className="whitespace-nowrap tabular-nums">{l.phone ?? "—"}</td>
            <td className="max-w-[240px] break-words">{l.course ?? "—"}</td>
            <td className="max-w-[160px] break-words">{sentence(l.source)}</td>
            <td className="max-w-[150px]">{!tags.length ? "—" : (
              <div className="flex flex-wrap items-center gap-1">
                {tags.slice(0, 2).map((tag) => <Badge key={tag} tone="gray">{tag}</Badge>)}
                {tags.length > 2 && <MoreMenu label="All tags" icon={<span className="chip tone-gray">+{tags.length - 2}</span>}>
                  <div className="flex max-w-[260px] flex-wrap gap-1 p-2">
                    {tags.map((tag) => <Link key={tag} href={`${base}?tag=${encodeURIComponent(tag)}`} className="chip tone-gray hover:text-brand">{tag}</Link>)}
                  </div>
                </MoreMenu>}
              </div>
            )}</td>
            <td><Badge tone={mailTones[l.mailStatus]}>{l.mailStatus}</Badge></td>
            <td data-sort={l.sent}>{!l.latest ? <span className="text-mute">No email yet</span> : (
              <Link href={`/${slug}/emails?${new URLSearchParams({ tab: "log", q: l.email, range: "all" })}`} title="This student's emails" className="inline-flex flex-col items-start gap-0.5 hover:opacity-80">
                <Badge tone={tone}>{label}</Badge>
                <span className="text-[11.5px] whitespace-nowrap text-mute tabular-nums">{l.sent} sent{l.opened ? ` · ${l.opened} opened` : ""}</span>
              </Link>
            )}</td>
            <td data-sort={l.purchases}>{l.purchases ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <Badge tone="green">Bought{l.purchases > 1 ? ` ×${l.purchases}` : ""}</Badge>
                <span className="text-[11.5px] font-semibold text-ink tabular-nums">{l.spent}</span>
                {l.refunds ? <span className="text-[11.5px] text-red-700">{l.refunds} refunded</span> : null}
              </span>
            ) : l.refunds ? <Badge tone="red">Refunded</Badge> : <Badge tone="gray">Not bought</Badge>}</td>
            <td><Badge>{l.status}</Badge></td>
            <td className="whitespace-nowrap">{l.date}</td>
            <td className="text-right"><div className="flex items-center justify-end gap-1">
              {bulk && <RecordEditor title="Edit lead" record={l.name || l.email}>
                <LeadForm slug={slug} statuses={statuses} courses={courses} lead={l} />
              </RecordEditor>}
              <MoreMenu>
                <Link href={`${base}/${l.id}`}>Open profile</Link>
                {l.phone && <a href={`tel:${l.phone}`}>Call</a>}
                {l.phone && <a href={`https://wa.me/${l.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                <a href={`mailto:${l.email}`}>Write an email</a>
                {l.course_id && <Link href={`${base}?course_id=${l.course_id}`}>Same course leads</Link>}
              </MoreMenu>
            </div></td>
          </tr>
        );
      })}
    </Table>
  );
}
