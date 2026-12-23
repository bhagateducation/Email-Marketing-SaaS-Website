// Server-rendered SVG charts. No chart library: they ship zero JS and animate with CSS (see .chart-* in globals.css).
import type { ReactNode } from "react";

export const PALETTE = ["#0d5bf0", "#0f8a4b", "#db6c05", "#17746e", "#a32a2a", "#4f80b5", "#7a6a2f", "#3f4b5c", "#2f7ca8", "#8a96a8"];
const fmt = (v: number) => (Math.abs(v) >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));

export { Chart, Chart as AreaChart, type Series } from "./chart";
import { Chart } from "./chart";

export function Legend({ items }: { items: [ReactNode, string][] }) {
  return <figcaption className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-mute">{items.map(([l, c], i) => <span key={i} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</figcaption>;
}

/** Donut with a centre total and a legend that shows every slice's value and share. Beyond 8 slices the smallest are grouped as "Others". */
export function Donut({ data, center, sub, money }: { data: { label: string; value: number }[]; center?: ReactNode; sub?: string; money?: boolean }) {
  const sorted = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const rows = sorted.length > 8 ? [...sorted.slice(0, 7), { label: "Others", value: sorted.slice(7).reduce((a, d) => a + d.value, 0) }] : sorted;
  const total = rows.reduce((a, d) => a + d.value, 0), R = 42, C = 2 * Math.PI * R, v = (n: number) => `${money ? "₹" : ""}${n.toLocaleString("en-IN")}`;
  const share = (n: number) => { const x = total ? (n / total) * 100 : 0; return x < 10 ? x.toFixed(1) : String(Math.round(x)); };
  let off = 0;
  return (
    <div className="share-chart flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-[140px] w-[140px] shrink-0" role="img" aria-label={`Share chart: ${rows.map((d) => `${d.label} ${share(d.value)}%`).join(", ")}`}>
        <g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r={R} fill="none" stroke="var(--chart-grid)" strokeWidth="13" />
        {total > 0 && rows.map((d, i) => {
          const len = (d.value / total) * C, gap = rows.length > 1 ? Math.min(1.2, len) : 0;
          const el = <circle key={d.label} cx="50" cy="50" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="13" strokeDasharray={`${Math.max(0, len - gap)} ${C - len + gap}`} strokeDashoffset={-off} className="chart-fade transition hover:opacity-80" style={{ animationDelay: `${i * 60}ms` }}><title>{`${d.label}: ${v(d.value)} (${share(d.value)}%)`}</title></circle>;
          off += len; return el;
        })}</g>
        <g><text x="50" y="49" textAnchor="middle" className="fill-gray-900 text-[13px] font-bold">{center ?? (money ? `₹${fmt(total)}` : fmt(total))}</text>{sub && <text x="50" y="61" textAnchor="middle" className="fill-gray-500 text-[7px]">{sub}</text>}</g>
      </svg>
      <ul className="min-w-[170px] flex-1 space-y-1.5 text-[12px]">
        {rows.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="min-w-0 flex-1 break-words text-ink" title={d.label}>{d.label}</span><span className="tabular-nums text-mute">{v(d.value)}</span><b className="w-11 text-right tabular-nums text-ink">{share(d.value)}%</b></li>
        ))}
      </ul>
    </div>
  );
}

/** Vertical columns, e.g. revenue per month, with round axis, an average line and an optional target line. */
export function Columns({ data, money, target, color = "#0d5bf0", height = 190, name = "Total", unit }: { data: { label: string; value: number; hint?: string }[]; money?: boolean; target?: number; color?: string; height?: number; name?: string; unit?: string }) {
  return <Chart labels={data.map((d) => d.label)} series={[{ name, color, values: data.map((d) => d.value), money, unit }]} kind="bars" height={height} target={target} hints={data.map((d) => d.hint ?? "")} summary={false} />;
}

/** Steps of a journey (emailed, opened, clicked, bought): each bar is sized by people, with the share of the first step and of the step before. */
export function Funnel({ steps, money }: { steps: { label: ReactNode; value: number; color?: string; note?: ReactNode }[]; money?: boolean }) {
  const first = steps[0]?.value ?? 0, max = Math.max(1, ...steps.map((s) => s.value));
  const pc = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].value : 0, ofPrev = i && prev ? (s.value / prev) * 100 : null, ofFirst = first ? (s.value / first) * 100 : 0, lost = i && prev > s.value ? prev - s.value : 0;
        return (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]"><span className="min-w-0 break-words font-semibold text-ink">{s.label}</span><span className="shrink-0 tabular-nums text-copy"><b className="text-ink">{money ? "₹" : ""}{s.value.toLocaleString("en-IN")}</b>{i > 0 && <span className="ml-1.5 text-mute">{pc(ofFirst)}% of start</span>}</span></div>
            <span className="mt-1 block h-3 overflow-hidden rounded-full bg-gray-100"><span className="chart-bar block h-full rounded-full" style={{ width: `${s.value ? Math.max(1.5, (s.value / max) * 100) : 0}%`, background: s.color ?? PALETTE[i % PALETTE.length], animationDelay: `${i * 70}ms` }} /></span>
            {(i > 0 || s.note) && <div className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-[11px] text-mute">{i > 0 ? <span>{ofPrev != null ? `${pc(ofPrev)}% of the step before` : ""}{lost ? ` · ${lost.toLocaleString("en-IN")} dropped off` : ""}</span> : <span />}{s.note && <span>{s.note}</span>}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** Weekday × hour grid. Darker = higher. Use it to see when something happens (opens, enquiries, sales). Day 0 = Monday. */
export function Heatmap({ cells, fmt = (v: number) => String(v), unit = "", min = 0 }: { cells: { day: number; hour: number; value: number; hint?: string }[]; fmt?: (v: number) => string; unit?: string; min?: number }) {
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], get = new Map(cells.map((c) => [c.day * 24 + c.hour, c])), max = Math.max(0, ...cells.map((c) => c.value)), best = [...cells].filter((c) => c.value > min).sort((a, b) => b.value - a.value)[0];
  const hr = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`, grid = { gridTemplateColumns: "repeat(24, minmax(0, 1fr))" };
  return (
    <div>
      <div className="overflow-x-auto"><div className="min-w-[480px]">
        <div className="ml-9 grid text-[9.5px] text-mute" style={grid}>{Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center">{h % 3 === 0 ? hr(h) : ""}</span>)}</div>
        {DAYS.map((d, di) => (
          <div key={d} className="mt-[3px] flex items-center gap-1.5"><span className="w-7 text-[10.5px] text-mute">{d}</span>
            <div className="grid flex-1 gap-[3px]" style={grid}>{Array.from({ length: 24 }, (_, h) => { const c = get.get(di * 24 + h), v = c?.value ?? 0, t = max ? v / max : 0; return <span key={h} className="h-5 rounded-[4px]" style={{ background: v > min ? `rgba(13,91,240,${0.12 + t * 0.88})` : "var(--chart-grid)" }} title={`${d} ${hr(h)}: ${fmt(v)}${unit}${c?.hint ? ` · ${c.hint}` : ""}`} />; })}</div>
          </div>
        ))}
      </div></div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-mute"><span>{best ? <>Highest: <b className="text-ink">{DAYS[best.day]} {hr(best.hour)}</b> ({fmt(best.value)}{unit})</> : "Not enough data yet"}</span><span className="inline-flex items-center gap-1">Less<span className="h-2.5 w-16 rounded-full" style={{ background: "linear-gradient(90deg, rgba(13,91,240,.12), rgba(13,91,240,1))" }} />More</span></div>
    </div>
  );
}

/** Horizontal ranked bars with a value column. */
export function RankBars({ data, money, color = "#0f8a4b", share, unit = "" }: { data: { label: ReactNode; value: number; sub?: ReactNode; key?: string }[]; money?: boolean; color?: string; share?: boolean; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value)), sum = data.reduce((a, d) => a + d.value, 0);
  return (
    <ul className="space-y-2">
      {data.map((d, i) => (
        <li key={d.key ?? String(i)} className="text-[12px]">
          <div className="mb-0.5 flex items-baseline justify-between gap-2"><span className="min-w-0 break-words text-ink">{d.label}</span><span className="shrink-0 tabular-nums font-semibold text-ink">{money ? "₹" : ""}{d.value.toLocaleString("en-IN")}{unit}{share && sum > 0 && <span className="ml-1 font-normal text-mute">{((d.value / sum) * 100).toFixed(d.value / sum < 0.1 ? 1 : 0)}%</span>}{d.sub && <span className="ml-1 font-normal text-mute">{d.sub}</span>}</span></div>
          <span className="block h-2 overflow-hidden rounded-full bg-gray-100"><span className="chart-bar block h-full rounded-full" style={{ width: `${d.value ? Math.max(2, (d.value / max) * 100) : 0}%`, background: color, animationDelay: `${i * 40}ms` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Tiny trend line for stat tiles. */
export function Spark({ values, color = "#0d5bf0" }: { values: number[]; color?: string }) {
  // Fewer than 3 points, or a line that never moves, says nothing: leave the tile clean instead.
  if (values.length < 3 || values.every((v) => v === values[0])) return null;
  const max = Math.max(1, ...values), W = 160, H = 28;
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i / (values.length - 1)) * W},${H - 2 - (v / max) * (H - 4)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-7 w-full" aria-hidden>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill={color} opacity=".1" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Progress ring for goals. */
export function Ring({ pct, color = "#0f8a4b", label, size = 112 }: { pct: number; color?: string; label?: ReactNode; size?: number }) {
  const R = 40, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="shrink-0" role="img" aria-label={`${Math.round(pct)}%`}>
      <g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r={R} fill="none" stroke="var(--chart-grid)" strokeWidth="10" />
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
  // Coloured by purchases; when no state has a purchase yet, by signups, so a new app still shows where interest comes from.
  const metric: "purchases" | "signups" = [...by.values()].some((v) => v.purchases) ? "purchases" : "signups";
  const val = (v?: { purchases: number; signups: number }) => (v ? v[metric] : 0);
  const max = Math.max(1, ...[...by.values()].map((v) => val(v)));
  const total = [...by.values()].reduce((a, v) => a + val(v), 0) + (metric === "purchases" ? other : 0);
  const ranked = STATES.map(([id, name]) => ({ id, name, ...(by.get(id) ?? { purchases: 0, revenue: 0, signups: 0 }) })).filter((r) => r.purchases || r.signups).sort((a, b) => b.purchases - a.purchases || b.signups - a.signups);
  // Sequential scale, light to deep indigo; states with no buyers stay neutral grey.
  if (!by.size) return (
    // No state at all: a short note instead of an empty grey map.
    <p className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2.5 text-[12.5px] text-copy">No state in this period yet. Appx sends the student&apos;s state with signups and purchases when it is filled in the app; the map fills in by itself.</p>
  );
  const shade = (v: number) => (v ? `rgba(13,91,240,${(0.16 + 0.84 * Math.sqrt(v / max)).toFixed(2)})` : "var(--chart-grid)");
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div>
        <div className="grid grid-cols-9 gap-[3px]" role="img" aria-label="Purchases by state on a map of India">
          {Array.from({ length: 7 * 9 }, (_, i) => {
            const st = STATES.find(([, , c, r]) => r * 9 + c === i);
            if (!st) return <span key={i} />;
            const v = by.get(st[0]), p = val(v);
            return (
              <span key={i} title={`${st[1]}: ${v?.purchases ?? 0} purchases${v ? ` · ${fmtMoney(v.revenue)} · ${v.signups} signups` : ""}`}
                className="chart-fade flex aspect-square flex-col items-center justify-center rounded-[7px] text-[9.5px] font-bold leading-none transition hover:z-10 hover:scale-110 hover:shadow-lg"
                style={{ background: shade(p), color: !p ? "var(--color-copy)" : p / max >= 0.6 ? "#fff" : "var(--color-ink)" }}>
                {st[0]}{p > 0 && <span className="mt-0.5 text-[8.5px] font-semibold opacity-90">{p >= 1000 ? `${(p / 1000).toFixed(1)}k` : p}</span>}
              </span>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-2 text-[10.5px] text-mute">
          <span>Fewer</span><span className="h-2 flex-1 rounded-full" style={{ background: "linear-gradient(90deg, rgba(13,91,240,.16), rgba(13,91,240,1))" }} /><span>More {metric}</span>
        </div>
      </div>
      <div className="min-w-0">
        {ranked.length === 0 ? <p className="text-[12.5px] text-mute">No state in purchases yet. Appx sends the student&apos;s state with each purchase when it is filled in the app.</p> : (
          <ol className="space-y-1.5">
            {ranked.slice(0, 10).map((r, i) => (
              <li key={r.id} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px]">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold ${i < 3 ? "ico ico-peri text-white" : "bg-gray-100 text-mute"}`}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="flex items-baseline justify-between gap-2"><span className="break-words font-semibold text-ink">{r.name}</span><span className="shrink-0 tabular-nums text-mute">{metric === "purchases" ? fmtMoney(r.revenue) : `${r.signups} signup${r.signups === 1 ? "" : "s"}`}</span></span>
                  <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-gray-100"><span className="chart-bar block h-full rounded-full bg-brand" style={{ width: `${val(r) ? Math.max(2, (val(r) / max) * 100) : 0}%` }} /></span>
                </span>
                <span className="w-16 text-right tabular-nums font-semibold text-ink">{val(r)}<span className="ml-0.5 text-[10.5px] font-normal text-mute">{total ? ` · ${Math.round((val(r) / total) * 100)}%` : ""}</span></span>
              </li>
            ))}
          </ol>
        )}
        {other > 0 && <p className="mt-2 text-[11.5px] text-mute">{other} purchases had a place we could not match to a state.</p>}
      </div>
    </div>
  );
}
