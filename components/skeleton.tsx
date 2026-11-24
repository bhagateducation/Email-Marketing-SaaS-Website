/** Instant placeholder while a page loads: the real layout in outline (header, tabs, numbers, content) with a soft light sweeping across. Pure CSS, no JS. */
export function PageSkeleton({ table }: { table?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading" role="status" className="stagger space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="skeleton h-11 w-11 !rounded-2xl" /><div className="space-y-2"><div className="skeleton h-4 w-44" /><div className="skeleton h-3 w-64 max-w-[50vw]" /></div></div>
        <div className="skeleton hidden h-9 w-36 !rounded-full sm:block" />
      </div>
      <div className="skeleton h-12 !rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => (
        <div key={i} className="card flex items-center gap-3 p-3.5"><div className="skeleton h-9 w-9 !rounded-xl" /><div className="flex-1 space-y-2"><div className="skeleton h-3 w-16" /><div className="skeleton h-5 w-24" /></div></div>
      ))}</div>
      {table ? (
        <div className="card space-y-2.5 p-3.5">{[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton h-9 !rounded-xl" style={{ opacity: 1 - i * 0.1 }} />)}</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]"><div className="card space-y-3 p-4"><div className="skeleton h-4 w-32" /><div className="skeleton h-52 !rounded-2xl" /></div><div className="card space-y-3 p-4"><div className="skeleton h-4 w-24" /><div className="skeleton h-9 !rounded-xl" /><div className="skeleton h-9 !rounded-xl" /><div className="skeleton h-9 !rounded-xl" /><div className="skeleton h-9 !rounded-xl" /></div></div>
      )}
    </div>
  );
}
