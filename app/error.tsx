"use client";
import { Busy } from "@/components/shell/progress";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "@/components/ico";
import { reloadIfStale } from "@/components/client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  // A tab left open across an update: reload onto the new version instead of showing this page.
  useEffect(() => { if (!reloadIfStale(error)) console.error(error); }, [error]);
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="card max-w-sm p-6 text-center" role="alert">
        <h1 className="text-[17px]">Something went wrong</h1>
        <p className="mt-1 text-[13px] text-mute">Please try again. If it keeps happening, reload the page.</p>
        {error.digest && <p className="mt-2 text-[11px] text-mute">Error code: {error.digest}</p>}
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => start(() => { router.refresh(); reset(); })}>{busy && <Busy />}<RotateCcw className="h-3.5 w-3.5" />Try again</button>
          <button className="btn" onClick={() => location.reload()}>Reload page</button>
        </div>
      </div>
    </main>
  );
}
