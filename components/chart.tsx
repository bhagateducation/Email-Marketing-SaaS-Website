"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { nice, short } from "@/lib/chart-math";

/**
 * One chart for the whole panel: lines, areas, columns, stacked columns and combinations, with proper axes (round ticks, ₹ and k/L/Cr),
 * a tooltip that follows the pointer, finger or arrow keys, change versus the point before, and a summary under the chart
 * (total, average, peak) where every series can be switched on and off. Width follows its box, so text stays readable on a phone.
 */
export type Series = { name: string; color: string; values: number[]; money?: boolean; dashed?: boolean; axis?: "left" | "right"; type?: "area" | "line" | "bar"; agg?: "sum" | "avg" | "last"; unit?: string };
type Props = {
  labels: string[]; series: Series[]; kind?: "area" | "line" | "bars" | "stacked"; height?: number;
  /** Every line on its own scale (no axis), for numbers that cannot share one, like rupees and counts. */
  independent?: boolean; target?: number; targetLabel?: string; hints?: string[]; per?: string; summary?: boolean; empty?: ReactNode;
};

const full = (v: number, money?: boolean, dec = 0, unit = "") => `${money ? "₹" : ""}${v.toLocaleString("en-IN", { maximumFractionDigits: dec })}${unit}`;
const agg = (s: Series) => (s.agg === "avg" ? s.values.reduce((a, v) => a + v, 0) / (s.values.length || 1) : s.agg === "last" ? s.values[s.values.length - 1] ?? 0 : s.values.reduce((a, v) => a + v, 0));

/**
 * Picks the honest form for the data before drawing:
 * - one or two points cannot show a trend, so they are shown as number tiles (with the change when there are two);
 * - rupees and counts never share one chart with two y-axes: each group gets its own panel on the same dates (small multiples).
 */
export function Chart(props: Props) {
  const { labels, series, kind = "area", independent, height = 230 } = props;
  const N = labels.length;
  const lineOnly = kind !== "bars" && kind !== "stacked" && series.every((s) => (s.type ?? kind) !== "bar");
  const hasData = N > 0 && series.some((s) => s.values.some((v) => v));
  if (hasData && lineOnly && N <= 2) return <Snapshot labels={labels} series={series} />;
  const leftS = series.filter((s) => s.axis !== "right"), rightS = series.filter((s) => s.axis === "right");
  // A panel whose series are all zero says nothing: the other panel takes the space (with its own axis).
  const live = (ss: Series[]) => ss.some((s) => s.values.some((v) => v));
  if (hasData && !independent && leftS.length && rightS.length && (!live(leftS) || !live(rightS))) {
    const only = live(leftS) ? leftS : rightS.map((s) => ({ ...s, axis: "left" as const }));
    return <Chart {...props} series={only} />;
  }
  if (hasData && !independent && leftS.length && rightS.length) {
    const h = Math.max(140, Math.round(height * 0.62));
    return (
      <div className="grid gap-3">
        <Plot {...props} series={leftS} height={h} />
        <Plot {...props} series={rightS.map((s) => ({ ...s, axis: "left" as const, type: few(rightS) ? "bar" : s.type }))} height={h} target={undefined} />
      </div>
    );
  }
  // A few people or orders per step (0, 1, 2…) read as columns; the dashed comparison stays a thin line over them.
  if (hasData && lineOnly && few(series)) return <Plot {...props} series={series.map((s) => ({ ...s, type: s.dashed ? "line" : "bar" }))} />;
  return <Plot {...props} />;
}

/** Small whole-number counts (0, 1, 2 orders a day) read as columns; a smooth line through them looks like waves that are not there. */
const few = (ss: Series[]) => ss.every((s) => !s.money && s.values.every((v) => Number.isInteger(v))) && Math.max(0, ...ss.flatMap((s) => s.values)) <= 5;

/** One or two points: the numbers themselves, with the change between the two days when there are two. */
function Snapshot({ labels, series }: { labels: string[]; series: Series[] }) {
  const N = labels.length;
  return (
    <figure className="chart">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${series.length > 3 ? 120 : 140}px, 1fr))` }}>
        {series.map((s) => {
          const now = s.values[N - 1] ?? 0, before = N === 2 ? s.values[0] ?? 0 : null;
          const d = before != null && before > 0 ? Math.round(((now - before) / before) * 100) : null;
          return (
            <div key={s.name} className="rounded-xl border border-line bg-white px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[11.5px] text-copy"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden /><span className="break-words">{s.name}</span></span>
              <span className="mt-0.5 block text-[18px] font-bold leading-tight tabular-nums text-ink">{full(N === 2 ? now : agg(s), s.money, s.agg === "avg" || s.unit ? 1 : 0, s.unit)}</span>
              <span className="block break-words text-[10.5px] text-mute">{s.dashed ? "Same length before" : N === 2 ? <>{labels[1]}{d != null && <span className={`ml-1 font-semibold ${d >= 0 ? "text-emerald-700" : "text-red-700"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}% vs {labels[0]}</span>}</> : labels[0]}</span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-1.5 text-[11px] text-mute">A trend line needs at least 3 days. Pick a longer date range to see one.</figcaption>
    </figure>
  );
}

function Plot({ labels, series, kind = "area", height = 230, independent, target, targetLabel = "Target", hints, per, summary = true, empty }: Props) {
  const uid = useId().replace(/:/g, ""), box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640), [off, setOff] = useState<Set<string>>(new Set()), [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const set = () => setW(Math.max(260, Math.round(el.clientWidth)));
    set(); const ro = new ResizeObserver(set); ro.observe(el); return () => ro.disconnect();
  }, []);
  const N = labels.length, live = series.filter((s) => !off.has(s.name));
  const typeOf = (s: Series) => s.type ?? (kind === "bars" || kind === "stacked" ? "bar" : kind);
  const stacked = kind === "stacked";
  const right = !independent && live.some((s) => s.axis === "right"), H = height;
  const isInt = (ss: Series[]) => ss.every((s) => s.values.every((v) => Number.isInteger(v)));
  // Scales: one for the left axis, one for the right axis, or one per series when independent.
  const maxOf = (ss: Series[]) => Math.max(0, ...(stacked ? labels.map((_, i) => ss.filter((s) => typeOf(s) === "bar").reduce((a, s) => a + (s.values[i] ?? 0), 0)) : []), ...ss.flatMap((s) => (stacked && typeOf(s) === "bar" ? [] : s.values)), target ?? 0);
  const left = live.filter((s) => s.axis !== "right"), rightS = live.filter((s) => s.axis === "right");
  const scaleFor = (ss: Series[]) => nice(maxOf(ss), isInt(ss));
  const L = independent ? null : scaleFor(left.length ? left : live), Rt = right ? scaleFor(rightS) : null;
  const own = (s: Series) => (independent ? nice(Math.max(0, ...s.values), isInt([s])) : s.axis === "right" ? Rt! : L!);
  const money = (ss: Series[]) => ss.length > 0 && ss.every((s) => s.money);
  const unitOf = (ss: Series[]) => (ss.length > 0 && ss.every((s) => s.unit === ss[0].unit) ? ss[0].unit ?? "" : "");
  const P = { l: independent ? 10 : 12 + 6.2 * Math.max(...(L ? [0, L.top].map((v) => short(v, money(left.length ? left : live)).length) : [1])), r: right ? 12 + 6.2 * Math.max(...[0, Rt!.top].map((v) => short(v, money(rightS)).length)) : 12, t: 14, b: 26 };
  const pw = W - P.l - P.r, ph = H - P.t - P.b;
  const bars = live.filter((s) => typeOf(s) === "bar"), barMode = bars.length > 0;
  const slot = pw / Math.max(1, N);
  const x = (i: number) => barMode ? P.l + slot * (i + 0.5) : P.l + (N === 1 ? 0.5 : i / (N - 1)) * pw;
  const y = (s: Series, v: number) => P.t + ph - (v / own(s).top) * ph;
  const yL = (v: number) => P.t + ph - (v / (L?.top ?? 1)) * ph;
  const bw = stacked ? Math.min(40, slot * 0.66) : Math.min(30, (slot * 0.74) / Math.max(1, bars.length));
  const longest = Math.max(1, ...labels.map((l) => l.length)), fit = Math.max(1, Math.floor(pw / (longest * 5.8 + 14))), step = Math.max(1, Math.ceil(N / fit));
  const lineD = (s: Series) => { const pts = s.values.map((v, i) => [x(i), y(s, v)] as const); if (pts.length === 1) return `M${P.l},${pts[0][1]} L${W - P.r},${pts[0][1]}`; return pts.map(([px, py], k) => { if (!k) return `M${px},${py}`; const [x0, y0] = pts[k - 1], cx = (x0 + px) / 2; return `C${cx},${y0} ${cx},${py} ${px},${py}`; }).join(" "); };
  const hover = (clientX: number) => {
    const r = box.current?.getBoundingClientRect(); if (!r || !N) return;
    const rel = clientX - r.left - P.l, i = barMode ? Math.floor(rel / slot) : Math.round((rel / pw) * (N - 1));
    setAt(Math.max(0, Math.min(N - 1, i)));
  };
  const total = (i: number) => bars.reduce((a, s) => a + (s.values[i] ?? 0), 0);
  const delta = (s: Series, i: number) => { const p = s.values[i - 1], c = s.values[i]; return i > 0 && p > 0 && c != null ? ((c - p) / p) * 100 : null; };

  if (!N || series.every((s) => s.values.every((v) => !v))) return <>{empty ?? <p className="rounded-xl bg-gray-50 px-3 py-8 text-center text-[12.5px] text-mute">No data in this period.</p>}</>;
  const ticks = (sc: { top: number; step: number }) => Array.from({ length: Math.round(sc.top / sc.step) + 1 }, (_, k) => k * sc.step);
  const avgLine = barMode && !stacked && bars.length === 1 && N > 2 ? agg({ ...bars[0], agg: "avg" }) : 0;
  const tipRight = at != null && x(at) > W * 0.55;

  return (
    <figure className="chart" style={{ minWidth: 0 }}>
      <div ref={box} className="relative select-none" tabIndex={0} style={{ touchAction: "pan-y" }} onPointerMove={(e) => hover(e.clientX)} onPointerDown={(e) => hover(e.clientX)} onPointerLeave={(e) => { if (e.pointerType !== "touch") setAt(null); }} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); setAt(Math.min(N - 1, (at ?? -1) + 1)); } else if (e.key === "ArrowLeft") { e.preventDefault(); setAt(Math.max(0, (at ?? N) - 1)); } else if (e.key === "Escape") setAt(null); }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={`${series.map((s) => s.name).join(", ")} over ${N} points`}>
          <defs>{series.map((s, k) => <linearGradient key={k} id={`${uid}g${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".28" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
          {L && ticks(L).map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={yL(t)} y2={yL(t)} stroke={t ? "var(--chart-grid)" : "var(--chart-axis)"} strokeDasharray={t ? "3 4" : undefined} /><text x={P.l - 6} y={yL(t) + 3.5} textAnchor="end" fontSize="10.5" className="fill-gray-500 tabular-nums">{short(t, money(left.length ? left : live))}{unitOf(left.length ? left : live)}</text></g>)}
          {independent && [0, 1, 2, 3, 4].map((t) => <line key={t} x1={P.l} x2={W - P.r} y1={P.t + ph - (t / 4) * ph} y2={P.t + ph - (t / 4) * ph} stroke={t ? "var(--chart-grid)" : "var(--chart-axis)"} strokeDasharray={t ? "3 4" : undefined} />)}
          {Rt && ticks(Rt).map((t) => <text key={t} x={W - P.r + 6} y={P.t + ph - (t / Rt.top) * ph + 3.5} fontSize="10.5" className="fill-gray-500 tabular-nums">{short(t, money(rightS))}{unitOf(rightS)}</text>)}
          {labels.map((l, k) => { const show = k === N - 1 || (k % step === 0 && N - 1 - k >= step); const tail = k === N - 1 && (!barMode || x(k) + l.length * 2.9 > W - 2); /* a long last label ends at the edge instead of being cut */ return show ? <text key={k} x={tail && barMode ? W - 2 : x(k)} y={H - 8} textAnchor={!barMode && k === 0 ? "start" : tail ? "end" : "middle"} fontSize="10.5" className="fill-gray-500">{l}</text> : null; })}
          {at != null && <rect x={barMode ? P.l + slot * at : x(at) - 0.5} y={P.t} width={barMode ? slot : 1} height={ph} fill={barMode ? "var(--chart-grid)" : "var(--chart-axis)"} />}
          {/* columns */}
          {bars.map((s, bi) => s.values.map((v, i) => {
            if (!v) return null;
            const base = stacked ? bars.slice(0, bi).reduce((a, q) => a + (q.values[i] ?? 0), 0) : 0, h = (v / own(s).top) * ph, bx = stacked ? x(i) - bw / 2 : x(i) - (bw * bars.length) / 2 + bw * bi;
            const yy = P.t + ph - ((base / own(s).top) * ph) - h;
            return <rect key={`${s.name}${i}`} x={bx + (stacked ? 0 : 1)} y={yy} width={Math.max(2, bw - (stacked ? 0 : 2))} height={Math.max(1, h)} rx={stacked && bi < bars.length - 1 ? 0 : 3} fill={s.color} opacity={at == null || at === i ? 1 : 0.55} className="chart-grow" style={{ animationDelay: `${Math.min(i, 30) * 18}ms`, transformBox: "fill-box", transformOrigin: "center bottom" }} />;
          }))}
          {/* lines and areas */}
          {live.filter((s) => typeOf(s) !== "bar").map((s) => {
            const d = lineD(s), idx = series.indexOf(s);
            return <g key={s.name}>{typeOf(s) === "area" && !s.dashed && N > 1 && <path d={`${d} L${x(N - 1)},${P.t + ph} L${x(0)},${P.t + ph} Z`} fill={`url(#${uid}g${idx})`} className="chart-fade" />}<path d={d} fill="none" stroke={s.color} strokeWidth={s.dashed ? 1.8 : 2.4} strokeDasharray={s.dashed ? "5 4" : undefined} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="chart-draw" /></g>;
          })}
          {target ? <g><line x1={P.l} x2={W - P.r} y1={yL(target)} y2={yL(target)} stroke="#d97706" strokeDasharray="5 4" /><text x={W - P.r - 2} y={yL(target) - 4} textAnchor="end" fontSize="10" fontWeight="600" className="fill-amber-700">{targetLabel} {short(target, money(left.length ? left : live))}</text></g> : null}
          {avgLine > 0 && <g><line x1={P.l} x2={W - P.r} y1={yL(avgLine)} y2={yL(avgLine)} stroke="#6b7280" strokeDasharray="2 3" /><text x={P.l + 3} y={yL(avgLine) - 4} fontSize="10" fontWeight="600" className="fill-gray-600">Average {short(avgLine, money(bars))}</text></g>}
          {at != null && live.filter((s) => typeOf(s) !== "bar").map((s) => <circle key={s.name} cx={x(at)} cy={y(s, s.values[at] ?? 0)} r="4.5" fill="var(--color-surface)" stroke={s.color} strokeWidth="2.4" />)}
          {at == null && live.filter((s) => typeOf(s) !== "bar" && !s.dashed && N > 1).map((s) => <circle key={s.name} cx={x(N - 1)} cy={y(s, s.values[N - 1] ?? 0)} r="3.5" fill="var(--color-surface)" stroke={s.color} strokeWidth="2" />)}
        </svg>
        {at != null && (
          <div className="pointer-events-none absolute z-20 min-w-[160px] max-w-[260px] rounded-xl border border-line bg-white/97 px-3 py-2 text-[12px] shadow-xl backdrop-blur" style={{ top: 6, ...(tipRight ? { right: W - x(at) + 12 } : { left: x(at) + 12 }) }} role="status">
            <div className="font-semibold text-ink">{labels[at]}</div>
            {hints?.[at] && <div className="mb-1 text-[11px] text-mute">{hints[at]}</div>}
            {live.map((s) => { const dl = delta(s, at); return (
              <div key={s.name} className="mt-0.5 flex items-center justify-between gap-3"><span className="inline-flex min-w-0 items-center gap-1.5 text-copy"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} /><span className="break-words">{s.name}</span></span>
                <span className="shrink-0 tabular-nums"><b className="text-ink">{full(s.values[at] ?? 0, s.money, s.agg === "avg" || s.unit ? 1 : 0, s.unit)}</b>{dl != null && !s.dashed && <span className={`ml-1.5 text-[10.5px] font-semibold ${dl >= 0 ? "text-emerald-700" : "text-red-700"}`}>{dl >= 0 ? "▲" : "▼"} {Math.abs(Math.round(dl))}%</span>}</span></div>
            ); })}
            {stacked && bars.length > 1 && <div className="mt-1 flex justify-between border-t border-line pt-1"><span className="text-mute">Total</span><b className="tabular-nums text-ink">{full(total(at), money(bars))}</b></div>}
          </div>
        )}
      </div>
      {independent && live.length > 1 && <p className="mt-1.5 text-[10.5px] text-mute">Each series is drawn on its own scale, so read the exact numbers in the cards below or by hovering.</p>}
      {/* Summary: one card per line. Press to hide or show it; the chart rescales. */}
      {summary && (
        <figcaption className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${series.length > 3 ? 130 : 150}px, 1fr))` }}>
          {series.map((s) => {
            const t = agg(s), peak = s.values.reduce((b, v, i) => (v > s.values[b] ? i : b), 0), avg = s.values.reduce((a, v) => a + v, 0) / (s.values.length || 1), hidden = off.has(s.name);
            return (
              <button key={s.name} type="button" aria-pressed={!hidden} onClick={() => setOff((o) => { const n = new Set(o); if (n.has(s.name)) n.delete(s.name); else if (n.size < series.length - 1) n.add(s.name); return n; })}
                className={`rounded-xl border bg-white px-2.5 py-1.5 text-left transition hover:border-gray-300 ${hidden ? "border-line opacity-45" : "border-line"}`}>
                <span className="flex items-center gap-1.5 text-[11.5px] text-copy"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.dashed ? "transparent" : s.color, border: s.dashed ? `2px dashed ${s.color}` : undefined }} /><span className="break-words">{s.name}</span></span>
                <span className="block text-[16px] font-bold leading-tight tabular-nums text-ink">{full(t, s.money, s.agg === "avg" || s.unit ? 1 : 0, s.unit)}</span>
                {s.values.length > 1 && <span className="block break-words text-[10.5px] text-mute">{per ? `${full(avg, s.money, avg < 10 ? 1 : 0)} per ${per}` : `Avg ${full(avg, s.money, avg < 10 ? 1 : 0)}`} · Peak {full(s.values[peak] ?? 0, s.money)} ({labels[peak]})</span>}
              </button>
            );
          })}
        </figcaption>
      )}
      <table className="sr-only"><caption>Chart data</caption><thead><tr><th>Point</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{labels.map((l, i) => <tr key={i}><th>{l}</th>{series.map((s) => <td key={s.name}>{full(s.values[i] ?? 0, s.money)}</td>)}</tr>)}</tbody></table>
    </figure>
  );
}
