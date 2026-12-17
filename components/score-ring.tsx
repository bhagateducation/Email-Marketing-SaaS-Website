import { HOT_MIN, VERY_HOT_MIN, heatWord } from "@/lib/intent";

/** Ring colour for a buying-intent score: green 20+ (very hot), amber 10-19 (warm), grey below 10. */
export const heatColor = (score: number) => (score >= VERY_HOT_MIN ? "#16a34a" : score >= HOT_MIN ? "#f59e0b" : "#94a3b8");
export const heatTone = (score: number) => (score >= VERY_HOT_MIN ? "green" : score >= HOT_MIN ? "amber" : "gray");

/** Buying-intent score in a ring; the ring fills towards 30 (anything above is full). */
export function ScoreRing({ score, size = 40, label = false }: { score: number; size?: number; label?: boolean }) {
  const stroke = size >= 64 ? 7 : 4, r = (size - stroke) / 2, c = 2 * Math.PI * r, fill = Math.min(1, Math.max(0, score / 30));
  const text = score >= 100 ? String(Math.round(score)) : String(score);
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={`Score ${score}, ${heatWord(score)}`} title={`Score ${score} · ${heatWord(score)}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border, #e5e7eb)" strokeWidth={stroke} />
        {fill > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={heatColor(score)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * fill} ${c}`} />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={size >= 64 ? "text-xl font-extrabold text-ink tabular-nums" : "text-xs font-bold text-ink tabular-nums"}>{text}</span>
        {label && <span className="mt-0.5 text-[10px] font-semibold text-mute">score</span>}
      </span>
    </span>
  );
}

/** The legend: what the ring colours mean. */
export function HeatLegend() {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-mute">
      <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: heatColor(VERY_HOT_MIN) }} />{VERY_HOT_MIN}+ very hot</span>
      <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: heatColor(HOT_MIN) }} />{HOT_MIN}–{VERY_HOT_MIN - 1} warm</span>
      <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: heatColor(0) }} />below {HOT_MIN}</span>
    </span>
  );
}
