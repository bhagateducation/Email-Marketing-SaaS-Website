"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, Clock, Gauge, Loader2, Radio, SkipForward, TriangleAlert } from "lucide-react";
import { sendProgress, type Batch, type Progress } from "@/app/actions/progress";

const n = (v: number) => v.toLocaleString("en-IN");
const dur = (min: number) => (min < 1 ? "under a minute" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.round(min / 1440)} days`);

/**
 * Live sending report. Polls every 3 s while emails are going out, slowly when idle.
 * compact = one thin strip under the top bar, only while something is sending; full = the Live sending tab.
 */
export function SendProgress({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const [p, setP] = useState<Progress | null>(null);
  useEffect(() => {
    let stop = false, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let next: Progress | null = null;
      try { next = await sendProgress(slug); } catch { /* offline or signed out: try again later */ }
      if (stop) return;
      if (next) setP(next);
      t = setTimeout(tick, document.hidden ? 20000 : next?.batches.some((b) => b.active) ? 3000 : 15000);
    };
    tick();
    return () => { stop = true; clearTimeout(t); };
  }, [slug]);

  if (!p) return compact ? null : <div className="card flex items-center gap-2 p-4 text-[13px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading live report…</div>;
  const live = p.batches.filter((b) => b.active);
  if (compact) {
    if (!live.length) return null;
    const t = live.reduce((a, b) => ({ done: a.done + b.sent + b.failed + b.skipped, total: a.total + b.total, failed: a.failed + b.failed, eta: Math.max(a.eta, b.etaMin ?? 0) }), { done: 0, total: 0, failed: 0, eta: 0 });
    const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
    return (
      <Link href={`/${slug}/emails?tab=live`} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sky-50 px-3 py-1.5 text-[12.5px] text-sky-950" role="status">
        <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />
        <span><b>Sending emails:</b> {n(t.done)} of {n(t.total)} done · {t.failed ? <b className="text-red-700">{n(t.failed)} rejected</b> : "0 rejected"} · {p.paused ? "paused by mail provider" : `about ${dur(t.eta)} left`}</span>
        <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-sky-200"><span className="block h-full rounded-full bg-sky-600 transition-all" style={{ width: `${pct}%` }} /></span>
        <span className="font-semibold">{pct}%</span>
      </Link>
    );
  }
  return (
    <div className="space-y-3">
      {p.paused && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><b>The mail provider refused sending.</b> Emails wait and retry on their own after {new Date(p.paused).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}. Check the reason below and your email account in Delivery settings.</span>
        </div>
      )}
      {p.batches.length === 0 && <div className="card p-6 text-center text-[13px] text-mute"><Radio className="mx-auto mb-2 h-6 w-6" />No emails sent in the last hour. When you send a campaign, its progress shows here live.</div>}
      {p.batches.map((b) => <BatchCard key={b.key} b={b} perHour={p.perHour} />)}
      {p.reasons.length > 0 && (
        <div className="card p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink"><CircleX className="h-4 w-4 text-red-600" />Why emails were rejected (last 24 hours)</div>
          <ul className="space-y-1 text-[12.5px]">{p.reasons.map((r) => <li key={r.error} className="flex gap-2"><b className="tabular-nums text-ink">{n(r.n)}</b><span className="min-w-0 break-words text-copy">{r.error}</span></li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Tile({ icon: I, label, v, tone }: { icon: typeof Clock; label: string; v: string; tone: string }) {
  return <div className="rounded-xl bg-gray-50 p-2.5"><div className={`flex items-center gap-1 text-[11.5px] ${tone}`}><I className="h-3.5 w-3.5" strokeWidth={2.2} />{label}</div><div className="text-[17px] font-bold tabular-nums text-ink">{v}</div></div>;
}

function BatchCard({ b, perHour }: { b: Batch; perHour: number }) {
  const done = b.sent + b.failed + b.skipped, pct = b.total ? Math.round((done / b.total) * 100) : 0;
  const kind = b.kind === "campaign" ? "Campaign" : b.kind === "auto" ? "Automatic" : "Single";
  return (
    <div className="card p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{b.name}</span>
        <span className="chip bg-gray-100 text-copy">{kind}</span>
        <span className={`chip ${b.active ? "bg-sky-50 text-sky-800" : "bg-emerald-50 text-emerald-800"}`}>{b.active ? <><Loader2 className="h-3 w-3 animate-spin" />Sending</> : <><CircleCheck className="h-3 w-3" />Finished</>}</span>
        <span className="ml-auto text-[12px] text-mute">Started {new Date(b.startedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <div className="mb-1 flex items-center gap-2"><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full transition-all ${b.failed ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} /></span><b className="w-10 text-right text-[13px] tabular-nums text-ink">{pct}%</b></div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Tile icon={CircleCheck} label="Delivered" v={n(b.sent)} tone="text-emerald-700" />
        <Tile icon={CircleX} label="Rejected" v={n(b.failed)} tone="text-red-700" />
        <Tile icon={SkipForward} label="Not sent" v={n(b.skipped)} tone="text-mute" />
        <Tile icon={Clock} label="Waiting" v={n(b.pending)} tone="text-sky-700" />
        <Tile icon={Gauge} label={b.active ? "Time left" : "Speed"} v={b.active ? (b.etaMin == null ? "—" : dur(b.etaMin)) : `${Math.round(b.perMin * 60)}/h`} tone="text-ink" />
      </div>
      {b.active && <p className="mt-2 text-[12px] text-mute">{b.perMin > 0 ? `Sending about ${Math.round(b.perMin)} a minute right now.` : `Waiting for the next slot. The mailbox sends at most ${n(perHour)} emails an hour to avoid a block.`} Time left is an estimate.</p>}
    </div>
  );
}
