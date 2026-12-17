"use client";
import { useEffect, useState, useTransition } from "react";
import { Pause, Play, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";

export function MonitorRefresh() {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (paused || pending) return;
    const update = () => {
      if (!document.hidden && !document.querySelector("dialog[open],input:focus,select:focus,textarea:focus")) start(() => router.refresh());
    };
    const timer = setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [router, paused, pending]);
  return <button type="button" className="btn" aria-pressed={!paused} onClick={() => setPaused(!paused)}>
    {paused ? <Play className="size-4" /> : pending ? <RefreshCw className="size-4 animate-spin"/> : <Pause className="size-4"/>}
    {paused ? "Resume updates" : "Auto-refresh · 15s"}
  </button>;
}
