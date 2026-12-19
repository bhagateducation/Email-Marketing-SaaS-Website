import { OverviewSkeleton } from "@/components/overview-skeleton";

export default function Loading() {
  return <>
    <div className="sk mb-4 flex h-12 items-center justify-between" aria-hidden>
      <div className="skeleton h-7 w-32" /><div className="skeleton h-9 w-2/5" />
    </div>
    <OverviewSkeleton />
  </>;
}
