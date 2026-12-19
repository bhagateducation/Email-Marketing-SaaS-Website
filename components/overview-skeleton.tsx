export function OverviewSkeleton({ leads = true, reports = true }: { leads?: boolean; reports?: boolean }) {
  const slots = [
    reports && "ov-revenue", "ov-summary", reports && "ov-signups", leads && "ov-funnel", leads && "ov-convert",
    reports && "ov-orders", leads && "ov-source", "ov-follow", reports && "ov-trace",
  ];
  return <div className="ov-shell sk" role="status" aria-label="Loading overview">
    <div className="ov-grid" data-leads={leads} data-reports={reports}>
      {slots.map(slot => slot && <section key={slot} className={"card " + slot} aria-hidden>
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-6 w-1/3" />
        <div className="skeleton mt-1 min-h-20 flex-1" />
      </section>)}
    </div>
  </div>;
}
