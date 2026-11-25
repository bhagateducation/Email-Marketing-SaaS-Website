"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, CircleCheck, CircleX, Clock, Gauge, Loader2, Pause, Play, Radio, RefreshCw, RotateCw, SkipForward, Square, TriangleAlert, Users } from "lucide-react";
import { sendProgress, type Batch, type Feed, type Person, type Progress } from "@/app/actions/progress";
import { sendControl } from "@/app/actions/sendcontrol";
import { ActionButton } from "@/components/client";

const n = (v: number) => v.toLocaleString("en-IN");
/** Sending right now: waiting emails AND something went out in the last 5 minutes. Only the label uses this; controls show whenever emails are waiting. */
const isRunning = (b: Batch) => b.pending > 0 && (b.perMin > 0 || Date.now() - Date.parse(b.lastAt) < 3 * 60_000);
const dur = (min: number) => (min < 1 ? "under a minute" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.round(min / 1440)} days`);
const clockOf = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * Live sending report. Polls every 2.5 s while emails are waiting or going out, slowly when idle.
 * compact = one thin strip under the top bar on the email pages; full = the Live sending tab with controls.
 */
export function SendProgress({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const [p, setP] = useState<Progress | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const path = usePathname();
  // The thin strip belongs to the email pages only; elsewhere it is just noise.
  const here = !compact || /\/(emails|campaigns|automations|email-automation|reports|appx-marketing)(\/|$)/.test(path);
  const openRef = useRef<string | null>(null), nudge = useRef<() => void>(() => {});
  openRef.current = open;
  useEffect(() => {
    if (!here) return;
    let stop = false, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      clearTimeout(t);
      let next: Progress | null = null;
      try { next = await sendProgress(slug, openRef.current ?? undefined); } catch { /* offline or signed out: try again later */ }
      if (stop) return;
      if (next) { setP(next); setAt(Date.now()); }
      t = setTimeout(tick, document.hidden ? 20000 : next?.batches.some((b) => b.active) ? 2500 : 15000);
    };
    nudge.current = tick;
    tick();
    return () => { stop = true; clearTimeout(t); };
  }, [slug, here]);
  useEffect(() => { if (open) nudge.current(); }, [open]);

  if (!here) return null;
  if (!p) return compact ? null : <div className="card flex items-center gap-2 p-4 text-[13px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading live report…</div>;
  const live = p.batches.filter((b) => b.active); // waiting or on hold
  if (compact) {
    if (!live.length) return null;
    const t = live.reduce((a, b) => ({ done: a.done + b.sent + b.failed + b.skipped, total: a.total + b.total, failed: a.failed + b.failed, left: a.left + b.pending, held: a.held + b.paused, eta: Math.max(a.eta, b.etaMin ?? 0), running: a.running || isRunning(b) }), { done: 0, total: 0, failed: 0, left: 0, held: 0, eta: 0, running: false });
    const pct = t.total ? (t.left ? Math.min(99, Math.floor((t.done / t.total) * 100)) : Math.floor((t.done / t.total) * 100)) : 0; // never 100% while something still waits
    const state = !t.left ? `${n(t.held)} on hold` : p.paused ? "mail provider paused sending" : t.running && t.eta ? `about ${dur(t.eta)} left` : "waiting for the next free slot";
    return (
      <Link href={`/${slug}/emails?tab=live`} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sky-50 px-3 py-1.5 text-[12.5px] text-sky-950" role="status">
        {!t.left ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />}
        <span><b>{!t.left ? "Sending paused:" : "Sending emails:"}</b> {n(t.done)} of {n(t.total)} done · {n(t.left)} waiting · {t.failed ? <b className="text-red-700">{n(t.failed)} rejected</b> : "0 rejected"} · {state}</span>
        <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-sky-200"><span className="block h-full rounded-full bg-sky-600 transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} /></span>
        <span className="font-semibold tabular-nums">{pct}%</span>
      </Link>
    );
  }
  const act = sendControl.bind(null, slug);
  const anyLeft = live.some((b) => b.pending > 0), anyHeld = live.some((b) => b.paused > 0);
  return (
    <div className="space-y-3">
      {p.paused && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><b>The mail provider refused sending.</b> Emails wait and retry on their own after {new Date(p.paused).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}. Check the reason below and your email account in Delivery settings.</span>
        </div>
      )}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <span className="text-[13px] font-semibold text-ink">{!live.length ? "Nothing is sending" : anyLeft ? "Emails waiting or sending" : "Everything is on hold"}</span>
        <span className="text-[11.5px] tabular-nums text-mute">{at ? `Updated ${clockOf(at)}` : ""}</span>
        <button type="button" onClick={() => nudge.current()} className="btn btn-sm ml-auto"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
        {anyLeft && <ActionButton action={act} fields={{ op: "pause", key: "all" }} confirm="Pause all emails waiting to go out? Emails already sent stay sent."><Pause className="h-3.5 w-3.5" />Pause all</ActionButton>}
        {anyHeld && <ActionButton action={act} fields={{ op: "resume", key: "all" }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Resume all</ActionButton>}
        {live.length > 0 && <ActionButton action={act} fields={{ op: "stop", key: "all" }} className="btn btn-sm btn-danger" confirm="Stop every waiting email? Emails already sent stay sent. Start again later from each batch."><Square className="h-3.5 w-3.5" />Stop all</ActionButton>}
      </div>
      {p.batches.length === 0 && <div className="card p-6 text-center text-[13px] text-mute"><Radio className="mx-auto mb-2 h-6 w-6" />No emails sent in the last hour. When you send a campaign, its progress shows here live.</div>}
      {p.batches.map((b) => <BatchCard key={b.key} b={b} perHour={p.perHour} act={act} open={open === b.key} feed={open === b.key && p.feed?.key === b.key ? p.feed : null} onToggle={() => setOpen(open === b.key ? null : b.key)} />)}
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

type Act = React.ComponentProps<typeof ActionButton>["action"];

function BatchCard({ b, perHour, act, open, feed, onToggle }: { b: Batch; perHour: number; act: Act; open: boolean; feed: Feed | null; onToggle: () => void }) {
  const done = b.sent + b.failed + b.skipped, pct = b.total ? Math.round((done / b.total) * 100) : 0;
  const kind = b.kind === "campaign" ? "Campaign" : b.kind === "auto" ? "Automatic" : "Single";
  const held = b.paused > 0 && b.pending === 0, running = isRunning(b);
  return (
    <div className="card p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{b.name}</span>
        <span className="chip bg-gray-100 text-copy">{kind}</span>
        <span className={`chip ${held ? "bg-amber-50 text-amber-800" : running ? "bg-sky-50 text-sky-800" : b.active ? "bg-gray-100 text-copy" : "bg-emerald-50 text-emerald-800"}`}>{held ? <><Pause className="h-3 w-3" />On hold</> : running ? <><Loader2 className="h-3 w-3 animate-spin" />Sending</> : b.active ? <><Clock className="h-3 w-3" />Waiting for next slot</> : <><CircleCheck className="h-3 w-3" />Finished</>}</span>
        <span className="ml-auto text-[12px] text-mute">Started {new Date(b.startedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <div className="mb-1 flex items-center gap-2"><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${b.failed ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} /></span><b className="w-10 text-right text-[13px] tabular-nums text-ink">{pct}%</b></div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Tile icon={CircleCheck} label="Delivered" v={n(b.sent)} tone="text-emerald-700" />
        <Tile icon={CircleX} label="Rejected" v={n(b.failed)} tone="text-red-700" />
        <Tile icon={SkipForward} label="Not sent" v={n(b.skipped)} tone="text-mute" />
        <Tile icon={b.paused ? Pause : Clock} label={b.paused ? "Waiting · on hold" : "Waiting"} v={b.paused ? `${n(b.pending)} · ${n(b.paused)}` : n(b.pending)} tone="text-sky-700" />
        <Tile icon={Gauge} label={b.active ? "Time left" : "Speed"} v={held ? "Paused" : b.active ? (b.etaMin == null ? "—" : dur(b.etaMin)) : `${Math.round(b.perMin * 60)}/h`} tone="text-ink" />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {b.pending > 0 && <ActionButton action={act} fields={{ op: "pause", key: b.key }}><Pause className="h-3.5 w-3.5" />Pause</ActionButton>}
        {b.paused > 0 && <ActionButton action={act} fields={{ op: "resume", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Resume</ActionButton>}
        {b.active && <ActionButton action={act} fields={{ op: "stop", key: b.key }} className="btn btn-sm btn-danger" confirm={`Stop "${b.name}"? ${n(b.pending + b.paused)} waiting emails will not be sent. Emails already sent stay sent. You can press Start again later.`}><Square className="h-3.5 w-3.5" />Stop</ActionButton>}
        {b.stopped > 0 && !b.active && <ActionButton action={act} fields={{ op: "start", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Start again ({n(b.stopped)})</ActionButton>}
        {b.retryable > 0 && <ActionButton action={act} fields={{ op: "resend", key: b.key }} confirm={`Send ${n(b.retryable)} failed emails again?`}><RotateCw className="h-3.5 w-3.5" />Resend failed ({n(b.retryable)})</ActionButton>}
        <button type="button" onClick={onToggle} aria-expanded={open} className="btn btn-sm ml-auto"><Users className="h-3.5 w-3.5" />{open ? "Hide students" : "Who is getting it"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} /></button>
      </div>
      {b.active && !held && <p className="mt-2 text-[12px] text-mute">{b.perMin > 0 ? `Sending about ${Math.round(b.perMin)} a minute right now.` : `Waiting for the next free slot. The mailbox sends at most ${n(perHour)} emails an hour to avoid a block.`} Time left is an estimate.</p>}
      {open && <Board feed={feed} act={act} />}
    </div>
  );
}

/** Three live lists: who is next (each email can be held, released or cancelled), who just got it, who failed (with a resend button). */
function Board({ feed, act }: { feed: Feed | null; act: Act }) {
  if (!feed) return <div className="mt-3 flex items-center gap-2 text-[12.5px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading students…</div>;
  const col = (title: string, tone: string, icon: typeof Clock, list: Person[], empty: string, row: (p: Person) => React.ReactNode) => {
    const I = icon;
    return (
      <div className="min-w-0 rounded-xl border border-line">
        <div className={`flex items-center gap-1.5 border-b border-line px-3 py-2 text-[12.5px] font-semibold ${tone}`}><I className="h-3.5 w-3.5" strokeWidth={2.3} />{title}<span className="ml-auto tabular-nums text-mute">{list.length}</span></div>
        {list.length === 0 ? <p className="px-3 py-4 text-center text-[12px] text-mute">{empty}</p> : <ul className="divide-y divide-line/70">{list.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-[12.5px]">{row(x)}</li>)}</ul>}
      </div>
    );
  };
  const who = (x: Person) => <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink" title={x.email}>{x.name || x.email}</span>{x.name && <span className="block truncate text-[11px] text-mute">{x.email}</span>}</span>;
  const one = (op: string, label: string, I: typeof Clock, x: Person, confirm?: string) => <ActionButton action={act} fields={{ op, id: x.id }} confirm={confirm} className="btn btn-sm h-7 px-2" title={label}><I className="h-3 w-3" />{label}</ActionButton>;
  return (
    <div className="mt-3 grid gap-2.5 lg:grid-cols-3" aria-live="polite">
      {col("Next in line", "text-sky-800", Clock, feed.next, "Nobody is waiting.", (x) => <>{who(x)}<span className={`chip ${x.status === "sending" ? "bg-sky-50 text-sky-800" : x.status === "paused" ? "bg-amber-50 text-amber-800" : "bg-gray-100 text-copy"}`}>{x.status === "sending" ? "Sending now" : x.status === "paused" ? "On hold" : "Waiting"}</span>
        {x.status === "paused" && one("release_one", "Release", Play, x)}
        {x.status === "queued" && one("hold_one", "Hold", Pause, x)}
        {x.status !== "sending" && one("cancel_one", "Cancel", CircleX, x, `Do not send this email to ${x.email}? Start again from the batch brings it back.`)}</>)}
      {col("Delivered", "text-emerald-800", CircleCheck, feed.sent, "Nothing delivered yet.", (x) => <>{who(x)}<span className="shrink-0 text-[11px] tabular-nums text-mute">{clockOf(Date.parse(x.at))}</span></>)}
      {col("Failed", "text-red-800", CircleX, feed.failed, "No failures.", (x) => <>{who(x)}<span className="max-w-[40%] truncate text-[11px] text-red-700" title={x.error ?? undefined}>{x.status === "bounced" ? "Bad address" : x.error ?? "Failed"}</span>{x.status === "failed" && <ActionButton action={act} fields={{ op: "resend_one", id: x.id, key: "all" }} className="btn btn-sm h-7 px-2" title="Send this email again"><RotateCw className="h-3 w-3" />Resend</ActionButton>}</>)}
    </div>
  );
}
