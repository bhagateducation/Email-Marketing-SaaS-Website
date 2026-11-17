export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse space-y-3">
      <div className="h-6 w-48 rounded bg-gray-200" />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="card h-16" />)}</div>
      <div className="card h-72" />
    </div>
  );
}
