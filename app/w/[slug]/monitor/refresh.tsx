"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Pause, Play, RefreshCw } from "@/components/ico";
import { useRouter } from "next/navigation";

/** Check the workspace version every 15 seconds. Refresh the full feed only
 * when data changed, with a one-minute fallback for the day boundary or missed updates. */
export function MonitorRefresh({ slug }: { slug: string }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [pending, start] = useTransition();
  const version = useRef<number | null>(null);
  const dirty = useRef(false);
  const lastRefresh = useRef(0);
  useEffect(() => {
    if (paused) return;
    if (!lastRefresh.current) lastRefresh.current = Date.now();
    let stopped = false, reading = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const tick = async () => {
      if (stopped || reading || document.hidden) return;
      reading = true;
      try {
        const r = await fetch("/api/live/" + encodeURIComponent(slug), {
          signal: controller.signal, cache: "no-store", credentials: "same-origin",
        });
        if (!r.ok) throw new Error("Live version unavailable");
        const data = await r.json() as { v: number };
        if (version.current !== null && version.current !== data.v) dirty.current = true;
        version.current = data.v;
      } catch {
        // Fall back to a full refresh if the version endpoint is unavailable.
        dirty.current = true;
      } finally { reading = false; }
      if (stopped) return;
      if ((dirty.current || Date.now() - lastRefresh.current >= 60_000) &&
          !document.querySelector("dialog[open],input:focus,select:focus,textarea:focus,[contenteditable=true]:focus")) {
        dirty.current = false;
        lastRefresh.current = Date.now();
        start(() => router.refresh());
      }
    };
    const schedule = async () => {
      await tick();
      if (!stopped) timer = setTimeout(schedule, 15_000);
    };
    const wake = () => {
      if (!document.hidden && !reading) { clearTimeout(timer); void schedule(); }
    };
    void schedule();
    document.addEventListener("visibilitychange", wake);
    return () => { stopped = true; controller.abort(); clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [slug, paused, router, start]);
  return <button type="button" className="btn" aria-pressed={!paused} onClick={() => setPaused(!paused)}>
    {paused ? <Play className="size-4" /> : pending ? <RefreshCw className="size-4 animate-spin"/> : <Pause className="size-4"/>}
    {paused ? "Resume updates" : "Auto-refresh · 15s"}
  </button>;
}
