"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, PlayCircle, ShoppingCart, Target, UserPlus, Zap } from "@/components/ico";
import { DataTable } from "@/components/data-table";
import { Badge, Empty, PageHeader, Tabs } from "@/components/ui";
import { MONITOR_TABS, cellsFor, type MonitorRow, type MonitorTab } from "@/lib/monitor";

const EVERY = 15_000, MAX = 50;
const ICONS = { signup: UserPlus, purchase: ShoppingCart, "video-watched": PlayCircle, "demo-lead": Target, other: Zap };
type Data = { rows: MonitorRow[]; counts: Record<MonitorTab, number>; more?: boolean; cursor?: number };

const maxId = (rows: MonitorRow[]) => rows.reduce((m, r) => Math.max(m, r.id), 0);
const merge = (fresh: MonitorRow[], cur: MonitorRow[]) => {
  const seen = new Set<number>(), out: MonitorRow[] = [];
  for (const r of [...fresh, ...cur]) if (!seen.has(r.id)) { seen.add(r.id); out.push(r); }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id).slice(0, MAX); // newest first, as the server sends them
};

/** The Live Monitor table: asks the feed for rows newer than the newest on screen every 15 s (while the tab is visible) and puts them on top. */
export function MonitorFeed({ slug, base, tab, demo, tz, initial, canSetup }: { slug: string; base: string; tab: MonitorTab; demo: boolean; tz: string; initial: Data; canSetup: boolean }) {
  const [rows, setRows] = useState(initial.rows);
  const [counts, setCounts] = useState(initial.counts);
  const [state, setState] = useState<"live" | "off" | "new">("live");
  const top = useRef(maxId(initial.rows)); // poll cursor: the highest id seen, whatever the order on screen
  // A server refresh of the page (the shell's live updates) brings a newer first page: keep what is on screen and add it.
  useEffect(() => {
    top.current = Math.max(top.current, maxId(initial.rows));
    setRows((cur) => merge(initial.rows, cur));
    setCounts(initial.counts);
  }, [initial]);
  useEffect(() => {
    let stop = false, fails = 0, more = false, timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        try {
          const r = await fetch(`/api/monitor/${encodeURIComponent(slug)}?event=${encodeURIComponent(tab)}&after=${top.current}${demo ? "&demo=1" : ""}`, { cache: "no-store", credentials: "same-origin" });
          if (!r.ok) throw new Error(String(r.status));
          const d = (await r.json()) as Data;
          fails = 0; more = !!d.more; // over 50 new rows: ask again at once until caught up
          setCounts(d.counts);
          top.current = Math.max(top.current, Number(d.cursor) || 0);
          if (d.rows.length) {
            top.current = Math.max(top.current, maxId(d.rows));
            setRows((cur) => merge(d.rows, cur));
            setState("new"); setTimeout(() => setState("live"), 1600);
          } else setState((s) => (s === "off" ? "live" : s));
        } catch { fails++; if (fails >= 2) setState("off"); }
      }
      timer = setTimeout(tick, fails ? Math.min(60_000, EVERY * 2 ** fails) : more && !document.hidden ? 300 : EVERY);
    };
    timer = setTimeout(tick, EVERY);
    const wake = () => { if (document.visibilityState === "visible") { clearTimeout(timer); tick(); } };
    document.addEventListener("visibilitychange", wake);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [slug, tab, demo]);

  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  const when = (iso: string) => fmt.format(new Date(iso)).replace(/\b(am|pm)\b/, (x) => x.toUpperCase());
  const def = MONITOR_TABS.find((t) => t.key === tab)!;
  const label = state === "off" ? "Live updates paused: reconnecting" : "Live: new webhooks appear by themselves every 15 seconds";

  return (
    <>
      <PageHeader title="Live Monitor" desc="Raw webhook feed · auto-refresh 15s" icon={<Activity />}>
        <span className="live-chip !flex-none" data-state={state} title={label} role="status" aria-label={label}>
          <span className="live-chip-dot" aria-hidden />{state === "off" ? "OFFLINE" : "LIVE"}
        </span>
      </PageHeader>
      <Tabs label="Webhook events" active={tab} className="mb-3"
        items={MONITOR_TABS.map((t) => ({ key: t.key, href: `${base}/monitor?event=${t.key}`, label: t.label, icon: ICONS[t.key], extra: <span className="text-xs font-medium text-mute tabular-nums">+{counts[t.key].toLocaleString("en-IN")} today</span> }))} />
      {tab === "video-watched" && (
        <Tabs label="Videos" size="sm" active={demo ? "demo" : "all"} className="mb-3"
          items={[{ key: "all", href: `${base}/monitor?event=video-watched`, label: "All videos" }, { key: "demo", href: `${base}/monitor?event=video-watched&demo=1`, label: "Only demo videos" }]} />
      )}
      <div className="card overflow-hidden">
        <DataTable numbered={false} head={["#ID", ...def.head, tab === "other" ? "Time" : "Received at"]}
          empty={rows.length === 0 ? (
            <Empty title={demo ? "No demo videos watched yet" : `No ${def.label.toLowerCase()} yet`}
              desc={tab === "video-watched" ? "Video watches appear here once the Video Watched webhook is added in Appx." : `New ${def.label.toLowerCase()} appear here the moment Appx sends them.`}>
              {tab === "video-watched" && canSetup && <Link href={`${base}/integrations/appx`} className="btn btn-sm">Appx webhook setup</Link>}
            </Empty>
          ) : undefined}>
          {rows.map((r) => {
            const cells = cellsFor(tab, r);
            const bad = r.status !== "processed" && r.status !== "logged";
            return (
              <tr key={r.id} data-id={r.id}>
                <td className="whitespace-nowrap tabular-nums text-mute">
                  <span className="inline-flex items-center gap-1.5">{r.id}{bad && <span title={r.note}><Badge>{r.status}</Badge></span>}</span>
                </td>
                {cells.map((c, i) => <td key={i} className={i === (tab === "other" ? 1 : 0) ? "font-semibold text-ink" : undefined}>{c || "—"}</td>)}
                <td className="whitespace-nowrap text-mute">{when(r.created_at)}</td>
              </tr>
            );
          })}
        </DataTable>
      </div>
    </>
  );
}
