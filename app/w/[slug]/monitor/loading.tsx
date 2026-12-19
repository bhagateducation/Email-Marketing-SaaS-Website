export default function Loading() {
  const tiles = Array.from({ length: 5 }, (_, i) => i);
  const rows = Array.from({ length: 8 }, (_, i) => i);
  return <div className="sk" role="status" aria-label="Loading live monitor" aria-busy="true">
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="skeleton size-[38px] shrink-0 rounded-[11px]" />
        <div className="space-y-2"><div className="skeleton h-5 w-32" /><div className="skeleton h-3 w-44 max-w-[45vw]" /></div>
      </div>
      <div className="skeleton hidden h-9 w-28 sm:block" />
    </div>
    <div className="mb-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-5">
      {tiles.map(i => <div key={i} className="card space-y-2 p-2.5 last:col-span-2 min-[480px]:last:col-span-1">
        <div className="flex items-center justify-between"><div className="skeleton h-3 w-16" /><div className="skeleton size-7 rounded-lg" /></div>
        <div className="skeleton h-5 w-12" />
      </div>)}
    </div>
    <div className="card">
      <div className="space-y-2 border-b border-line px-4 py-3"><div className="skeleton h-4 w-28" /><div className="skeleton h-3 w-48 max-w-full" /></div>
      {rows.map(i => <div key={i} className="flex items-center gap-4 border-b border-line/60 px-4 py-3 last:border-0">
        <div className="flex-1 space-y-1.5"><div className="skeleton h-3 w-3/5" /><div className="skeleton h-2.5 w-2/5" /></div>
        <div className="skeleton hidden h-3 w-24 sm:block" /><div className="skeleton h-5 w-14 rounded-full" />
      </div>)}
    </div>
  </div>;
}
