/**
 * Instant placeholder while a page loads: the page's layout in outline with a soft light sweeping across. Pure CSS, no JS.
 * kind: "table" = list pages (filters + rows) · "cards" = dashboards and analytics (number tiles + chart cards) · "form" = settings and editors.
 */
export function PageSkeleton({ kind = "cards" }: { kind?: "table" | "cards" | "form" }) {
  return (
    <div aria-busy="true" aria-label="Loading" role="status" className="space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="skeleton h-11 w-11 !rounded-2xl" /><div className="space-y-2"><div className="skeleton h-4 w-44" /><div className="skeleton h-3 w-64 max-w-[50vw]" /></div></div>
        <div className="skeleton hidden h-9 w-36 !rounded-full sm:block" />
      </div>
      {kind === "table" && <TableBody />}
      {kind === "cards" && <CardsBody />}
      {kind === "form" && <FormBody />}
    </div>
  );
}

function TableBody() {
  return (
    <>
      <div className="flex flex-wrap gap-2"><div className="skeleton h-[42px] w-full max-w-sm" /><div className="skeleton h-[42px] w-32" /><div className="skeleton h-[42px] w-32" /></div>
      <div className="card overflow-hidden">
        <div className="flex gap-4 border-b border-line px-3.5 py-3">{[28, 18, 14, 14, 12].map((w, i) => <div key={i} className="skeleton h-3" style={{ width: `${w}%` }} />)}</div>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="flex items-center gap-4 px-3.5 py-3" style={{ opacity: 1 - i * 0.09 }}>
            <div className="flex items-center gap-2" style={{ width: "28%" }}><div className="skeleton h-7 w-7 shrink-0 !rounded-full" /><div className="skeleton h-3.5 flex-1" /></div>
            {[18, 14, 14, 12].map((w, j) => <div key={j} className="skeleton h-3" style={{ width: `${w}%` }} />)}
          </div>
        ))}
      </div>
    </>
  );
}

function CardsBody() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => (
        <div key={i} className="card flex items-center gap-3 p-3.5"><div className="skeleton h-9 w-9 !rounded-xl" /><div className="flex-1 space-y-2"><div className="skeleton h-3 w-16" /><div className="skeleton h-5 w-24" /></div></div>
      ))}</div>
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <div className="card space-y-3 p-4"><div className="skeleton h-4 w-32" /><div className="skeleton h-52 !rounded-2xl" /></div>
        <div className="card space-y-3 p-4"><div className="skeleton h-4 w-24" />{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9 !rounded-xl" />)}</div>
      </div>
    </>
  );
}

function FormBody() {
  return (
    <>
      <div className="flex gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9 w-24 !rounded-full" />)}</div>
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="card space-y-4 p-4">
          <div className="skeleton h-4 w-40" />
          <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="space-y-1.5"><div className="skeleton h-3 w-24" /><div className="skeleton h-[42px]" /></div>)}</div>
          <div className="space-y-1.5"><div className="skeleton h-3 w-28" /><div className="skeleton h-24" /></div>
          <div className="skeleton h-10 w-32" />
        </div>
        <div className="card hidden space-y-3 p-4 lg:block"><div className="skeleton h-4 w-24" /><div className="skeleton h-3 w-full" /><div className="skeleton h-3 w-5/6" /><div className="skeleton h-3 w-4/6" /></div>
      </div>
    </>
  );
}
