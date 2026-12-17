import Link from "@/components/panel-link";
import { Activity, Banknote, CalendarClock, Contact, Film, GraduationCap, Network } from "lucide-react";
import { Badge, Card, Empty, PageHeader, Table } from "@/components/ui";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { memo } from "@/lib/memo";
import { APPX_EVENTS, isAppxEvent, normalize, parseBody } from "@/lib/appx-map";
import { spanOf } from "@/lib/range";
import { kindSql, leadKindSql } from "@/lib/pure";
import { readScope } from "@/lib/scope";
import { MonitorRefresh } from "./refresh";

export const metadata = { title: "Live monitor" };
const tabs = [
  ["signup", "Signups", Contact], ["purchase", "Purchases", Banknote], ["video", "Video watches", Film],
  ["demo-lead", "Demo leads", GraduationCap], ["other", "Other events", Network],
] as const;
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");
const eventLabel = (key: string) => isAppxEvent(key) ? APPX_EVENTS[key].label : key;
const other = "e.event NOT IN ('signup','purchase','demo-lead','video-watched')";

export default async function Monitor({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const { slug } = await params;
  const [ctx, sp, scope] = await Promise.all([wsPage(slug, "leads.view"), searchParams, readScope()]);
  const [tab, label] = tabs.find(([id]) => id === sp.tab) ?? tabs[0];
  const { id, timezone } = ctx.ws, { from } = spanOf({}, timezone, "today")!;
  const video = tab === "video", base = "/" + slug;
  const leads = " LEFT JOIN leads l ON l.workspace_id=e.workspace_id AND l.id=e.lead_id ";
  const filter = "e.workspace_id=? AND e.source='appx' AND e.created_at>=? AND e.status IN ('processed','logged')" + (scope ? " AND " + leadKindSql(scope) : "");
  const videos = "v.workspace_id=? AND v.last_at>=? AND v.last_at<=UTC_TIMESTAMP()" +
    (scope ? " AND EXISTS (SELECT 1 FROM courses c WHERE c.workspace_id=v.workspace_id AND c.id=v.course_id AND " + kindSql("c") + "=?)" : "");
  const videoParams = scope ? [id, from, scope] : [id, from];
  const [counts, rows, popular] = await Promise.all([
    memo("feed|" + [id, +from, scope].join("|"), 12_000, async () => {
      const [events, clips] = await Promise.all([
        q("SELECT e.event,COUNT(*) n FROM inbound_events e " + (scope ? leads : "") + " WHERE " + filter + " GROUP BY e.event", [id, from]),
        q("SELECT COUNT(*) n FROM video_views v WHERE " + videos, videoParams),
      ]);
      const sums = new Map<string, number>([["video", Number(clips[0].n)]]);
      for (const row of events) {
        if (row.event === "video-watched") continue;
        const key = ["signup","purchase","demo-lead"].includes(row.event) ? row.event : "other";
        sums.set(key, (sums.get(key) || 0) + Number(row.n));
      }
      return sums;
    }),
    // Drive the feed from ws_last, stopping after 50 matching watches. Joining
    // students first forces a sort of every watch in the workspace.
    video ? q("SELECT v.lead_id,l.name,l.email,l.phone,v.course,v.title,v.last_at at_time,v.views FROM video_views v STRAIGHT_JOIN leads l ON l.workspace_id=v.workspace_id AND l.id=v.lead_id WHERE " + videos + " ORDER BY v.last_at DESC, v.lead_id DESC, v.video_key DESC LIMIT 50", videoParams)
      : q("SELECT e.id,e.event,e.payload,e.created_at at_time,l.id lead_id,l.name,l.email,l.phone FROM inbound_events e " + leads + " WHERE " + filter + " AND " + (tab === "other" ? other : "e.event=?") + " ORDER BY e.created_at DESC,e.id DESC LIMIT 50", tab === "other" ? [id, from] : [id, from, tab]),
    video ? memo("feed-top|" + [id, +from, scope].join("|"), 60_000, () =>
      q("SELECT v.course, v.title, COUNT(DISTINCT v.lead_id) students FROM video_views v WHERE " + videos + " GROUP BY v.course,v.title ORDER BY students DESC, v.title LIMIT 5", videoParams), 90_000) : [],
  ]);
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const head = video ? ["Student", "Video", "Course", "Total views", "Last watch"]
    : ["Student", "Received", "Phone", tab === "signup" ? "Location" : tab === "other" ? "Event" : "Course", tab === "purchase" ? "Amount" : "Email"];
  function line(r: Row) {
    const who = r.name || r.email || "No student linked";
    const item = <td className="max-w-[220px] break-words font-semibold">{r.lead_id ? <Link prefetch={false} href={base + "/leads/" + r.lead_id} className="hover:text-brand">{who}</Link> : who}</td>;
    if (video) return <tr key={JSON.stringify([r.lead_id,r.title,r.course])}>{item}<td className="max-w-xs break-words">{r.title}</td><td className="max-w-xs break-words">{r.course || "—"}</td><td className="font-semibold tabular-nums">{n(r.views)}</td><td className="whitespace-nowrap text-mute tabular-nums">{clock.format(r.at_time)}</td></tr>;
    const detail = normalize(parseBody(r.payload || "{}"), r.event);
    return <tr key={r.id}>{item}<td className="whitespace-nowrap text-mute tabular-nums">{clock.format(r.at_time)}</td><td className="whitespace-nowrap tabular-nums">{r.phone || "—"}</td>
      <td>{tab === "signup" ? [detail.district, detail.state].filter(Boolean).join(", ") || "—" : tab === "other" ? <Badge tone="blue">{eventLabel(r.event)}</Badge> : detail.course || "—"}</td>
      <td className={tab === "purchase" ? "font-semibold whitespace-nowrap text-teal-800 tabular-nums" : "max-w-[240px] break-words"}>{tab === "purchase" ? money.format(detail.amount) : r.email || "—"}</td></tr>;
  }
  return <>
    <PageHeader title="Live monitor" icon={<Activity />} desc={"Today’s AppX activity · " + timezone}>
      <MonitorRefresh />
      {ctx.can("settings.manage") && <Link className="btn" href={base + "/integrations/appx"}>AppX settings</Link>}
    </PageHeader>
    <nav aria-label="Activity type" className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5 xl:gap-3">
      {tabs.map(([key, title, Icon]) => <Link key={key} prefetch={false} href={"?tab=" + key} aria-current={key === tab ? "page" : undefined}
        className="card group flex min-w-0 flex-col justify-between gap-2 p-3 transition-colors last:col-span-2 hover:border-brand aria-current:border-brand aria-current:ring-1 aria-current:ring-brand md:last:col-span-1 xl:p-4">
        <span className="flex min-w-0 items-center justify-between gap-1.5 text-[13px] leading-tight font-semibold text-copy group-aria-current:text-brand">
          {title}
          <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${({signup:"tone-blue", purchase:"bg-teal-50 text-teal-800", video:"tone-violet", "demo-lead":"bg-lime-50 text-lime-800", other:"tone-gray"})[key]}`}>
            <Icon className="size-4" aria-hidden />
          </span>
        </span>
        <span className="text-[22px] leading-tight font-semibold tracking-tight text-ink tabular-nums">{n(counts.get(key))}</span>
      </Link>)}
    </nav>
    <Card title={label} icon={<CalendarClock />} pad={false} sub={video ? "One row per student and video. Total views include previous days." : "Latest 50 accepted events today, excluding retries."}>
      {rows.length > 0 ? <Table canExport={ctx.can("leads.export")} head={head}>{rows.map(line)}</Table> :
        <Empty title="No matching activity today" desc="New events will appear here as they arrive." />}
    </Card>
    {popular.length > 0 && <Card title="Most watched today" className="mt-4" sub="Ranked by distinct students" pad={false}>
      <Table head={["Video","Course","Students"]}>{popular.map((v,i) => <tr key={i}><td>{v.title}</td><td>{v.course || "—"}</td>
        <td><div className="flex items-center gap-3 tabular-nums"><span className="min-w-8 font-semibold">{n(v.students)}</span>
          <span aria-hidden className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-bar sm:block"><span className="block h-full rounded-full bg-[var(--violet)]" style={{ width: `${100 * Number(v.students) / Math.max(1, Number(popular[0].students))}%` }} /></span>
        </div></td></tr>)}</Table>
    </Card>}
  </>;
}
