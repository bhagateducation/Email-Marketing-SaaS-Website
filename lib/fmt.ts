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
