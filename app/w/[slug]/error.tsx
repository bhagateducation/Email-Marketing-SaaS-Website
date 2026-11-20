"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2, RotateCcw } from "lucide-react";
import { reloadIfStale } from "@/components/client";

/** Shown inside the panel (sidebar stays) when a page fails to load. */
export default function PanelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  useEffect(() => { if (!reloadIfStale(error)) console.error(error); }, [error]);
  return (
    <div className="flex min-h-[55vh] items-center justify-center">
      <div className="card max-w-sm p-6 text-center" role="alert">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600"><CircleAlert className="h-6 w-6" /></span>
        <h1 className="text-[17px]">This page could not load</h1>
        <p className="mt-1 text-[13px] text-mute">It may be a slow connection or a temporary problem on our side. Your data is safe.</p>
        {error.digest && <p className="mt-2 text-[11px] text-mute">Error code: {error.digest}</p>}
        <button className="btn-primary mt-4" disabled={busy} onClick={() => start(() => { router.refresh(); reset(); })}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Try again
        </button>
      </div>
    </div>
  );
}
