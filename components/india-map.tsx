"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { INDIA_STATES, INDIA_VIEWBOX } from "@/lib/india-paths";
import { SMALL_STATES, STATE_AT, stateName } from "@/lib/india";
import { Count } from "@/components/count";
import { X } from "@/components/ico";

export type GeoRow = { id: string; name: string; sales: number; revenue: number; signups: number };
export type GeoEvent = { key: string; id: string; name: string; sale: boolean; amount: number; at: string };
const inr = (v: number) => "₹" + new Intl.NumberFormat("en-IN").format(Math.round(v));
const num = (v: number) => new Intl.NumberFormat("en-IN").format(v);
const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.floor(m / 60) + " h ago" : Math.floor(m / 1440) + (m < 2880 ? " day ago" : " days ago");
};
const [VW, VH] = INDIA_VIEWBOX.split(" ").slice(2).map(Number);

/**
 * India by state: the darker the state, the more it sells (or, with the other tab, the more students it sent). Touch or hover a
 * state for its numbers; click it to keep it chosen until it is clicked again or cleared. A state whose sales went up since the last live refresh pulses once. The list beside the map is the
 * same data as text, so nothing depends on seeing the colours.
 *
 * With `live`, the newest sales and signups play on the map one after another: a dot in the state, and a small card saying what
 * happened there and when. A new event that arrives with a live refresh is shown at once.
 */
export function IndiaMap({ rows, period, live }: { rows: GeoRow[]; period: string; live?: GeoEvent[] }) {
  const [metric, setMetric] = useState<"revenue" | "signups">("revenue");
  // What the pointer or keyboard is on right now, and what was clicked. Looking at another state never loses the clicked one.
  const [hover, setHover] = useState<string | null>(null), [kept, setKept] = useState<string | null>(null);
  const pick = hover ?? kept, keep = (id: string) => setKept((x) => (x === id ? null : id));
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const value = (r?: GeoRow) => (r ? (metric === "revenue" ? r.revenue : r.signups) : 0);
  const max = Math.max(1, ...rows.map(value));
  const level = (r?: GeoRow) => { const v = value(r); return v <= 0 ? 0 : Math.min(5, 1 + Math.floor(Math.sqrt(v / max) * 4.999)); };
  const ranked = useMemo(() => [...rows].sort((a, b) => value(b) - value(a)).filter((r) => value(r) > 0), [rows, metric]); // eslint-disable-line react-hooks/exhaustive-deps
  // States that sold more than at the last refresh: they pulse.
  const last = useRef<Map<string, number>>(new Map());
  const [pulse, setPulse] = useState<Set<string>>(new Set());
  useEffect(() => {
    const now = new Map(rows.map((r) => [r.id, r.sales])), up = new Set<string>();
    if (last.current.size) for (const [id, n] of now) if (n > (last.current.get(id) ?? 0)) up.add(id);
    last.current = now;
    if (!up.size) return;
    setPulse(up);
    const t = setTimeout(() => setPulse(new Set()), 2200);
    return () => clearTimeout(t);
  }, [rows]);
  // The live feed: which event the map is showing. `now` is set after the first paint, so server and browser agree on the text.
  const feed = live ?? [], [turn, setTurn] = useState(0), [now, setNow] = useState(0), newest = feed[0]?.key;
  useEffect(() => { setTurn(0); }, [newest]);
  useEffect(() => {
    setNow(Date.now());
    if (feed.length < 2 || pick || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (document.hidden) return; setTurn((x) => (x + 1) % feed.length); setNow(Date.now()); }, 3200);
    return () => clearInterval(t);
  }, [feed.length, pick, newest]);
  const on = feed[turn] ?? feed[0], at = on && STATE_AT[on.id];
  const dots = [...new Map([...feed].reverse().map((e) => [e.id, e])).values()];
  const sum = rows.reduce((a, r) => ({ rev: a.rev + r.revenue, sales: a.sales + r.sales, joined: a.joined + r.signups }), { rev: 0, sales: 0, joined: 0 });
  const total = rows.reduce((a, r) => a + value(r), 0);
  // A chosen state with nothing in this period says so. It must never fall back to another state's numbers.
  const shown: GeoRow | undefined = pick ? byId.get(pick) ?? { id: pick, name: stateName(pick), sales: 0, revenue: 0, signups: 0 } : ranked[0];
  const top = ranked.slice(0, live?.length ? 5 : 7);
  // A finger has no hover: a tap only chooses.
  const over = (id: string) => (e: React.PointerEvent) => { if (e.pointerType !== "touch") setHover(id); };
  return (
    <>
    {live && <div className="geo-totals">
      <div>Sales<b><Count value={sum.rev} prefix="₹" /></b></div><div>Orders<b><Count value={sum.sales} /></b></div>
      <div>New students<b><Count value={sum.joined} /></b></div><div>States active<b><Count value={rows.length} /></b></div>
    </div>}
    <div className="geo">
      <div className="geo-map">
        <div className="geo-stage">
        <svg viewBox={INDIA_VIEWBOX} role="group" aria-label={"India map, " + (metric === "revenue" ? "sales" : "students") + " by state"} onPointerLeave={() => setHover(null)}>
          {INDIA_STATES.map(([name, id, d]) => {
            const r = byId.get(id);
            return <path key={id} d={d} className="geo-s" data-l={level(r)} data-on={pick === id || undefined} data-pulse={pulse.has(id) || undefined} tabIndex={r ? 0 : -1}
              role="img" aria-label={name + (r ? ", " + inr(r.revenue) + " from " + num(r.sales) + " sales, " + num(r.signups) + " students" : ", none")}
              onPointerEnter={over(id)} onClick={() => keep(id)} onBlur={() => setHover(null)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setHover(id); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); keep(id); } }}><title>{name}</title></path>;
          })}
          {INDIA_STATES.map(([name, id, d]) => SMALL_STATES.has(id) && <path key={id} d={d} className="geo-hit" onPointerEnter={over(id)} onClick={() => keep(id)}><title>{name}</title></path>)}
          {pick && <path d={INDIA_STATES.find((x) => x[1] === pick)?.[2]} className="geo-line" aria-hidden />}
          {dots.map((e) => STATE_AT[e.id] && <circle key={e.id} className="geo-dot" data-k={e.sale ? "sale" : "join"} cx={STATE_AT[e.id][0]} cy={STATE_AT[e.id][1]} r="6" />)}
          {at && <circle key={on.key} className="geo-ring" data-k={on.sale ? "sale" : "join"} cx={at[0]} cy={at[1]} r="8" />}
        </svg>
        {at && !pick && <div key={on.key} className="geo-pop" style={{ left: `clamp(80px, ${(100 * at[0]) / VW}%, calc(100% - 80px))`, top: (100 * at[1]) / VH + "%" }} aria-hidden><b>{on.sale ? inr(on.amount) + " sale" : "New student"}</b><span>{on.name}{now ? " · " + ago(on.at, now) : ""}</span></div>}
        </div>
        <div className="geo-legend" aria-hidden><span>Less</span>{[1, 2, 3, 4, 5].map((l) => <i key={l} className="geo-s" data-l={l} />)}<span>More</span></div>
      </div>
      <div className="geo-side">
        <div className="geo-tabs" role="tablist" aria-label="Map shows">
          <button type="button" role="tab" aria-selected={metric === "revenue"} onClick={() => setMetric("revenue")}>Sales</button>
          <button type="button" role="tab" aria-selected={metric === "signups"} onClick={() => setMetric("signups")}>Students</button>
          <span>{period}</span>
        </div>
        {shown ? (
          <div className="geo-now" aria-live="polite">
            <b>{shown.name}</b>
            {!pick ? <em>{metric === "revenue" ? "Most sales" : "Most students"}</em> : kept && <button type="button" onClick={() => { setKept(null); setHover(null); }} aria-label="Clear the chosen state" title="Clear"><X className="h-3.5 w-3.5" aria-hidden /></button>}
            {shown.sales || shown.revenue || shown.signups ? <span key={shown.id}><Count value={shown.revenue} prefix="₹" /> · <Count value={shown.sales} /> {shown.sales === 1 ? "sale" : "sales"} · <Count value={shown.signups} /> {shown.signups === 1 ? "student" : "students"}</span> : <span>No sales or students in this period</span>}
          </div>
        ) : <p className="geo-empty">No state has sales or students in this period yet. Students show up here when their app events carry a state.</p>}
        <ol className="geo-list">
          {top.map((r) => (
            <li key={r.id} data-on={pick === r.id || undefined} onPointerEnter={over(r.id)} onPointerLeave={() => setHover(null)} onClick={() => keep(r.id)}>
              <span className="geo-name">{r.name}</span>
              <i><u style={{ width: Math.max(3, 100 * value(r) / max) + "%" }} /></i>
              <b>{metric === "revenue" ? inr(r.revenue) : num(r.signups)}</b>
            </li>
          ))}
        </ol>
        {feed.length > 0 && (
          <div className="geo-feed">
            <h3><span className="live-dot h-2 w-2 rounded-full bg-emerald-600" aria-hidden />Happening now</h3>
            <ul>{feed.slice(0, 5).map((e) => (
              <li key={e.key} data-k={e.sale ? "sale" : "join"} data-on={e.key === on.key || undefined}><i aria-hidden /><span className="min-w-0 truncate"><b>{e.sale ? inr(e.amount) + " sale" : "New student"}</b> from {e.name}</span><time dateTime={e.at}>{now ? ago(e.at, now) : ""}</time></li>
            ))}</ul>
          </div>
        )}
        {ranked.length > top.length && <p className="geo-more">+ {ranked.length - top.length} more states · {metric === "revenue" ? inr(total) : num(total)} in all</p>}
        <p className="geo-credit">Map: @svg-maps/india, CC BY 4.0</p>
      </div>
    </div>
    </>
  );
}
