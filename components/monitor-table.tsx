"use client";

import Link from "@/components/panel-link";
import { Badge, Table } from "@/components/ui";

export type MonitorLine = {
  key: string; who: string; href: string | null; time: string; fields: [string, string, string];
};

export function MonitorTable({ head, tab, rows, canExport }: {
  head: string[]; tab: string; rows: MonitorLine[]; canExport: boolean;
}) {
  return <Table head={head} canExport={canExport}>{rows.map(({ key, who, href, time, fields }) => {
    const student = <td className="max-w-[220px] break-words font-semibold">
      {href ? <Link href={href} className="hover:text-brand">{who}</Link> : who}
    </td>;
    const at = <td className="whitespace-nowrap text-mute tabular-nums">{time}</td>;
    if (tab === "video") return <tr key={key}>{student}
      <td className="max-w-xs break-words">{fields[0]}</td>
      <td className="max-w-xs break-words">{fields[1]}</td>
      <td className="font-semibold tabular-nums">{fields[2]}</td>{at}
    </tr>;
    return <tr key={key}>{student}{at}
      <td className="whitespace-nowrap tabular-nums">{fields[0]}</td>
      <td>{tab === "other" ? <Badge tone="blue">{fields[1]}</Badge> : fields[1]}</td>
      <td className={tab === "purchase" ? "font-semibold whitespace-nowrap text-[var(--ok-ink)] tabular-nums" : "max-w-[240px] break-words"}>{fields[2]}</td>
    </tr>;
  })}</Table>;
}
