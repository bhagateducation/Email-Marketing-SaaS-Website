"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { INDIA_STATES, INDIA_VIEWBOX } from "@/lib/india-paths";
import { Count } from "@/components/count";

export type GeoRow = { id: string; name: string; sales: number; revenue: number; signups: number };
const inr = (v: number) => "₹" + new Intl.NumberFormat("en-IN").format(Math.round(v));
const num = (v: number) => new Intl.NumberFormat("en-IN").format(v);

/**
 * India by state: the darker the state, the more it sells (or, with the other tab, the more students it sent). Touch or hover a
 * state for its numbers. A state whose sales went up since the last live refresh pulses once. The list beside the map is the
 * same data as text, so nothing depends on seeing the colours.
 */
export function IndiaMap({ rows, period }: { rows: GeoRow[]; period: string }) {
  const [metric, setMetric] = useState<"revenue" | "signups">("revenue");
  const [pick, setPick] = useState<string | null>(null);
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
  const total = rows.reduce((a, r) => a + value(r), 0), shown = byId.get(pick ?? "") ?? ranked[0];
  const top = ranked.slice(0, 7);
  return (
    <div className="geo">
      <div className="geo-map">
        <svg viewBox={INDIA_VIEWBOX} role="group" aria-label={"India map, " + (metric === "revenue" ? "sales" : "students") + " by state"} onMouseLeave={() => setPick(null)}>
          {INDIA_STATES.map(([name, id, d]) => {
            const r = byId.get(id);
            return <path key={id} d={d} className="geo-s" data-l={level(r)} data-on={pick === id || undefined} data-pulse={pulse.has(id) || undefined} tabIndex={r ? 0 : -1}
              role="img" aria-label={name + (r ? ", " + inr(r.revenue) + " from " + num(r.sales) + " sales, " + num(r.signups) + " students" : ", none")}
              onMouseEnter={() => setPick(id)} onFocus={() => setPick(id)} onClick={() => setPick(id)}><title>{name}</title></path>;
          })}
        </svg>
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
            <span><Count value={shown.revenue} prefix="₹" /> · <Count value={shown.sales} /> sales · <Count value={shown.signups} /> students</span>
          </div>
        ) : <p className="geo-empty">No state has sales or students in this period yet. Students show up here when their app events carry a state.</p>}
        <ol className="geo-list">
          {top.map((r) => (
            <li key={r.id} data-on={pick === r.id || undefined} onMouseEnter={() => setPick(r.id)} onMouseLeave={() => setPick(null)}>
              <span className="geo-name">{r.name}</span>
              <i><u style={{ width: Math.max(3, 100 * value(r) / max) + "%" }} /></i>
              <b>{metric === "revenue" ? inr(r.revenue) : num(r.signups)}</b>
            </li>
          ))}
        </ol>
        {ranked.length > top.length && <p className="geo-more">+ {ranked.length - top.length} more states · {metric === "revenue" ? inr(total) : num(total)} in all</p>}
        <p className="geo-credit">Map: @svg-maps/india, CC BY 4.0</p>
      </div>
    </div>
  );
}
