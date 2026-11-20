// Pieces shared by the Meta Ads and Google Ads pages: section tabs, period tabs, status filter, comparison table.
import Link from "next/link";
import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { AD_PERIODS, type AdPeriod } from "@/lib/pure";
import { Badge, Card } from "@/components/ui";
import { LinkSpinner } from "@/components/client";

/** Builds a link that keeps the current query and changes some keys ("" removes one). */
export const qsFor = (base: string, sp: Record<string, string | undefined>) => (ch: Record<string, string>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...ch })) if (v && k !== "fresh") p.set(k, v);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
};

export function Tabs({ tabs, tab, qs, label }: { tabs: readonly (readonly [string, string, React.ComponentType])[]; tab: string; qs: (c: Record<string, string>) => string; label: string }) {
  return (
    <nav className="seg-tabs" aria-label={label}>
      {tabs.map(([k, l, Icon]) => <Link key={k} href={qs({ tab: k, c: "", g: "", as: "" })} aria-current={tab === k ? "page" : undefined} className="seg-tab"><Icon />{l}<LinkSpinner /></Link>)}
    </nav>
  );
}

export function PeriodTabs({ period, qs }: { period: AdPeriod; qs: (c: Record<string, string>) => string }) {
  return <nav className="seg-tabs mb-0 min-w-0 max-w-full !flex-1" aria-label="Period">{AD_PERIODS.map(([k, l]) => <Link key={k} href={qs({ p: k })} aria-current={period === k ? "page" : undefined} className="seg-tab">{l}</Link>)}</nav>;
}

/** Status groups for the filter: Meta says ACTIVE/PAUSED/CAMPAIGN_PAUSED..., Google says ENABLED/PAUSED. */
export const statusGroup = (s: string) => /^(ACTIVE|ENABLED)$/.test(s) ? "active" : /PAUSED/.test(s) ? "paused" : "other";
export function StatusFilter({ st, qs, counts }: { st: string; qs: (c: Record<string, string>) => string; counts: Record<string, number> }) {
  return (
    <nav className="seg-tabs mb-0" aria-label="Status">
      {([["", "All"], ["active", "Running"], ["paused", "Paused"], ["other", "Stopped / other"]] as const).map(([k, l]) =>
        <Link key={k} href={qs({ st: k })} aria-current={st === k ? "page" : undefined} className="seg-tab">{l}<span className="rounded-full bg-current/10 px-1.5 text-[11px] font-semibold tabular-nums">{k ? counts[k] ?? 0 : Object.values(counts).reduce((a, b) => a + b, 0)}</span></Link>)}
    </nav>
  );
}
/** Filter row at the top of a list card, full width so the card title never gets squeezed on phones. */
export const Toolbar = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 [&_.seg-tabs]:mb-0 [&_.seg-tabs]:border-0 [&_.seg-tabs]:bg-gray-50 [&_.seg-tabs]:shadow-none [&_.seg-tabs]:p-1">{children}</div>;
export function StatusBadge({ s }: { s: string }) {
  const g = statusGroup(s);
  return <Badge tone={g === "active" ? "green" : g === "paused" ? "orange" : "gray"}>{s ? s.toLowerCase().replace(/_/g, " ") : "—"}</Badge>;
}

/** Change in % between two numbers, null when there is nothing to compare with. */
export const pct = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 100) : null);
export function Delta({ now, before, invert }: { now: number; before: number; invert?: boolean }) {
  const c = pct(now, before);
  if (c == null) return <span className="text-mute">—</span>;
  const good = invert ? c <= 0 : c >= 0;
  return <span className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 text-[11px] font-semibold ${good ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{c >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}{c > 0 ? "+" : ""}{c}%</span>;
}

/** This period next to the one before, metric by metric. `invert` marks costs, where lower is better. */
export function Compare({ rows, nowLabel, beforeLabel }: { rows: [string, number, number, (v: number) => string, boolean?][]; nowLabel: string; beforeLabel: string }) {
  return (
    <Card title="This period vs before" sub={`${nowLabel} compared with ${beforeLabel}`} pad={false}>
      <div className="overflow-x-auto">
        <table className="tbl tbl-dense tbl-grid w-full text-[12.5px]">
          <thead><tr><th className="text-left">Metric</th><th className="text-right">Now</th><th className="text-right">Before</th><th className="text-right">Change</th></tr></thead>
          <tbody>{rows.map(([l, a, b, f, inv]) => <tr key={l}><td className="whitespace-nowrap font-medium text-ink">{l}</td><td className="text-right font-semibold text-ink tabular-nums">{f(a)}</td><td className="text-right tabular-nums">{f(b)}</td><td className="text-right"><Delta now={a} before={b} invert={inv} /></td></tr>)}</tbody>
        </table>
      </div>
    </Card>
  );
}

export function Thumb({ src, video, alt = "" }: { src: string; video?: boolean; alt?: string }): ReactNode {
  return (
    <span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100 ring-1 ring-line">
      {src && <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />}
      {video && <span className="absolute bottom-0 right-0 rounded-tl bg-black/70 px-1 text-[8.5px] font-bold text-white">VIDEO</span>}
    </span>
  );
}
