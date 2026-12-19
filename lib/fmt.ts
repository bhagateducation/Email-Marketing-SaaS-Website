// Formatting with no server-only imports, safe in browser code too.
/** "512 MB", "1.5 GB", "Unlimited". */
export function fmtMb(mb: number) {
  if (mb >= 1_000_000_000) return "Unlimited";
  if (mb < 1024) return `${Math.round(mb).toLocaleString("en-IN")} MB`;
  const gb = mb / 1024;
  return `${gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`;
}

/** Sentence case for labels that arrive as codes: "not_spending" → "Not spending". Only the first letter is raised. */
export const sentence = (v: unknown) => { const t = String(v ?? "").replace(/_/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : t; };

/** Time between two moments in one short unit: "0 min", "10 min", "3 hours", "2 days". */
export function gap(from: Date | string, to: Date | string) {
  const m = Math.max(0, Math.floor((+new Date(to) - +new Date(from)) / 60_000)), say = (n: number, u: string) => `${n} ${u}${n === 1 ? "" : "s"}`;
  return m < 60 ? `${m} min` : m < 1440 ? say(Math.floor(m / 60), "hour") : say(Math.floor(m / 1440), "day");
}
