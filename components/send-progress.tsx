"use client";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, Gauge, Loader2, Pause, Play, Radio, RefreshCw, RotateCw, Search, SkipForward, Square, TriangleAlert, Users, Wrench } from "lucide-react";
import { sendProgress, type Batch, type Feed, type Person, type Progress, type Tab, type View } from "@/app/actions/progress";
import { sendControl } from "@/app/actions/sendcontrol";
import { ActionButton } from "@/components/client";

type Act = React.ComponentProps<typeof ActionButton>["action"];
const n = (v: number) => v.toLocaleString("en-IN");
/** Going out right now: emails are waiting AND something was delivered in the last 5 minutes (or the batch is brand new). Only labels use this; the controls show whenever emails wait. */
const isRunning = (b: Batch) => b.pending > 0 && (b.perMin > 0 || Date.now() - Date.parse(b.lastAt) < 3 * 60_000);
const dur = (min: number) => (min < 1 ? "under a minute" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.round(min / 1440)} days`);
const clockOf = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
/** One set of totals for every batch that still has emails waiting or on hold. */
const sum = (live: Batch[]) => live.reduce((a, b) => ({ done: a.done + b.sent + b.failed + b.skipped, total: a.total + b.total, failed: a.failed + b.failed, left: a.left + b.pending, queued: a.queued + b.pending - b.inflight, held: a.held + b.paused, stuck: a.stuck + b.stuck, eta: Math.max(a.eta, b.etaMin ?? 0), running: a.running || isRunning(b) }), { done: 0, total: 0, failed: 0, left: 0, queued: 0, held: 0, stuck: 0, eta: 0, running: false });
const pctOf = (t: ReturnType<typeof sum>) => (t.total ? (t.left ? Math.min(99, Math.floor((t.done / t.total) * 100)) : Math.floor((t.done / t.total) * 100)) : 0); // never 100% while something still waits

/**
 * Live sending report. Polls every 2.5 s while emails are waiting, slowly when idle, and right after every button press.
 * compact = one thin strip on the email pages; full = the Live sending page with every control.
 */
export function SendProgress({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const [p, setP] = useState<Progress | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const path = usePathname();
  // The thin strip belongs to the email pages only; elsewhere it is just noise.
  const here = !compact || /\/(emails|campaigns|automations|email-automation|reports|appx-marketing)(\/|$)/.test(path);
  const viewRef = useRef<View | null>(null), nudge = useRef<() => void>(() => {});
  viewRef.current = view;
  useEffect(() => {
    if (!here) return;
    let stop = false, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      clearTimeout(t);
      setBusy(true);
      let next: Progress | null = null;
      try { next = await sendProgress(slug, viewRef.current ?? undefined); } catch { /* offline or signed out: try again later */ }
      if (stop) return;
      setBusy(false);
      if (next) { setP(next); setAt(Date.now()); }
      t = setTimeout(tick, document.hidden ? 20000 : next?.batches.some((b) => b.active) ? 2500 : 15000);
    };
    nudge.current = tick;
    tick();
    return () => { stop = true; clearTimeout(t); };
  }, [slug, here]);
  useEffect(() => { if (view) nudge.current(); }, [view]);
  // Every button press re-reads the numbers at once, so the page never lags behind what was just done.
  const act: Act = useCallback(async (prev, fd) => { const r = await sendControl(slug, prev, fd); nudge.current(); return r; }, [slug]);

  if (!here) return null;
  if (!p) return compact ? null : <div className="card flex items-center gap-2 p-4 text-[13px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading live report…</div>;
  const live = p.batches.filter((b) => b.active); // waiting or on hold
  const t = sum(live), pct = pctOf(t);
  if (compact) {
    if (!live.length) return null;
    const state = !t.left ? `${n(t.held)} on hold` : p.paused ? "mail provider paused sending" : p.engine != null && p.engine >= 3 ? "sending engine is not running" : t.running && t.eta ? `about ${dur(t.eta)} left` : "waiting for the next free slot";
    return (
      <Link href={`/${slug}/emails?tab=live`} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sky-50 px-3 py-1.5 text-[12.5px] text-sky-950" role="status">
        {!t.left ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />}
        <span><b>{!t.left ? "Sending paused:" : "Sending emails:"}</b> {n(t.done)} of {n(t.total)} done · {n(t.left)} waiting · {t.failed ? <b className="text-red-700">{n(t.failed)} rejected</b> : "0 rejected"} · {state}</span>
        <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-sky-200"><span className="block h-full rounded-full bg-sky-600 transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} /></span>
        <span className="font-semibold tabular-nums">{pct}%</span>
      </Link>
    );
  }
  const slotFull = p.hourUsed >= p.perHour, stalled = p.engine != null && p.engine >= 3 && t.left > 0;
  const headline = !live.length ? "Nothing is waiting to send" : t.left ? `${n(t.left)} waiting · ${n(t.done)} of ${n(t.total)} done` : `${n(t.held)} emails on hold`;
  return (
    <div className="space-y-3">
      {p.paused && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><b>The mail provider refused sending.</b> Emails wait and retry on their own after {hm(p.paused)}. Check the reason below and your email account in Delivery settings.</span>
        </div>
      )}
      {stalled && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-900" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><b>The sending engine has not run for {p.engine} minutes.</b> Waiting emails cannot go out until it runs again. The cron job that opens <code>/api/cron</code> every minute keeps it running: check it in your hosting panel.</span>
        </div>
      )}
      <div className="card p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.left && !stalled ? "animate-pulse bg-emerald-500" : "bg-gray-300"}`} aria-hidden />
          <b className="text-[14px] text-ink">{headline}</b>
          <span className="text-[11.5px] tabular-nums text-mute">{at ? `Updated ${clockOf(at)}` : ""}</span>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => nudge.current()} className="btn btn-sm" disabled={busy}><RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />Refresh</button>
            {t.stuck > 0 && <ActionButton action={act} fields={{ op: "unstick", key: "all" }} className="btn btn-sm"><Wrench className="h-3.5 w-3.5" />Fix stuck ({n(t.stuck)})</ActionButton>}
            {t.queued > 0 && <ActionButton action={act} fields={{ op: "pause", key: "all" }} confirm="Pause all emails waiting to go out? Emails already sent stay sent."><Pause className="h-3.5 w-3.5" />Pause all</ActionButton>}
            {t.held > 0 && <ActionButton action={act} fields={{ op: "resume", key: "all" }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Resume all</ActionButton>}
            {live.length > 0 && <ActionButton action={act} fields={{ op: "stop", key: "all" }} className="btn btn-sm btn-danger" confirm="Stop every waiting email? Emails already sent stay sent. Start again later from each batch."><Square className="h-3.5 w-3.5" />Stop all</ActionButton>}
          </span>
        </div>
        {live.length > 0 && <div className="mt-2.5 flex items-center gap-2"><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className="block h-full rounded-full bg-emerald-600 transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} /></span><b className="w-10 text-right text-[13px] tabular-nums text-ink">{pct}%</b></div>}
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-copy">
          <span>This hour: <b className="tabular-nums text-ink">{n(p.hourUsed)}</b> of {n(p.perHour)} allowed{slotFull ? <> · the next emails go after <b className="text-ink">{hm(p.nextSlot)}</b></> : ""}</span>
          <span>Sending engine: <b className={stalled ? "text-red-700" : "text-ink"}>{p.engine == null ? "not seen yet" : p.engine < 2 ? "running" : `last ran ${p.engine} min ago`}</b></span>
          {t.left > 0 && t.eta > 0 && !stalled && <span>Estimated time left: <b className="text-ink">{dur(t.eta)}</b></span>}
        </div>
      </div>
      {p.batches.length === 0 && <div className="card p-6 text-center text-[13px] text-mute"><Radio className="mx-auto mb-2 h-6 w-6" />No emails sent in the last hour. When you send a campaign, its progress shows here live.</div>}
      {p.batches.map((b) => {
        const open = view?.key === b.key;
        return <BatchCard key={b.key} b={b} act={act} slotFull={slotFull} open={open} view={open ? view : null} feed={open && p.feed?.view.key === b.key ? p.feed : null} setView={setView}
          onToggle={() => setView(open ? null : { key: b.key, tab: b.pending || b.paused ? (b.pending ? "next" : "hold") : "sent", q: "", page: 1 })} />;
      })}
      {p.reasons.length > 0 && (
        <div className="card p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink"><CircleX className="h-4 w-4 text-red-600" />Why emails were rejected (last 24 hours)</div>
          <ul className="space-y-1 text-[12.5px]">{p.reasons.map((r) => <li key={r.error} className="flex gap-2"><b className="tabular-nums text-ink">{n(r.n)}</b><span className="min-w-0 break-words text-copy">{r.error}</span></li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Tile({ icon: I, label, v, tone, sub }: { icon: typeof Clock; label: string; v: string; tone: string; sub?: string }) {
  return <div className="rounded-xl bg-gray-50 p-2.5"><div className={`flex items-center gap-1 text-[11.5px] ${tone}`}><I className="h-3.5 w-3.5" strokeWidth={2.2} />{label}</div><div className="text-[17px] font-bold tabular-nums text-ink">{v}</div>{sub && <div className="text-[11px] text-mute">{sub}</div>}</div>;
}

function BatchCard({ b, act, slotFull, open, view, feed, setView, onToggle }: { b: Batch; act: Act; slotFull: boolean; open: boolean; view: View | null; feed: Feed | null; setView: Dispatch<SetStateAction<View | null>>; onToggle: () => void }) {
  const done = b.sent + b.failed + b.skipped, pct = b.total ? Math.round((done / b.total) * 100) : 0;
  const kind = b.kind === "campaign" ? "Campaign" : b.kind === "auto" ? "Automatic" : "Single";
  const held = b.paused > 0 && b.pending === 0, running = isRunning(b) && !slotFull, queued = b.pending - b.inflight;
  return (
    <div className="card p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{b.name}</span>
        <span className="chip bg-gray-100 text-copy">{kind}</span>
        <span className={`chip ${held ? "bg-amber-50 text-amber-800" : running ? "bg-sky-50 text-sky-800" : b.active ? "bg-gray-100 text-copy" : "bg-emerald-50 text-emerald-800"}`}>{held ? <><Pause className="h-3 w-3" />On hold</> : running ? <><Loader2 className="h-3 w-3 animate-spin" />Sending</> : b.active ? <><Clock className="h-3 w-3" />{slotFull ? "Hourly limit reached" : "Waiting for next slot"}</> : <><CircleCheck className="h-3 w-3" />Finished</>}</span>
        {b.stuck > 0 && <span className="chip bg-red-50 text-red-800"><TriangleAlert className="h-3 w-3" />{n(b.stuck)} stuck</span>}
        <span className="ml-auto text-[12px] text-mute">Started {new Date(b.startedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <div className="mb-1 flex items-center gap-2"><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${b.failed ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} /></span><b className="w-10 text-right text-[13px] tabular-nums text-ink">{pct}%</b></div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile icon={CircleCheck} label="Delivered" v={n(b.sent)} tone="text-emerald-700" />
        <Tile icon={Clock} label="Waiting" v={n(queued)} tone="text-sky-700" sub={b.inflight ? `${n(b.inflight)} sending now` : undefined} />
        <Tile icon={Pause} label="On hold" v={n(b.paused)} tone="text-amber-700" />
        <Tile icon={CircleX} label="Rejected" v={n(b.failed)} tone="text-red-700" />
        <Tile icon={SkipForward} label="Not sent" v={n(b.skipped)} tone="text-mute" />
        <Tile icon={Gauge} label={b.active ? "Time left" : "Speed"} v={held ? "On hold" : b.active ? (b.etaMin == null ? "—" : dur(b.etaMin)) : `${Math.round(b.perMin * 60)}/h`} tone="text-ink" />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {queued > 0 && <ActionButton action={act} fields={{ op: "pause", key: b.key }}><Pause className="h-3.5 w-3.5" />Pause</ActionButton>}
        {b.paused > 0 && <ActionButton action={act} fields={{ op: "resume", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Resume</ActionButton>}
        {b.active && <ActionButton action={act} fields={{ op: "stop", key: b.key }} className="btn btn-sm btn-danger" confirm={`Stop "${b.name}"? ${n(b.pending + b.paused)} waiting emails will not be sent. Emails already sent stay sent. You can press Start again later.`}><Square className="h-3.5 w-3.5" />Stop</ActionButton>}
        {b.stuck > 0 && <ActionButton action={act} fields={{ op: "unstick", key: b.key }} className="btn btn-sm"><Wrench className="h-3.5 w-3.5" />Fix stuck ({n(b.stuck)})</ActionButton>}
        {b.stopped > 0 && !b.active && <ActionButton action={act} fields={{ op: "start", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Start again ({n(b.stopped)})</ActionButton>}
        {b.retryable > 0 && <ActionButton action={act} fields={{ op: "resend", key: b.key }} confirm={`Send ${n(b.retryable)} failed emails again?`}><RotateCw className="h-3.5 w-3.5" />Resend failed ({n(b.retryable)})</ActionButton>}
        <button type="button" onClick={onToggle} aria-expanded={open} className="btn btn-sm ml-auto"><Users className="h-3.5 w-3.5" />{open ? "Close queue" : "Open queue: every student"}</button>
      </div>
      {open && view && <Queue b={b} view={view} feed={feed} setView={setView} act={act} />}
    </div>
  );
}

const TABS: [Tab, string, (b: Batch) => number][] = [["next", "Waiting", (b) => b.pending], ["hold", "On hold", (b) => b.paused], ["sent", "Delivered", (b) => b.sent], ["failed", "Failed", (b) => b.failed], ["skipped", "Not sent", (b) => b.skipped]];

/** Every email of one batch, one tab at a time, searchable and paged. Each waiting email can be held, released, cancelled or brought back on its own. */
function Queue({ b, view, feed, setView, act }: { b: Batch; view: View; feed: Feed | null; setView: Dispatch<SetStateAction<View | null>>; act: Act }) {
  const [draft, setDraft] = useState(view.q);
  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v && v.q !== draft.trim() ? { ...v, q: draft.trim(), page: 1 } : v)), 350);
    return () => clearTimeout(t);
  }, [draft, setView]);
  const ready = feed && feed.view.tab === view.tab && feed.view.q === view.q && feed.view.page === view.page;
  const pages = feed ? Math.max(1, Math.ceil(feed.total / feed.per)) : 1;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {TABS.map(([k, label, count]) => <button key={k} type="button" onClick={() => setView((v) => (v ? { ...v, tab: k, page: 1 } : v))} aria-pressed={view.tab === k} className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${view.tab === k ? "border-brand bg-brand/10 text-brand" : "border-line text-copy hover:bg-gray-50"}`}>{label} <span className="tabular-nums">{n(count(b))}</span></button>)}
        <label className="relative ml-auto block min-w-[200px] flex-1 sm:max-w-[280px]"><span className="sr-only">Search this list</span><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search name or email" className="input h-8 pl-8 text-[12.5px]" /></label>
      </div>
      {!feed ? <div className="flex items-center gap-2 py-4 text-[12.5px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading students…</div>
        : feed.rows.length === 0 ? <p className="rounded-xl border border-line py-6 text-center text-[12.5px] text-mute">{view.q ? "Nobody matches this search." : "Nobody in this list."}</p>
        : <ul className={`divide-y divide-line/70 rounded-xl border border-line transition-opacity ${ready ? "" : "opacity-60"}`} aria-live="polite">{feed.rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-[12.5px]"><Row x={x} tab={feed.view.tab} act={act} /></li>)}</ul>}
      {feed && feed.total > feed.per && (
        <div className="mt-2 flex items-center justify-between text-[12px] text-mute">
          <span>Page {view.page} of {n(pages)} · {n(feed.total)} emails</span>
          <span className="flex gap-1.5">
            <button type="button" disabled={view.page <= 1} onClick={() => setView((v) => (v ? { ...v, page: v.page - 1 } : v))} className="btn btn-sm"><ChevronLeft className="h-3.5 w-3.5" />Previous</button>
            <button type="button" disabled={view.page >= pages} onClick={() => setView((v) => (v ? { ...v, page: v.page + 1 } : v))} className="btn btn-sm">Next<ChevronRight className="h-3.5 w-3.5" /></button>
          </span>
        </div>
      )}
    </div>
  );
}

function Row({ x, tab, act }: { x: Person; tab: Tab; act: Act }) {
  const one = (op: string, label: string, I: typeof Clock, confirm?: string) => <ActionButton action={act} fields={{ op, id: x.id }} confirm={confirm} className="btn btn-sm h-7 px-2" title={label}><I className="h-3 w-3" />{label}</ActionButton>;
  const cancel = one("cancel_one", "Cancel", CircleX, `Do not send this email to ${x.email}? "Start again" on the batch brings it back.`);
  return (
    <>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink" title={x.email}>{x.name || x.email}</span>{x.name && <span className="block truncate text-[11px] text-mute">{x.email}</span>}</span>
      {tab === "next" && <>
        <span className={`chip ${x.stuck ? "bg-red-50 text-red-800" : x.status === "sending" ? "bg-sky-50 text-sky-800" : "bg-gray-100 text-copy"}`}>{x.stuck ? "Stuck" : x.status === "sending" ? "Sending now" : "Waiting"}</span>
        {x.status === "queued" && one("hold_one", "Hold", Pause)}
        {(x.status === "queued" || x.stuck) && cancel}
      </>}
      {tab === "hold" && <><span className="chip bg-amber-50 text-amber-800">On hold</span>{one("release_one", "Release", Play)}{cancel}</>}
      {tab === "sent" && <span className="shrink-0 text-[11px] tabular-nums text-mute">{clockOf(Date.parse(x.at))}</span>}
      {tab === "failed" && <><span className="max-w-[45%] truncate text-[11px] text-red-700" title={x.error ?? undefined}>{x.status === "bounced" ? "Bad address" : x.error ?? "Failed"}</span>{x.status === "failed" && one("resend_one", "Resend", RotateCw)}</>}
      {tab === "skipped" && <><span className="max-w-[45%] truncate text-[11px] text-mute" title={x.error ?? undefined}>{x.error ?? "Not sent"}</span>{x.error === "Stopped by you" && one("restore_one", "Send", Play)}</>}
    </>
  );
}
