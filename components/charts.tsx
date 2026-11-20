// Server-rendered SVG charts. No chart library: they ship zero JS and animate with CSS (see .chart-* in globals.css).
import type { ReactNode } from "react";

export const PALETTE = ["#4f46e5", "#10b981", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6", "#ef4444", "#84cc16", "#f97316", "#64748b"];
const fmt = (v: number) => (Math.abs(v) >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));

type Series = { name: string; color: string; values: number[]; money?: boolean };

/** Smooth area/line chart with a hover crosshair: hovering a day shows every series' value in a card and dots on each line.
 *  Each series is scaled on its own when `independent`, so revenue and counts can share one chart. CSS-only, no client JS. */
export function AreaChart({ labels, series, height = 210, independent }: { labels: string[]; series: Series[]; height?: number; independent?: boolean }) {
  const W = 640, H = height, P = { l: independent ? 8 : 38, r: 10, t: 12, b: 22 };
  const n = Math.max(1, labels.length - 1);
  const globalMax = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i: number) => P.l + (labels.length === 1 ? 0.5 : i / n) * (W - P.l - P.r);
  const maxOf = (s: Series) => (independent ? Math.max(1, ...s.values) : globalMax);
  const y = (s: Series, v: number) => H - P.b - (v / maxOf(s)) * (H - P.t - P.b);
  const path = (s: Series) => {
    const pts = s.values.map((v, i) => [x(i), y(s, v)] as const);
    if (pts.length === 1) return { line: `M${P.l},${pts[0][1]} L${W - P.r},${pts[0][1]}`, area: "" };
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let k = 1; k < pts.length; k++) { const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; }
    return { line: d, area: `${d} L${pts[pts.length - 1][0]},${H - P.b} L${pts[0][0]},${H - P.b} Z` };
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const step = Math.max(1, Math.ceil(labels.length / 7));
  const val = (s: Series, v: number) => `${s.money ? "₹" : ""}${Math.round(v).toLocaleString("en-IN")}`;
  return (
    <figure className="chart">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.name).join(", ")}>
          <defs>{series.map((s, k) => <linearGradient key={k} id={`g${k}${s.color.slice(1)}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".3" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
          {ticks.map((t) => { const yy = H - P.b - t * (H - P.t - P.b); return <g key={t}><line x1={P.l} x2={W - P.r} y1={yy} y2={yy} stroke="#eef0f6" strokeDasharray={t ? "3 4" : undefined} />{!independent && <text x={P.l - 6} y={yy + 3} textAnchor="end" className="fill-gray-400 text-[9px]">{fmt(globalMax * t)}</text>}</g>; })}
          {labels.map((l, k) => { const last = labels.length - 1; if (!(k === last || (k % step === 0 && last - k >= step / 2 + 0.5))) return null; return <text key={k} x={x(k)} y={H - 6} textAnchor={k === 0 ? "start" : k === last ? "end" : "middle"} className="fill-gray-400 text-[9px]">{l}</text>; })}
          {series.map((s, k) => { const p = path(s); return <g key={s.name}>{p.area && <path d={p.area} fill={`url(#g${k}${s.color.slice(1)})`} className="chart-fade" />}<path d={p.line} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinecap="round" pathLength={1} className="chart-draw" /></g>; })}
          {/* latest value marker on each line */}
          {series.map((s) => s.values.length > 0 && <g key={s.name} className="chart-fade"><circle cx={x(s.values.length - 1)} cy={y(s, s.values[s.values.length - 1])} r="7" fill={s.color} opacity=".18" /><circle cx={x(s.values.length - 1)} cy={y(s, s.values[s.values.length - 1])} r="3.5" fill="#fff" stroke={s.color} strokeWidth="2" /></g>)}
        </svg>
        {/* hover columns: crosshair, dots and a value card */}
        <div className="absolute" style={{ left: `${(P.l / W) * 100}%`, right: `${(P.r / W) * 100}%`, top: `${(P.t / H) * 100}%`, bottom: `${(P.b / H) * 100}%` }}>
          {labels.map((l, k) => (
            <div key={k} className="group/col absolute inset-y-0" style={labels.length === 1 ? { left: 0, right: 0 } : { left: `${Math.max(0, (k / n) * 100 - 50 / n)}%`, width: `${(k === 0 || k === n ? 50 : 100) / n}%` }}>
              <span className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-gray-300 opacity-0 transition group-hover/col:opacity-100" style={{ left: labels.length === 1 ? "50%" : k === 0 ? "0%" : k === n ? "100%" : "50%" }} />
              {series.map((s) => <span key={s.name} className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white opacity-0 shadow transition group-hover/col:opacity-100" style={{ left: labels.length === 1 ? "50%" : k === 0 ? "0%" : k === n ? "100%" : "50%", background: s.color, top: `${(1 - (s.values[k] ?? 0) / maxOf(s)) * 100}%` }} />)}
              <div className={`pointer-events-none absolute top-0 z-20 hidden min-w-[150px] rounded-xl border border-line bg-white/95 px-2.5 py-2 text-[11.5px] shadow-xl backdrop-blur group-hover/col:block ${k > labels.length / 2 ? "right-1/2 mr-2" : "left-1/2 ml-2"}`}>
                <div className="mb-1 font-semibold text-ink">{l}</div>
                {series.map((s) => <div key={s.name} className="flex items-center justify-between gap-3"><span className="inline-flex items-center gap-1.5 text-mute"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}</span><b className="tabular-nums text-ink">{val(s, s.values[k] ?? 0)}</b></div>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-1.5 flex flex-wrap gap-1.5 text-[11.5px]">
        {series.map((s) => <span key={s.name} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2 py-0.5"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} /><span className="text-mute">{s.name}</span><b className="tabular-nums text-ink">{val(s, s.values.reduce((a, v) => a + v, 0))}</b></span>)}
      </figcaption>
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
  const avg = data.length ? data.reduce((a, d) => a + d.value, 0) / data.length : 0, top = Math.max(...data.map((d) => d.value));
  const at = (v: number) => `calc(${(v / max) * 100}% * ${(height - 34) / height} + 18px)`;
  return (
    <div className="relative flex items-end gap-1.5 pt-4" style={{ height }} role="img" aria-label="Column chart">
      {[0.25, 0.5, 0.75, 1].map((t) => <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-100" style={{ bottom: at(max * t) }} />)}
      {avg > 0 && data.length > 2 && <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-indigo-300" style={{ bottom: at(avg) }}><span className="absolute -top-4 left-0 rounded bg-indigo-50 px-1 text-[10px] font-semibold text-indigo-700">Avg {money ? "₹" : ""}{fmt(avg)}</span></div>}
      {target ? <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-500" style={{ bottom: `calc(${(target / max) * 100}% * ${(height - 34) / height} + 18px)` }}><span className="absolute -top-4 right-0 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-700">Target {money ? "₹" : ""}{fmt(target)}</span></div> : null}
      {data.map((d, i) => (
        <div key={d.label} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${money ? "₹" : ""}${d.value.toLocaleString("en-IN")}${d.hint ? ` · ${d.hint}` : ""}`}>
          <span className={`text-[9.5px] font-semibold tabular-nums transition group-hover:opacity-100 ${d.value === top && top > 0 ? "text-ink opacity-100" : "text-mute opacity-0"}`}>{fmt(d.value)}</span>
          <span className="chart-grow w-full max-w-[38px] rounded-t-md transition group-hover:brightness-110" style={{ height: `${(d.value / max) * (height - 34)}px`, background: `linear-gradient(180deg, ${color}, ${color}b3)`, animationDelay: `${i * 35}ms`, boxShadow: d.value === top && top > 0 ? `0 6px 16px -6px ${color}` : undefined }} />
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

// ---------------------------------------------------------------- India tile map
// Each state or UT is one tile, placed roughly where it sits on the map (col, row). A tile map needs no boundary data
// and gives every state the same room, so small states with many buyers stay readable.
const STATES: [string, string, number, number, string[]][] = [
  ["JK", "Jammu and Kashmir", 2, 0, ["jammukashmir", "jk"]], ["LA", "Ladakh", 3, 0, []],
  ["PB", "Punjab", 1, 1, []], ["HP", "Himachal Pradesh", 2, 1, []], ["UK", "Uttarakhand", 3, 1, ["uttaranchal"]],
  ["CH", "Chandigarh", 1, 2, []], ["HR", "Haryana", 2, 2, []], ["DL", "Delhi", 3, 2, ["newdelhi", "nctofdelhi", "nct"]], ["UP", "Uttar Pradesh", 4, 2, ["up"]], ["BR", "Bihar", 5, 2, []], ["SK", "Sikkim", 6, 2, []], ["AR", "Arunachal Pradesh", 8, 2, []],
  ["RJ", "Rajasthan", 1, 3, []], ["MP", "Madhya Pradesh", 2, 3, ["mp"]], ["CG", "Chhattisgarh", 3, 3, ["chattisgarh", "chhatisgarh"]], ["JH", "Jharkhand", 4, 3, []], ["WB", "West Bengal", 5, 3, ["bengal"]], ["ML", "Meghalaya", 6, 3, []], ["AS", "Assam", 7, 3, []], ["NL", "Nagaland", 8, 3, []],
  ["GJ", "Gujarat", 0, 4, []], ["DD", "Dadra & Nagar Haveli and Daman & Diu", 1, 4, ["dadranagarhaveli", "damandiu", "dadranagarhavelianddamananddiu"]], ["MH", "Maharashtra", 2, 4, []], ["OD", "Odisha", 4, 4, ["orissa"]], ["TR", "Tripura", 6, 4, []], ["MZ", "Mizoram", 7, 4, []], ["MN", "Manipur", 8, 4, []],
  ["GA", "Goa", 1, 5, []], ["KA", "Karnataka", 2, 5, []], ["TS", "Telangana", 3, 5, ["telengana"]], ["AP", "Andhra Pradesh", 4, 5, []],
  ["LD", "Lakshadweep", 0, 6, []], ["KL", "Kerala", 2, 6, []], ["TN", "Tamil Nadu", 3, 6, ["tamilnadu", "tamilnad"]], ["PY", "Puducherry", 4, 6, ["pondicherry"]], ["AN", "Andaman & Nicobar", 7, 6, ["andamannicobarislands", "andamannicobar"]],
];
const squashName = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const LOOKUP = new Map<string, string>();
for (const [id, name, , , alias] of STATES) for (const k of [name, id, ...alias]) LOOKUP.set(squashName(k).replace(/and/g, ""), id);
/** "Uttar pradesh", "UTTAR PRADESH", "UP", "Orissa" -> state code, or "" when unknown. */
export const stateCode = (s: string) => LOOKUP.get(squashName(s).replace(/and/g, "")) ?? "";

/** Buyers by state on a tile map of India, darkest where most students bought, with the ranking beside it. */
export function IndiaMap({ data, money: fmtMoney }: { data: { label: string; purchases: number; revenue: number; signups: number }[]; money: (v: number) => string }) {
  const by = new Map<string, { purchases: number; revenue: number; signups: number }>();
  let other = 0;
  for (const r of data) {
    const id = stateCode(r.label);
    if (!id) { other += r.purchases; continue; }
    const o = by.get(id) ?? { purchases: 0, revenue: 0, signups: 0 };
    by.set(id, { purchases: o.purchases + r.purchases, revenue: o.revenue + r.revenue, signups: o.signups + r.signups });
  }
  const max = Math.max(1, ...[...by.values()].map((v) => v.purchases));
  const total = [...by.values()].reduce((a, v) => a + v.purchases, 0) + other;
  const ranked = STATES.map(([id, name]) => ({ id, name, ...(by.get(id) ?? { purchases: 0, revenue: 0, signups: 0 }) })).filter((r) => r.purchases || r.signups).sort((a, b) => b.purchases - a.purchases || b.signups - a.signups);
  // Sequential scale, light to deep indigo; states with no buyers stay neutral grey.
  const shade = (v: number) => (v ? `rgba(79,70,229,${(0.16 + 0.84 * Math.sqrt(v / max)).toFixed(2)})` : "#eef0f6");
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div>
        <div className="grid grid-cols-9 gap-[3px]" role="img" aria-label="Purchases by state on a map of India">
          {Array.from({ length: 7 * 9 }, (_, i) => {
            const st = STATES.find(([, , c, r]) => r * 9 + c === i);
            if (!st) return <span key={i} />;
            const v = by.get(st[0]), p = v?.purchases ?? 0;
            return (
              <span key={i} title={`${st[1]}: ${p} purchases${v ? ` · ${fmtMoney(v.revenue)} · ${v.signups} signups` : ""}`}
                className="chart-fade flex aspect-square flex-col items-center justify-center rounded-[7px] text-[9.5px] font-bold leading-none transition hover:z-10 hover:scale-110 hover:shadow-lg"
                style={{ background: shade(p), color: p / max > 0.35 ? "#fff" : "#475569" }}>
                {st[0]}{p > 0 && <span className="mt-0.5 text-[8.5px] font-semibold opacity-90">{p >= 1000 ? `${(p / 1000).toFixed(1)}k` : p}</span>}
              </span>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-2 text-[10.5px] text-mute">
          <span>Fewer</span><span className="h-2 flex-1 rounded-full" style={{ background: "linear-gradient(90deg, rgba(79,70,229,.16), rgba(79,70,229,1))" }} /><span>More purchases</span>
        </div>
      </div>
      <div className="min-w-0">
        {ranked.length === 0 ? <p className="text-[12.5px] text-mute">No state in purchases yet. Appx sends the student&apos;s state with each purchase when it is filled in the app.</p> : (
          <ol className="space-y-1.5">
            {ranked.slice(0, 10).map((r, i) => (
              <li key={r.id} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px]">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold ${i < 3 ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white" : "bg-gray-100 text-mute"}`}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="flex items-baseline justify-between gap-2"><span className="truncate font-semibold text-ink">{r.name}</span><span className="shrink-0 tabular-nums text-mute">{fmtMoney(r.revenue)}</span></span>
                  <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-gray-100"><span className="chart-bar block h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${Math.max(2, (r.purchases / max) * 100)}%` }} /></span>
                </span>
                <span className="w-14 text-right tabular-nums font-semibold text-ink">{r.purchases}<span className="ml-0.5 text-[10.5px] font-normal text-mute">{total ? ` · ${Math.round((r.purchases / total) * 100)}%` : ""}</span></span>
              </li>
            ))}
          </ol>
        )}
        {other > 0 && <p className="mt-2 text-[11.5px] text-mute">{other} purchases had a place we could not match to a state.</p>}
      </div>
    </div>
  );
}
