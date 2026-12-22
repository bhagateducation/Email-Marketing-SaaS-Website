import { Suspense } from "react";
import { Count } from "@/components/count";
import Link from "@/components/panel-link";
import { Activity, Banknote, CalendarClock, Contact, Film, GraduationCap, Network } from "@/components/ico";
import { MonitorTable, type MonitorLine } from "@/components/monitor-table";
import { Card, Empty, PageHeader, Table } from "@/components/ui";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { memo } from "@/lib/memo";
import { APPX_EVENTS, eventsOff, isAppxEvent, normalize, parseBody, type AppxEvent } from "@/lib/appx-map";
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
  const { timezone } = ctx.ws;
  const base = "/" + slug;
  return <>
    <PageHeader title="Live monitor" icon={<Activity />} desc={"Today’s AppX activity · " + timezone}>
      <MonitorRefresh slug={slug} />
      {ctx.can("settings.manage") && <Link className="btn" href={base + "/integrations/appx"}>AppX settings</Link>}
    </PageHeader>
    <Suspense fallback={<div role="status" className="card p-4 text-sm text-mute">Loading today’s activity…</div>}>
      <MonitorDetails slug={slug} ctx={ctx} sp={sp} scope={scope} />
    </Suspense>
  </>;
}

async function MonitorDetails({ slug, ctx, sp, scope }: {
  slug: string; ctx: Awaited<ReturnType<typeof wsPage>>; sp: { tab?: string }; scope: Awaited<ReturnType<typeof readScope>>;
}) {
  // A tab for an event the business switched off is not shown (the monitor would only ever be empty).
  const off = eventsOff(ctx.ws.integration), shown = tabs.filter(([id]) => !off.has(id === "video" ? "video-watched" : (id as AppxEvent)));
  const [tab, label] = shown.find(([id]) => id === sp.tab) ?? shown[0] ?? tabs[tabs.length - 1];
  const { id, timezone } = ctx.ws, { from } = spanOf({}, timezone, "today")!;
  const video = tab === "video", base = "/" + slug;
  const leads = " LEFT JOIN leads l ON l.workspace_id=e.workspace_id AND l.id=e.lead_id ";
  const filter = "e.workspace_id=? AND e.source='appx' AND e.created_at>=? AND e.status IN ('processed','logged')" + (scope ? " AND " + leadKindSql(scope) : "");
  const videos = "v.workspace_id=? AND v.last_at>=? AND v.last_at<=UTC_TIMESTAMP()" +
    (scope ? " AND EXISTS (SELECT 1 FROM courses c WHERE c.workspace_id=v.workspace_id AND c.id=v.course_id AND " + kindSql("c") + "=?)" : "");
  const videoParams = scope ? [id, from, scope] : [id, from];
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const head = video ? ["Student", "Video", "Course", "Total views", "Last watch"]
    : ["Student", "Received", "Phone", tab === "signup" ? "Location" : tab === "other" ? "Event" : "Course", tab === "purchase" ? "Amount" : "Email"];
  // Keep raw AppX payloads server-side. Only visible values cross the client boundary.
  function line(r: Row): MonitorLine {
    const student = {
      who: r.name || r.email || "No student linked",
      href: r.lead_id ? base + "/leads/" + r.lead_id : null,
      time: clock.format(r.at_time),
    };
    if (video) return { ...student, key: JSON.stringify([r.lead_id, r.video_key]), fields: [r.title, r.course || "—", n(r.views)] };
    const detail = normalize(parseBody(r.payload || "{}"), r.event);
    const info = tab === "signup" ? [detail.district, detail.state].filter(Boolean).join(", ") : tab === "other" ? eventLabel(r.event) : detail.course;
    return { ...student, key: String(r.id), fields: [r.phone || "—", info || "—", tab === "purchase" ? money.format(detail.amount) : r.email || "—"] };
  }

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
    memo("feed-rows|" + [id, +from, scope, tab].join("|"), 8_000, async () => (video ? await q("SELECT v.video_key,v.lead_id,l.name,l.email,l.phone,v.course,v.title,v.last_at at_time,v.views FROM video_views v STRAIGHT_JOIN leads l ON l.workspace_id=v.workspace_id AND l.id=v.lead_id WHERE " + videos + " ORDER BY v.last_at DESC, v.lead_id DESC, v.video_key DESC LIMIT 50", videoParams)
      : await q("SELECT e.id,e.event,e.payload,e.created_at at_time,l.id lead_id,l.name,l.email,l.phone FROM inbound_events e " + leads + " WHERE " + filter + " AND " + (tab === "other" ? other : "e.event=?") + " ORDER BY e.created_at DESC,e.id DESC LIMIT 50", tab === "other" ? [id, from] : [id, from, tab])).map(line)),
    video ? memo("feed-top|" + [id, +from, scope].join("|"), 60_000, () =>
      q("SELECT v.course, v.title, COUNT(DISTINCT v.lead_id) students FROM video_views v WHERE " + videos + " GROUP BY v.course,v.title ORDER BY students DESC, v.title LIMIT 5", videoParams), 90_000) : [],
  ]);

  return <>
    <nav aria-label="Activity type" className="mb-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-5">
      {shown.map(([key, title, Icon]) => <Link key={key} prefetch={false} href={"?tab=" + key} aria-current={key === tab ? "page" : undefined}
        className="card group flex min-w-0 flex-col justify-between gap-1.5 p-2.5 transition-colors last:col-span-2 hover:border-brand aria-current:border-brand aria-current:bg-brand/5 aria-current:ring-1 aria-current:ring-brand min-[480px]:last:col-span-1 xl:p-3">
        <span className="flex min-w-0 items-center justify-between gap-1.5 text-[13px] leading-tight font-semibold text-copy group-aria-current:text-brand">
          {title}
          <span className={`gem grid size-7 shrink-0 place-items-center ${({signup:"tone-blue", purchase:"gem-teal", video:"tone-violet", "demo-lead":"gem-lime", other:"tone-gray"})[key]}`}>
            <Icon className="size-4" aria-hidden />
          </span>
        </span>
        <span className="text-[22px] leading-tight font-semibold tracking-tight text-ink tabular-nums"><Count value={Number(counts.get(key) ?? 0)} /></span>
      </Link>)}
    </nav>
    <Card title={label} icon={<CalendarClock />} pad={false} sub={video ? "One row per student and video. Total views include previous days." : "Latest 50 accepted events today, excluding retries."}>
      {rows.length > 0 ? <MonitorTable canExport={ctx.can("leads.export")} head={head} tab={tab} rows={rows} /> :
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
