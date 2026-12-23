/**
 * Placeholder while a page loads: the outline of that page (header, tabs, numbers, body), so nothing jumps when the real one arrives.
 * Pure CSS, no JS. It waits a moment before showing (.sk in globals.css), so a page that is already there never flashes grey.
 */
type Body = "table" | "charts" | "form" | "cards" | "list" | "side-left" | "side-right";
const times = (n: number) => Array.from({ length: n }, (_, i) => i);
const Bar = ({ c }: { c: string }) => <div className={`skeleton ${c}`} />;
const Lines = ({ n }: { n: number }) => <div className="card space-y-3.5 p-4"><Bar c="h-4 w-32" />{times(n).map((i) => <div key={i} className="space-y-1.5"><Bar c="h-2.5 w-20" /><Bar c="h-9" /></div>)}</div>;

function Table({ rows = 9 }: { rows?: number }) {
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3"><Bar c="h-4 w-36" /><Bar c="h-8 w-24" /></div>
      {times(rows).map((i) => (
        <div key={i} className="flex items-center gap-6 border-b border-line/60 px-4 py-3 last:border-b-0">
          <div className="min-w-0 flex-[1.6] space-y-1.5"><Bar c={`h-3 ${["w-3/5", "w-4/5", "w-1/2"][i % 3]}`} /><Bar c="h-2.5 w-2/5" /></div>
          <div className="hidden flex-1 sm:block"><Bar c={`h-3 ${["w-4/5", "w-3/5"][i % 2]}`} /></div>
          <div className="hidden flex-1 md:block"><Bar c="h-3 w-1/2" /></div>
          <Bar c="h-5 w-16 !rounded-full" />
        </div>
      ))}
    </div>
  );
}

const BODY: Record<Body, () => React.ReactNode> = {
  table: () => <Table />,
  charts: () => <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]"><div className="card space-y-4 p-4"><Bar c="h-4 w-32" /><Bar c="h-56" /></div><div className="card space-y-3 p-4"><Bar c="h-4 w-24" />{times(5).map((i) => <Bar key={i} c="h-8" />)}</div></div>,
  form: () => <div className="grid gap-3 lg:grid-cols-2"><Lines n={4} /><Lines n={3} /></div>,
  cards: () => <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">{times(6).map((i) => <div key={i} className="card space-y-3 p-4"><div className="flex items-center gap-3"><Bar c="h-10 w-10 shrink-0" /><Bar c="h-4 w-28" /></div><Bar c="h-3 w-full" /><Bar c="h-3 w-2/3" /></div>)}</div>,
  list: () => <div className="space-y-3"><Lines n={1} /><Table rows={5} /></div>,
  "side-left": () => <div className="grid gap-3 lg:grid-cols-[340px_1fr]"><Lines n={5} /><Table rows={6} /></div>,
  "side-right": () => <div className="grid gap-3 lg:grid-cols-[1fr_300px]"><Table rows={6} /><Lines n={3} /></div>,
};

/** `stats`: how many number tiles the page opens with. `tabs`: it has a tab strip. */
export function PageSkeleton({ body = "table", stats = 0, tabs, kind }: { body?: Body; stats?: 0 | 3 | 4 | 6 | 8; tabs?: boolean; kind?: string }) {
  return (
    <div aria-busy="true" aria-label="Loading" role="status" className="sk">
      {/* Phones: the name is in the top bar, so the page opens with its row of controls. */}
      <Bar c="mb-2.5 h-10 !rounded-full sm:hidden" />
      <div className="mb-4 flex min-h-[47px] items-center justify-between gap-3 max-sm:hidden">
        <div className="flex min-w-0 items-center gap-3"><Bar c="h-[38px] w-[38px] shrink-0 !rounded-[11px]" /><div className="space-y-2"><Bar c="h-5 w-40" /><Bar c="h-3 w-64 max-w-[50vw]" /></div></div>
        <Bar c="hidden h-9 w-32 sm:block" />
      </div>
      {tabs && <Bar c="mb-4 h-[42px] w-[420px] max-w-full" />}
      {stats > 0 && <div className="metric-grid mb-3">{times(stats).map((i) => (
        <div key={i} className="card flex flex-col gap-2 px-3 py-3"><div className="flex items-center gap-2"><Bar c="h-7 w-7 shrink-0 !rounded-lg" /><Bar c="h-3 w-3/5" /></div><Bar c="h-5 w-1/2" /><Bar c="h-2.5 w-3/5" /></div>
      ))}</div>}
      {BODY[body]()}
    </div>
  );
}
