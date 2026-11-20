// Formatting with no server-only imports, safe in browser code too.
/** "512 MB", "1.5 GB", "Unlimited". */
export function fmtMb(mb: number) {
  if (mb >= 1_000_000_000) return "Unlimited";
  if (mb < 1024) return `${Math.round(mb).toLocaleString("en-IN")} MB`;
  const gb = mb / 1024;
  return `${gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`;
}
