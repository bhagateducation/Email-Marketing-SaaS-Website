// Server-rendered SVG charts. No chart library: they ship zero JS and animate with CSS (see .chart-* in globals.css).
import type { ReactNode } from "react";

export const PALETTE = ["#4f46e5", "#10b981", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6", "#ef4444", "#84cc16", "#f97316", "#64748b"];
const fmt = (v: number) => (Math.abs(v) >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));

type Series = { name: string; color: string; values: number[]; money?: boolean };

/** Smooth area/line chart. Each series is scaled on its own when `independent`, so revenue and counts can share one chart. */
export function AreaChart({ labels, series, height = 190, independent }: { labels: string[]; series: Series[]; height?: number; independent?: boolean }) {
  const W = 640, H = height, P = { l: 34, r: 8, t: 10, b: 22 };
  const n = Math.max(1, labels.length - 1);
  const globalMax = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i: number) => P.l + (i / n) * (W - P.l - P.r);
  const path = (s: Series) => {
    const max = independent ? Math.max(1, ...s.values) : globalMax;
    const pts = s.values.map((v, i) => [x(i), H - P.b - (v / max) * (H - P.t - P.b)] as const);
    if (pts.length === 1) return { line: `M${P.l},${pts[0][1]} L${W - P.r},${pts[0][1]}`, area: "" };
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; }
    return { line: d, area: `${d} L${pts[pts.length - 1][0]},${H - P.b} L${pts[0][0]},${H - P.b} Z` };
  };
  const ticks = [0, 0.5, 1];
  const step = Math.max(1, Math.ceil(labels.length / 7));
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.name).join(", ")}>
        <defs>{series.map((s, i) => <linearGradient key={i} id={`g${i}${s.color.slice(1)}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".28" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
        {ticks.map((t) => { const y = H - P.b - t * (H - P.t - P.b); return <g key={t}><line x1={P.l} x2={W - P.r} y1={y} y2={y} stroke="#eef0f6" />{!independent && <text x={P.l - 5} y={y + 3} textAnchor="end" className="fill-gray-400 text-[9px]">{fmt(globalMax * t)}</text>}</g>; })}
        {labels.map((l, i) => { const last = labels.length - 1; if (!(i === last || (i % step === 0 && last - i >= step / 2 + 0.5))) return null; return <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"} className="fill-gray-400 text-[9px]">{l}</text>; })}
        {series.map((s, i) => { const p = path(s); return <g key={s.name}>{p.area && <path d={p.area} fill={`url(#g${i}${s.color.slice(1)})`} className="chart-fade" />}<path d={p.line} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinecap="round" pathLength={1} className="chart-draw" /></g>; })}
        {labels.map((l, i) => <rect key={i} x={x(i) - (W - P.l - P.r) / n / 2} y={P.t} width={(W - P.l - P.r) / n} height={H - P.t - P.b} fill="transparent"><title>{`${l}\n${series.map((s) => `${s.name}: ${s.money ? "₹" : ""}${(s.values[i] ?? 0).toLocaleString("en-IN")}`).join("\n")}`}</title></rect>)}
      </svg>
      <Legend items={series.map((s) => [s.name, s.color])} />
    </figure>
  );
}

export function Legend({ items }: { items: [ReactNode, string][] }) {
  return <figcaption className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-mute">{items.map(([l, c], i) => <span key={i} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</figcaption>;
}

/** Donut with a centre total and a legend that shows each slice's share. */
export function Donut({ data, center, sub, money }: { data: { label: string; value: number }[]; center?: ReactNode; sub?: string; money?: boolean }) {
  const total = data.reduce((a, d) => a + Math.max(0, d.value), 0);
  const R = 42, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-[132px] w-[132px] shrink-0" role="img" aria-label="Share chart">
        <g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r={R} fill="none" stroke="#f1f3f9" strokeWidth="12" />
        {total > 0 && data.map((d, i) => {
          const len = (Math.max(0, d.value) / total) * C, el = <circle key={d.label} cx="50" cy="50" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="12" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} className="chart-fade" style={{ animationDelay: `${i * 60}ms` }}><title>{`${d.label}: ${money ? "₹" : ""}${d.value.toLocaleString("en-IN")} (${Math.round((d.value / total) * 100)}%)`}</title></circle>;
          off += len; return el;
        })}</g>
        <g><text x="50" y="49" textAnchor="middle" className="fill-gray-900 text-[13px] font-bold">{center ?? (money ? `₹${fmt(total)}` : fmt(total))}</text>{sub && <text x="50" y="61" textAnchor="middle" className="fill-gray-400 text-[7px]">{sub}</text>}</g>
      </svg>
      <ul className="min-w-[150px] flex-1 space-y-1 text-[12px]">
        {data.slice(0, 8).map((d, i) => (
          <li key={d.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="min-w-0 flex-1 truncate text-ink" title={d.label}>{d.label}</span><span className="tabular-nums text-mute">{total ? Math.round((d.value / total) * 100) : 0}%</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Vertical columns, e.g. revenue per month, with an optional target line. */
export function Columns({ data, money, target, color = "#4f46e5", height = 170 }: { data: { label: string; value: number; hint?: string }[]; money?: boolean; target?: number; color?: string; height?: number }) {
  const max = Math.max(1, target ?? 0, ...data.map((d) => d.value));
  return (
    <div className="relative flex items-end gap-1.5 pt-4" style={{ height }} role="img" aria-label="Column chart">
      {target ? <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-500" style={{ bottom: `calc(${(target / max) * 100}% * ${(height - 34) / height} + 18px)` }}><span className="absolute -top-4 right-0 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-700">Target {money ? "₹" : ""}{fmt(target)}</span></div> : null}
      {data.map((d, i) => (
        <div key={d.label} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${money ? "₹" : ""}${d.value.toLocaleString("en-IN")}${d.hint ? ` · ${d.hint}` : ""}`}>
          <span className="text-[9.5px] font-semibold tabular-nums text-mute opacity-0 transition group-hover:opacity-100">{fmt(d.value)}</span>
          <span className="chart-grow w-full max-w-[38px] rounded-t-md transition group-hover:brightness-110" style={{ height: `${(d.value / max) * (height - 34)}px`, background: `linear-gradient(180deg, ${color}, ${color}b3)`, animationDelay: `${i * 35}ms` }} />
          <span className="w-full truncate text-center text-[9.5px] text-mute">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Horizontal ranked bars with a value column. */
export function RankBars({ data, money, color = "#10b981" }: { data: { label: ReactNode; value: number; sub?: ReactNode; key?: string }[]; money?: boolean; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2">
      {data.map((d, i) => (
        <li key={d.key ?? String(i)} className="text-[12px]">
          <div className="mb-0.5 flex items-baseline justify-between gap-2"><span className="min-w-0 truncate text-ink">{d.label}</span><span className="shrink-0 tabular-nums font-semibold text-ink">{money ? "₹" : ""}{d.value.toLocaleString("en-IN")}{d.sub && <span className="ml-1 font-normal text-mute">{d.sub}</span>}</span></div>
          <span className="block h-2 overflow-hidden rounded-full bg-gray-100"><span className="chart-bar block h-full rounded-full" style={{ width: `${d.value ? Math.max(2, (d.value / max) * 100) : 0}%`, background: color, animationDelay: `${i * 40}ms` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Tiny trend line for stat tiles. */
export function Spark({ values, color = "#4f46e5" }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values), W = 80, H = 24;
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i / (values.length - 1)) * W},${H - 2 - (v / max) * (H - 4)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} className="h-6 w-20" aria-hidden><path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" pathLength={1} className="chart-draw" /></svg>;
}

/** Progress ring for goals. */
export function Ring({ pct, color = "#10b981", label }: { pct: number; color?: string; label?: ReactNode }) {
  const R = 40, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 100 100" className="h-[112px] w-[112px]" role="img" aria-label={`${Math.round(pct)}%`}>
      <g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r={R} fill="none" stroke="#f1f3f9" strokeWidth="10" />
      <circle cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} className="chart-fade" /></g>
      <g><text x="50" y="54" textAnchor="middle" className="fill-gray-900 text-[17px] font-bold">{label ?? `${Math.round(pct)}%`}</text></g>
    </svg>
  );
}
