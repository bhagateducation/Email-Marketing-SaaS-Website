/** Instant placeholder while a page loads. Pure CSS, no JS. */
export function PageSkeleton({ table }: { table?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-3">
      <div className="flex items-center gap-3"><div className="skeleton h-10 w-10" /><div className="space-y-1.5"><div className="skeleton h-4 w-44" /><div className="skeleton h-3 w-64" /></div></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[76px]" />)}</div>
      {table ? <div className="skeleton h-[360px]" /> : <div className="grid gap-3 lg:grid-cols-2"><div className="skeleton h-64" /><div className="skeleton h-64" /></div>}
    </div>
  );
}
