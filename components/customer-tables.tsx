"use client";
import Link from "@/components/panel-link";
import { ShieldOff } from "@/components/ico";
import { Badge, NewBadge, ScoreBadge, Table } from "@/components/ui";
import { MoreMenu, type Bulk } from "@/components/client";
import { sentence } from "@/lib/fmt";

type Identity = { id: string; name: string; email: string };
type Student = Identity & {
  phone: string; status: string; courses: string; spent: string; source: string;
  date: string; fresh: boolean; mail: [string, string]; score: number;
};
type Customer = Identity & {
  phone: string; courses: string; orders: number; spent: string; first: string; last: string;
};
type Contact = Identity & {
  source: string; date: string; mail: [string, string]; suppressed: boolean;
  sent: number; opened: number; clicked: number; last: string;
};
type Props<T> = { rows: T[]; base: string; start: number; canExport: boolean };
const count = new Intl.NumberFormat("en-IN");
const n = (value: number) => count.format(value);

export function StudentTable({ rows, base, start, bulk, canExport }: Props<Student> & { bulk?: Bulk }) {
  return (
    <Table canExport={canExport} start={start} bulk={bulk}
      head={["Student", "Score", "Phone", "Courses bought", "Paid", "Status", "Mail", "Source", "Joined", ""]}>
      {rows.map((r) => {
        const [ml, mt] = r.mail;
        return (
          <tr key={r.id} data-id={r.id}>
            <td className="max-w-[230px]"><Link href={`${base}/leads/${r.id}`} className="break-words font-semibold text-ink hover:text-brand">{r.name || r.email}{r.fresh && <> <NewBadge /></>}</Link>{r.name && <span className="block break-words text-[11.5px] text-mute">{r.email}</span>}</td>
            <td data-sort={r.score}><ScoreBadge score={r.score} /></td>
            <td className="whitespace-nowrap">{r.phone ? r.phone : "—"}</td>
            <td className="max-w-[240px] break-words" title={r.courses ?? ""}>{r.courses ? r.courses : <span className="text-mute">Not paid yet</span>}</td>
            <td className="whitespace-nowrap tabular-nums font-semibold text-ink sm:text-right">{r.spent}</td>
            <td><Badge>{r.status}</Badge></td><td><Badge tone={mt}>{ml}</Badge></td>
            <td>{sentence(r.source)}</td><td className="whitespace-nowrap">{r.date}</td>
            <td className="text-right"><MoreMenu><Link href={`${base}/leads/${r.id}`}>Open profile</Link>{r.phone ? <a href={`tel:${r.phone}`}>Call</a> : null}{r.phone ? <a href={`https://wa.me/${r.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}<a href={`mailto:${r.email}`}>Write an email</a></MoreMenu></td>
          </tr>
        );
      })}
    </Table>
  );
}

export function CustomerTable({ rows, base, start, canExport }: Props<Customer>) {
  return (
    <Table canExport={canExport} start={start} head={["Customer", "Courses bought", "Orders", "Lifetime value", "First purchase", "Last purchase", ""]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="max-w-[230px]"><Link href={`${base}/leads/${r.id}`} className="flex items-center gap-1.5 break-words font-semibold text-ink hover:text-brand">{r.name || r.email}</Link>{r.name && <span className="block break-words text-[11.5px] text-mute">{r.email}</span>}</td>
          <td className="max-w-[280px] break-words" title={r.courses ?? ""}>{r.courses ?? "—"}</td>
          <td className="tabular-nums"><span className="inline-flex items-center gap-1.5">{n(r.orders)}{Number(r.orders) > 1 && <Badge tone="blue">repeat</Badge>}</span></td>
          <td className="whitespace-nowrap tabular-nums font-semibold text-ink sm:text-right">{r.spent}</td>
          <td className="whitespace-nowrap">{r.first}</td><td className="whitespace-nowrap">{r.last}</td>
          <td className="text-right"><MoreMenu><Link href={`${base}/leads/${r.id}`}>Open profile</Link>{r.phone ? <a href={`tel:${r.phone}`}>Call {r.phone}</a> : null}<a href={`mailto:${r.email}`}>Write an email</a></MoreMenu></td>
        </tr>
      ))}
    </Table>
  );
}

export function MailTable({ rows, base, start, canExport }: Props<Contact>) {
  return (
    <Table canExport={canExport} start={start} head={["Email", "Mail status", "Source", "Emails sent", "Opened", "Clicked", "Last email", "Added"]}>
      {rows.map((r) => {
        const [label, tone] = r.mail;
        return (
          <tr key={r.id}>
            <td className="max-w-[240px]"><Link href={`${base}/leads/${r.id}`} className="block break-words font-semibold text-ink hover:text-brand">{r.email}</Link><span className="block break-words text-[11px] text-mute">{r.name}</span></td>
            <td><Badge tone={tone}>{r.suppressed ? <><ShieldOff className="h-3 w-3" />{label}</> : label}</Badge></td>
            <td>{sentence(r.source)}</td><td className="tabular-nums">{n(r.sent)}</td>
            <td className="tabular-nums">{n(r.opened)}{Number(r.sent) > 0 && <span className="text-mute"> ({Math.round((Number(r.opened ?? 0) / Number(r.sent)) * 100)}%)</span>}</td>
            <td className="tabular-nums">{n(r.clicked)}</td><td className="whitespace-nowrap">{r.last}</td>
            <td className="whitespace-nowrap">{r.date}</td>
          </tr>
        );
      })}
    </Table>
  );
}
