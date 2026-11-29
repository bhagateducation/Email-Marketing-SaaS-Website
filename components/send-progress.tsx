"use client";
import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, Gauge, Loader2, MailX, Pause, Play, Power, Radio, RefreshCw, RotateCw, Search, Send, SkipForward, Square, TriangleAlert, Users, Wrench } from "lucide-react";
import { sendProgress, type Batch, type Feed, type Item, type Person, type Progress, type Tab, type View } from "@/app/actions/progress";
import { sendControl } from "@/app/actions/sendcontrol";
import { ActionButton, CountUp, reloadIfStale } from "@/components/client";
import { DeliveryRecovery } from "@/components/delivery-recovery";
import { deliveryUnknown } from "@/lib/bounce-parse";

type Act = React.ComponentProps<typeof ActionButton>["action"];
const n = (v: number) => v.toLocaleString("en-IN");
/** Going out right now: emails wait AND something was delivered in the last 5 minutes (or the batch is brand new). Only labels use this; controls show whenever emails wait. */
const isRunning = (b: Batch) => b.pending > 0 && (b.perMin > 0 || Date.now() - Date.parse(b.lastAt) < 3 * 60_000);
const dur = (min: number) => (min < 1 ? "under a minute" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.round(min / 1440)} days`);
// Times show in the business's own time zone (set from the workspace), like every other page, not the viewer's device zone.
let TZ: string | undefined;
const clockOf = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TZ });
const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const ago = (iso: string) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : hm(iso); };
/** One set of totals for every batch that still has emails waiting or on hold. */
const sum = (live: Batch[]) => live.reduce((a, b) => ({ done: a.done + b.sent + b.failed + b.skipped, total: a.total + b.total, failed: a.failed + b.failed, left: a.left + b.pending, queued: a.queued + b.pending - b.inflight, inflight: a.inflight + b.inflight, held: a.held + b.paused, stuck: a.stuck + b.stuck, eta: Math.max(a.eta, b.etaMin ?? 0), running: a.running || isRunning(b) }), { done: 0, total: 0, failed: 0, left: 0, queued: 0, inflight: 0, held: 0, stuck: 0, eta: 0, running: false });
const pctOf = (t: ReturnType<typeof sum>) => (t.total ? (t.left ? Math.min(99, Math.floor((t.done / t.total) * 100)) : Math.floor((t.done / t.total) * 100)) : 0); // never 100% while something still waits
/** How long the account-wide switch stays off. 0 = until switched on by hand. */
const durations = (): [string, number][] => {
  // Minutes until the next 9:00 AM in the business's zone.
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).split(":").map(Number);
  const toNine = ((9 * 60 - (h % 24) * 60 - m) % 1440 + 1440) % 1440 || 1440;
  return [["15 minutes", 15], ["1 hour", 60], ["3 hours", 180], ["Until 9 AM tomorrow", toNine], ["Until I switch it on", 0]];
};

/**
 * Live sending report. Polls every 2.5 s while emails wait, slowly when idle, and right after every button press.
 * compact = one thin strip on the email pages; full = the Live sending page with every control.
 */
export function SendProgress({ slug, compact = false, tz }: { slug: string; compact?: boolean; tz?: string }) {
  TZ = tz;
  const [p, setP] = useState<Progress | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const path = usePathname(), tab = useSearchParams().get("tab");
  // The thin strip belongs to the email pages only; elsewhere it is just noise. The live dashboard shows the full board, so no strip there.
  const here = !compact || (/\/(emails|campaigns|automations|email-automation|reports|appx-marketing)(\/|$)/.test(path) && !(/\/emails$/.test(path) && (!tab || tab === "live")));
  const viewRef = useRef<View | null>(null), nudge = useRef<() => void>(() => {});
  viewRef.current = view;
  useEffect(() => {
    if (!here) return;
    let stop = false, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      clearTimeout(t);
      setBusy(true);
      let next: Progress | null = null;
      // After a new deploy this open page still calls the old build: reload once onto the new one. Offline or signed out: try again later.
      try { next = await sendProgress(slug, viewRef.current ?? undefined); } catch (e) { if (reloadIfStale(e)) return; }
      if (stop) return;
      setBusy(false);
      if (next) { setP(next); setAt(Date.now()); }
      const sleeping = next && (!next.policy.allowed || next.halt);
      t = setTimeout(tick, sleeping && next ? Math.min(60000, Math.max(1000, next.policy.resumeAt ? Date.parse(next.policy.resumeAt) - Date.now() + 1000 : 60000)) : document.hidden ? 20000 : next?.batches.some((b) => b.active) ? 2500 : compact ? 15000 : 5000);
    };
    nudge.current = tick;
    tick();
    return () => { stop = true; clearTimeout(t); };
  }, [slug, here, compact]);
  useEffect(() => { if (view) nudge.current(); }, [view]);
  // Every button press re-reads the numbers at once, so the page never lags behind what was just done.
  const act: Act = useCallback(async (prev, fd) => { const r = await sendControl(slug, prev, fd); nudge.current(); return r; }, [slug]);

  if (!here) return null;
  if (!p) return compact ? null : <div className="card flex items-center gap-2 p-4 text-[13px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading live report…</div>;
  const live = p.batches.filter((b) => b.active); // waiting or on hold
  const t = sum(live), pct = pctOf(t);
  if (compact) return <Strip slug={slug} p={p} live={live} t={t} pct={pct} />;
  return <LiveBoard slug={slug} p={p} act={act} busy={busy} at={at} refresh={() => nudge.current()} view={view} setView={setView} />;
}

/** The whole Live sending page for one reading of the numbers. Kept apart from the polling so it renders the same from any data. */
export function LiveBoard({ slug, p, act, busy, at, refresh, view, setView }: { slug: string; p: Progress; act: Act; busy: boolean; at: number; refresh: () => void; view: View | null; setView: Dispatch<SetStateAction<View | null>> }) {
  const live = p.batches.filter((b) => b.active), t = sum(live), pct = pctOf(t);
  const slotFull = p.policy.reason === "quota", stalled = p.policy.allowed && p.engine != null && p.engine >= 3 && t.left > 0;
  const lastHour = p.minutes.ok.reduce((a, b) => a + b, 0), speed = p.minutes.ok.slice(-5).reduce((a, b) => a + b, 0) / 5;
  return (
    <div className="space-y-3">
      <MasterSwitch p={p} t={t} act={act} busy={busy} at={at} refresh={refresh} stalled={stalled} slotFull={slotFull} />
      {p.paused && <Banner tone="amber" icon={TriangleAlert}><b>The mail provider refused sending.</b> Emails wait and retry on their own after {hm(p.paused)}. The reason is under Not delivered; check your mailbox in Integrations → Email sending.</Banner>}
      {stalled && <Banner tone="red" icon={TriangleAlert}><b>The sending engine has not run for {p.engine} minutes.</b> Waiting emails cannot go out until it runs again. The cron job that opens <code>/api/cron</code> every minute keeps it running: check it in your hosting panel.</Banner>}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={Send} tone="text-sky-700" label="Sending now" v={n(t.inflight)} sub={t.running ? "going out" : t.left ? "waiting for a slot" : "idle"} />
        <Kpi icon={Clock} tone="text-indigo-700" label="In queue" v={n(t.queued)} sub={t.eta && t.left ? `about ${dur(t.eta)}` : "nothing waiting"} />
        <Kpi icon={Pause} tone="text-amber-700" label="On hold" v={n(t.held)} sub={p.halt ? "held by the switch" : "held by you"} />
        <Kpi icon={CircleCheck} tone="text-emerald-700" label="Delivered" v={n(lastHour)} sub="last 60 minutes" />
        <Kpi icon={MailX} tone="text-red-700" label="Not delivered" v={n(p.undelivered.total)} sub="last 7 days" />
        <Kpi icon={Gauge} tone="text-ink" label="Speed" v={`${speed < 10 ? speed.toFixed(1) : Math.round(speed)}/min`} sub={`${n(p.policy.used)} attempts today`} />
      </div>

      <Throughput ok={p.minutes.ok} bad={p.minutes.bad} />

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 space-y-3" aria-label="Campaigns and batches">
          <div className="flex items-center gap-2 px-0.5"><Radio className="h-4 w-4 text-ink" /><h2 className="text-[14px] font-semibold text-ink">By campaign</h2>{live.length > 0 && <span className="text-[12px] text-mute">{n(t.left)} waiting · {pct}% done</span>}</div>
          {p.batches.length === 0 && <div className="card p-6 text-center text-[13px] text-mute"><Radio className="mx-auto mb-2 h-6 w-6" />Nothing sent in the last hour. When a campaign or automation sends, it shows here with every student live.</div>}
          {p.batches.map((b) => {
            const open = view?.key === b.key;
            return <BatchCard key={b.key} slug={slug} b={b} act={act} slotFull={slotFull} halted={!!p.halt} open={open} view={open ? view : null} feed={open && p.feed?.view.key === b.key ? p.feed : null} setView={setView}
              onToggle={() => setView(open ? null : { key: b.key, tab: b.pending ? "next" : b.paused ? "hold" : "sent", q: "", page: 1 })} />;
          })}
        </section>
        <aside className="min-w-0 space-y-3">
          <ActivityCard rows={p.activity} />
          <Undelivered p={p} act={act} slug={slug} />
        </aside>
      </div>
    </div>
  );
}

/** The thin strip under the top bar on email pages: the switch when it is off, else the sending progress. */
function Strip({ slug, p, live, t, pct }: { slug: string; p: Progress; live: Batch[]; t: ReturnType<typeof sum>; pct: number }) {
  const href = `/${slug}/emails?tab=live`;
  if (p.halt) return (
    <Link href={href} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-[12.5px] ${p.halt.mode === "pause" ? "bg-amber-50 text-amber-950" : "bg-red-50 text-red-950"}`} aria-live="polite">
      {p.halt.mode === "pause" ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Square className="h-3.5 w-3.5 shrink-0" />}
      <span><b>All email sending is {p.halt.mode === "pause" ? "paused" : "stopped"}</b>{p.halt.until ? ` until ${hm(p.halt.until)}` : " until you switch it on"}{t.held ? ` · ${n(t.held)} emails on hold` : ""}</span>
      <span className="ml-auto font-semibold underline">Open Live sending</span>
    </Link>
  );
  if (!p.policy.allowed) return <Link href={`/${slug}/emails?tab=settings`} className="flex flex-wrap items-center gap-2 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-950" aria-live="polite"><Pause className="h-3.5 w-3.5" /><b>Email engine sleeping: {p.policy.reason === "quota" ? "daily quota reached" : "outside sending hours"}.</b><span>Resumes {hm(p.policy.resumeAt!)} automatically · {n(p.policy.used)} attempts today</span><span className="ml-auto underline">Email settings</span></Link>;
  if (!live.length) return null;
  const state = !t.left ? `${n(t.held)} on hold` : p.paused ? "mail provider paused sending" : p.engine != null && p.engine >= 3 ? "sending engine is not running" : t.running && t.eta ? `about ${dur(t.eta)} left` : "waiting for the next free slot";
  return (
    <Link href={href} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sky-50 px-3 py-1.5 text-[12.5px] text-sky-950" aria-live="polite">
      {!t.left ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />}
      <span><b>{!t.left ? "Sending paused:" : "Sending emails:"}</b> {n(t.done)} of {n(t.total)} done · {n(t.left)} waiting · {t.failed ? <b className="text-red-700">{n(t.failed)} rejected</b> : "0 rejected"} · {state}</span>
      <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-sky-200"><span className="block h-full rounded-full bg-sky-600 transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} /></span>
      <span className="font-semibold tabular-nums">{pct}%</span>
    </Link>
  );
}

function Banner({ tone, icon: I, children }: { tone: "amber" | "red"; icon: typeof Clock; children: ReactNode }) {
  return <div className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] ${tone === "red" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`} role="alert"><I className="mt-0.5 h-4 w-4 shrink-0" /><span>{children}</span></div>;
}

/** The account-wide switch: on, paused (for a set time or until switched on) or stopped. Also the hour's allowance, engine health and refresh. */
function MasterSwitch({ p, t, act, busy, at, refresh, stalled, slotFull }: { p: Progress; t: ReturnType<typeof sum>; act: Act; busy: boolean; at: number; refresh: () => void; stalled: boolean; slotFull: boolean }) {
  const h = p.halt, left = h?.until ? Math.max(0, Math.ceil((Date.parse(h.until) - Date.now()) / 60_000)) : null;
  const tone = !h ? (p.policy.allowed ? "border-emerald-200 bg-white" : "border-amber-300 bg-amber-50/50") : h.mode === "pause" ? "border-amber-300 bg-amber-50/50" : "border-red-300 bg-red-50/50";
  const dot = !h ? (!p.policy.allowed ? "bg-amber-500" : t.left && !stalled ? "bg-emerald-500 animate-pulse" : "bg-emerald-500") : h.mode === "pause" ? "bg-amber-500" : "bg-red-500";
  const title = !h ? (p.policy.allowed ? "Email sending is on" : "Email engine sleeping") : h.mode === "pause" ? "All email sending is paused" : "All email sending is stopped";
  const sub = !h ? (!p.policy.allowed ? `${p.policy.reason === "quota" ? "Daily quota reached" : "Outside sending hours"}. Waiting emails stay queued. Resumes ${hm(p.policy.resumeAt!)} automatically.` : t.left ? `${n(t.left)} emails waiting · ${n(t.done)} of ${n(t.total)} done in the current batches` : "Emails go out during the hours and daily quota you choose in Email settings.")
    : `${h.mode === "pause" ? "Every email to students waits here, nothing is lost." : "Waiting emails were cancelled; new ones are cancelled too."} ${h.until ? `Switches back on at ${hm(h.until)} (in ${dur(left ?? 0)}).` : "Stays off until you switch it on."} Since ${hm(h.at)}.`;
  return (
    <div className={`rounded-2xl border p-4 ${tone}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${dot}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold text-ink">{title}</h2>
          <p className="mt-0.5 text-[12.5px] text-copy">{sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {h ? (
            <>
              <ActionButton action={act} fields={{ op: "halt_resume" }} className="btn-primary"><Power className="h-3.5 w-3.5" />Switch sending on</ActionButton>
              {h.mode === "pause" && <SwitchMenu act={act} op="halt_stop" label="Stop instead" icon={Square} danger confirm="Cancel every email that is on hold? Emails already sent stay sent." />}
            </>
          ) : (
            <>
              <SwitchMenu act={act} op="halt_pause" label="Pause all sending" icon={Pause} />
              <SwitchMenu act={act} op="halt_stop" label="Stop all sending" icon={Square} danger confirm="Stop all sending? Every waiting email is cancelled, and new ones too until you switch sending on. Emails already sent stay sent." />
            </>
          )}
        </div>
      </div>
      {live(t) && <div className="mt-3 flex items-center gap-2"><span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${h ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pctOf(t)}%` }} /></span><b className="w-10 text-right text-[12.5px] tabular-nums text-ink">{pctOf(t)}%</b></div>}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line/70 pt-2.5 text-[12px] text-copy">
        <span>Today <b className="tabular-nums text-ink">{n(p.policy.used)}</b> / {p.policy.limit ? n(p.policy.limit) : "Unlimited"}{slotFull ? " · daily quota reached" : ""}</span>
        <span>Engine <b className={stalled ? "text-red-700" : "text-ink"}>{!p.policy.allowed ? "sleeping" : p.engine == null ? "not seen yet" : p.engine < 2 ? "running" : `last ran ${p.engine} min ago`}</b></span>
        {t.stuck > 0 && <ActionButton action={act} fields={{ op: "unstick", key: "all" }} className="btn btn-sm"><Wrench className="h-3.5 w-3.5" />Fix {n(t.stuck)} stuck</ActionButton>}
        {!h && t.queued > 0 && <ActionButton action={act} fields={{ op: "pause", key: "all" }} className="btn btn-sm" title="Hold only the emails waiting now; new ones still go"><Pause className="h-3.5 w-3.5" />Hold waiting ({n(t.queued)})</ActionButton>}
        {!h && t.held > 0 && <ActionButton action={act} fields={{ op: "resume", key: "all" }} className="btn btn-sm"><Play className="h-3.5 w-3.5" />Release held ({n(t.held)})</ActionButton>}
        <span className="ml-auto flex items-center gap-2"><span className="tabular-nums text-mute">{at ? `Live · updated ${clockOf(at)}` : ""}</span><button type="button" onClick={refresh} className="btn btn-sm" disabled={busy}><RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />Refresh</button></span>
      </div>
    </div>
  );
}
const live = (t: ReturnType<typeof sum>) => t.left + t.held > 0;

/** "Pause all sending ▾": pick for how long. */
function SwitchMenu({ act, op, label, icon: I, danger, confirm }: { act: Act; op: string; label: string; icon: typeof Clock; danger?: boolean; confirm?: string }) {
  return (
    <details className="group relative">
      <summary className={`btn cursor-pointer list-none [&::-webkit-details-marker]:hidden ${danger ? "btn-danger" : ""}`}><I className="h-3.5 w-3.5" />{label}<ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /></summary>
      <div className="absolute right-0 z-30 mt-1.5 w-60 rounded-xl border border-line bg-white p-1.5 shadow-lg [&_form]:flex [&_form]:w-full"
        onClick={(e) => { if ((e.target as HTMLElement).closest("button")) e.currentTarget.closest("details")?.removeAttribute("open"); }}>
        <div className="px-2 pb-1 pt-0.5 text-[11.5px] font-semibold text-mute">For how long?</div>
        {durations().map(([l, m]) => <ActionButton key={l} action={act} fields={{ op, minutes: m }} confirm={confirm} className="btn btn-sm w-full justify-start border-transparent">{l}</ActionButton>)}
      </div>
    </details>
  );
}

function Kpi({ icon: I, label, v, tone, sub }: { icon: typeof Clock; label: string; v: string; tone: string; sub: string }) {
  return (
    <div className="card p-3">
      <div className={`flex items-center gap-1.5 text-[12px] font-semibold ${tone}`}><I className="h-3.5 w-3.5" strokeWidth={2.3} />{label}</div>
      <div className="mt-1 text-[22px] font-bold leading-tight tabular-nums text-ink"><CountUp value={v} /></div>
      <div className="truncate text-[11.5px] text-mute">{sub}</div>
    </div>
  );
}

/** Delivered (green) and failed (red) per minute, the last 60 minutes. */
function Throughput({ ok, bad }: { ok: number[]; bad: number[] }) {
  const top = Math.max(1, ...ok.map((v, i) => v + bad[i]));
  const total = ok.reduce((a, b) => a + b, 0), fails = bad.reduce((a, b) => a + b, 0);
  return (
    <div className="card p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2"><Activity className="h-4 w-4 text-ink" /><h2 className="text-[14px] font-semibold text-ink">Last 60 minutes</h2>
        <span className="text-[12px] text-mute">{n(total)} delivered · {n(fails)} not delivered</span>
        <span className="ml-auto flex items-center gap-3 text-[11.5px] text-mute"><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-emerald-500" />Delivered</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-red-500" />Not delivered</span></span>
      </div>
      <div className="flex h-20 items-end gap-[2px]" role="img" aria-label={`${total} delivered and ${fails} not delivered in the last 60 minutes`}>
        {ok.map((v, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${60 - i} min ago: ${v} delivered${bad[i] ? `, ${bad[i]} not delivered` : ""}`}>
            {bad[i] > 0 && <span className="block rounded-t-[2px] bg-red-500 transition-[height] duration-500" style={{ height: `${(bad[i] / top) * 100}%` }} />}
            <span className={`block bg-emerald-500 transition-[height] duration-500 ${bad[i] ? "" : "rounded-t-[2px]"}`} style={{ height: v ? `${(v / top) * 100}%` : "2px", opacity: v ? 1 : 0.18 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-mute"><span>60 min ago</span><span>30 min</span><span>now</span></div>
    </div>
  );
}

const ICON: Record<string, [typeof Clock, string]> = { sent: [CircleCheck, "text-emerald-600"], failed: [CircleX, "text-red-600"], bounced: [MailX, "text-red-600"], sending: [Loader2, "text-sky-600 animate-spin"] };

function ActivityCard({ rows }: { rows: Item[] }) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden /><h2 className="text-[13.5px] font-semibold text-ink">Live activity</h2><span className="ml-auto text-[11.5px] text-mute">last 2 hours</span></div>
      {rows.length === 0 ? <p className="px-3.5 py-5 text-center text-[12.5px] text-mute">Nothing went out in the last 2 hours.</p> : (
        <ul className="max-h-[360px] divide-y divide-line/70 overflow-y-auto" aria-live="polite">
          {rows.map((x) => {
            const [I, c] = x.stuck ? [TriangleAlert, "text-red-600"] as const : ICON[x.status] ?? [Clock, "text-mute"];
            return (
              <li key={x.id} className="flex items-start gap-2 px-3.5 py-2 text-[12.5px]">
                <I className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${c}`} strokeWidth={2.4} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink" title={x.email}>{x.name || x.email}</span><span className="block truncate text-[11px] text-mute">{x.status === "sent" ? "Delivered" : x.status === "sending" ? (x.stuck ? "Stuck while sending" : "Sending now") : "Not delivered"} · {x.from}</span></span>
                <span className="shrink-0 text-[11px] tabular-nums text-mute">{ago(x.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Emails that did not reach the student in the last 7 days, with the reason and Resend. Replaces the "could not be delivered" notices in your inbox. */
function Undelivered({ p, act, slug }: { p: Progress; act: Act; slug: string }) {
  const u = p.undelivered;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5"><MailX className="h-4 w-4 text-red-600" /><h2 className="text-[13.5px] font-semibold text-ink">Not delivered</h2><span className="text-[11.5px] text-mute">{n(u.total)} · 7 days</span>
        {u.retry > 0 && <span className="ml-auto"><ActionButton action={act} fields={{ op: "resend", key: "all" }} className="btn-primary btn-sm" confirm={`Retry ${n(u.retry)} eligible emails?`}><RotateCw className="h-3.5 w-3.5" />Retry ({n(u.retry)})</ActionButton></span>}
        {u.total > 0 && <ActionButton action={act} fields={{ op: "review_all" }} className="btn btn-sm" confirm="Mark these failures reviewed? Their history stays in the Email log and bounced addresses stay suppressed.">Mark all reviewed</ActionButton>}
      </div>
      {u.total > 0 && <p className="border-b border-line/70 px-3.5 py-2 text-[12px] text-copy">Verify the address with the contact, then correct it and resend. Mark handled errors reviewed to clear this list. Delivery history stays in the Email log.</p>}
      {p.reasons.length > 0 && <ul className="space-y-0.5 border-b border-line/70 bg-red-50/40 px-3.5 py-2 text-[11.5px]">{p.reasons.map((r) => <li key={r.error} className="flex gap-2"><b className="tabular-nums text-red-800">{n(r.n)}</b><span className="min-w-0 truncate text-copy" title={r.error}>{r.error}</span></li>)}</ul>}
      {u.rows.length === 0 ? <p className="px-3.5 py-5 text-center text-[12.5px] text-mute">No unreviewed delivery failures in the last 7 days.</p> : (
        <ul className="max-h-[420px] divide-y divide-line/70 overflow-y-auto">
          {u.rows.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2 text-[12.5px]">
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink" title={x.email}>{x.name || x.email}</span><span className="block truncate text-[11px] text-mute">{x.email}</span><span className="block truncate text-[11px] text-red-700" title={x.error ?? undefined}>{x.status === "bounced" ? "Recipient address rejected" : x.error ?? "Failed"}</span><span className="block truncate text-[11px] text-mute">{x.from} · {ago(x.at)}</span></span>
              <DeliveryRecovery action={act} id={x.id} email={x.email} retryable={x.retryable} canCorrect={u.canCorrect} uncertain={deliveryUnknown(x.error)} />
            </li>
          ))}
        </ul>
      )}
      {u.total > u.rows.length && <div className="border-t border-line/70 px-3.5 py-2 text-[12px]"><Link href={`/${slug}/emails?tab=log&status=failed&range=7`} className="font-semibold text-brand hover:underline">See all {n(u.total)} in the Email log</Link></div>}
    </div>
  );
}

function Tile({ icon: I, label, v, tone, sub }: { icon: typeof Clock; label: string; v: string; tone: string; sub?: string }) {
  return <div className="rounded-xl bg-gray-50 p-2.5"><div className={`flex items-center gap-1 text-[11.5px] ${tone}`}><I className="h-3.5 w-3.5" strokeWidth={2.2} />{label}</div><div className="text-[17px] font-bold tabular-nums text-ink"><CountUp value={v} /></div>{sub && <div className="text-[11px] text-mute">{sub}</div>}</div>;
}

function BatchCard({ slug, b, act, slotFull, halted, open, view, feed, setView, onToggle }: { slug: string; b: Batch; act: Act; slotFull: boolean; halted: boolean; open: boolean; view: View | null; feed: Feed | null; setView: Dispatch<SetStateAction<View | null>>; onToggle: () => void }) {
  const done = b.sent + b.failed + b.skipped, pct = b.total ? Math.round((done / b.total) * 100) : 0;
  const kind = b.kind === "campaign" ? "Campaign" : b.wid ? "Automation" : b.kind === "auto" ? "Automatic" : "Single";
  const held = b.paused > 0 && b.pending === 0, running = isRunning(b) && !slotFull && !halted, queued = b.pending - b.inflight;
  const chip = held ? ["bg-amber-50 text-amber-800", <><Pause className="h-3 w-3" />{halted ? "Held by the switch" : "On hold"}</>] as const
    : running ? ["bg-sky-50 text-sky-800", <><Loader2 className="h-3 w-3 animate-spin" />Sending</>] as const
    : b.active ? ["bg-gray-100 text-copy", <><Clock className="h-3 w-3" />{slotFull ? "Hourly limit reached" : "Waiting for next slot"}</>] as const
    : ["bg-emerald-50 text-emerald-800", <><CircleCheck className="h-3 w-3" />Finished</>] as const;
  return (
    <div className={`card p-3.5 ${running ? "ring-1 ring-sky-200" : ""}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {b.wid ? <Link href={`/${slug}/automations/${b.wid}`} className="min-w-0 truncate text-[14px] font-semibold text-ink hover:text-brand" title="Open this automation">{b.name}</Link> : <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{b.name}</span>}
        <span className="chip bg-gray-100 text-copy">{kind}</span>
        <span className={`chip ${chip[0]}`}>{chip[1]}</span>
        {b.stuck > 0 && <span className="chip bg-red-50 text-red-800"><TriangleAlert className="h-3 w-3" />{n(b.stuck)} stuck</span>}
        <span className="ml-auto text-[12px] text-mute">Started {new Date(b.startedAt).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <div className="mb-1 flex items-center gap-2">
        {/* Delivered, not delivered and not sent side by side, so a few failures show as a sliver instead of colouring the whole bar */}
        <span className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${n(b.sent)} delivered, ${n(b.failed)} not delivered, ${n(b.skipped)} not sent of ${n(b.total)}`}>
          {([[b.sent, "bg-emerald-600"], [b.failed, "bg-red-500"], [b.skipped, "bg-gray-400"]] as const).map(([v, c]) => <span key={c} className={`block h-full transition-[width] duration-700 ease-out ${c}`} style={{ width: `${b.total ? (v / b.total) * 100 : 0}%` }} />)}
        </span><b className="w-10 text-right text-[13px] tabular-nums text-ink">{pct}%</b>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile icon={CircleCheck} label="Delivered" v={n(b.sent)} tone="text-emerald-700" />
        <Tile icon={Clock} label="In queue" v={n(queued)} tone="text-sky-700" sub={b.inflight ? `${n(b.inflight)} sending now` : undefined} />
        <Tile icon={Pause} label="On hold" v={n(b.paused)} tone="text-amber-700" />
        <Tile icon={CircleX} label="Not delivered" v={n(b.failed)} tone="text-red-700" />
        <Tile icon={SkipForward} label="Not sent" v={n(b.skipped)} tone="text-mute" sub={b.stopped ? `${n(b.stopped)} stopped by you` : undefined} />
        <Tile icon={Gauge} label={b.active ? "Time left" : "Took"} v={held ? "On hold" : b.active ? (b.etaMin == null ? "—" : dur(b.etaMin)) : dur(Math.max(1, Math.round((Date.parse(b.lastAt) - Date.parse(b.startedAt)) / 60_000)))} tone="text-ink" />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {!halted && queued > 0 && <ActionButton action={act} fields={{ op: "pause", key: b.key }}><Pause className="h-3.5 w-3.5" />Pause</ActionButton>}
        {!halted && b.paused > 0 && <ActionButton action={act} fields={{ op: "resume", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Resume</ActionButton>}
        {b.active && <ActionButton action={act} fields={{ op: "stop", key: b.key }} className="btn btn-sm btn-danger" confirm={`Stop "${b.name}"? ${n(b.pending + b.paused)} waiting emails will not be sent. Emails already sent stay sent. You can press Start again later.`}><Square className="h-3.5 w-3.5" />Stop</ActionButton>}
        {b.stuck > 0 && <ActionButton action={act} fields={{ op: "unstick", key: b.key }} className="btn btn-sm"><Wrench className="h-3.5 w-3.5" />Fix stuck ({n(b.stuck)})</ActionButton>}
        {!halted && b.stopped > 0 && !b.active && <ActionButton action={act} fields={{ op: "start", key: b.key }} className="btn-primary btn-sm"><Play className="h-3.5 w-3.5" />Start again ({n(b.stopped)})</ActionButton>}
        {b.retryable > 0 && <ActionButton action={act} fields={{ op: "resend", key: b.key }} confirm={`Send ${n(b.retryable)} failed emails again?`}><RotateCw className="h-3.5 w-3.5" />Resend failed ({n(b.retryable)})</ActionButton>}
        <button type="button" onClick={onToggle} aria-expanded={open} className="btn btn-sm ml-auto"><Users className="h-3.5 w-3.5" />{open ? "Close" : "Every student"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} /></button>
      </div>
      {open && view && <Queue b={b} view={view} feed={feed} setView={setView} act={act} halted={halted} />}
    </div>
  );
}

const TABS: [Tab, string, (b: Batch) => number][] = [["next", "In queue", (b) => b.pending], ["hold", "On hold", (b) => b.paused], ["sent", "Delivered", (b) => b.sent], ["failed", "Not delivered", (b) => b.failed], ["skipped", "Not sent", (b) => b.skipped]];

/** Every email of one batch, one tab at a time, searchable and paged. Each email can be held, released, cancelled or brought back on its own. */
function Queue({ b, view, feed, setView, act, halted }: { b: Batch; view: View; feed: Feed | null; setView: Dispatch<SetStateAction<View | null>>; act: Act; halted: boolean }) {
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
        {TABS.map(([k, label, count]) => <button key={k} type="button" onClick={() => setView((v) => (v ? { ...v, tab: k, page: 1 } : v))} aria-pressed={view.tab === k} className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-colors ${view.tab === k ? "border-brand bg-brand/10 text-brand" : "border-line text-copy hover:bg-gray-50"}`}>{label} <span className="tabular-nums">{n(count(b))}</span></button>)}
        <label className="relative ml-auto block min-w-[200px] flex-1 sm:max-w-[280px]"><span className="sr-only">Search this list</span><Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" /><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search name or email" className="input h-8 pl-8 text-[12.5px]" /></label>
      </div>
      {!feed ? <div className="flex items-center gap-2 py-4 text-[12.5px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading students…</div>
        : feed.rows.length === 0 ? <p className="rounded-xl border border-line py-6 text-center text-[12.5px] text-mute">{view.q ? "Nobody matches this search." : "Nobody in this list."}</p>
        : <ul className={`divide-y divide-line/70 rounded-xl border border-line transition-opacity ${ready ? "" : "opacity-60"}`} aria-live="polite">{feed.rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-[12.5px]"><Row x={x} tab={feed.view.tab} act={act} halted={halted} /></li>)}</ul>}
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

function Row({ x, tab, act, halted }: { x: Person; tab: Tab; act: Act; halted: boolean }) {
  const one = (op: string, label: string, I: typeof Clock, confirm?: string) => <ActionButton action={act} fields={{ op, id: x.id }} confirm={confirm} className="btn btn-sm h-7 px-2" title={label}><I className="h-3 w-3" />{label}</ActionButton>;
  const cancel = one("cancel_one", "Cancel", CircleX, `Do not send this email to ${x.email}? "Start again" on the batch brings it back.`);
  return (
    <>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink" title={x.email}>{x.name || x.email}</span>{x.name && <span className="block truncate text-[11px] text-mute">{x.email}</span>}</span>
      {tab === "next" && <>
        <span className={`chip ${x.stuck ? "bg-red-50 text-red-800" : x.status === "sending" ? "bg-sky-50 text-sky-800" : "bg-gray-100 text-copy"}`}>{x.stuck ? "Stuck" : x.status === "sending" ? "Sending now" : "In queue"}</span>
        {x.status === "queued" && one("hold_one", "Hold", Pause)}
        {(x.status === "queued" || x.stuck) && cancel}
      </>}
      {tab === "hold" && <><span className="chip bg-amber-50 text-amber-800">On hold</span>{!halted && one("release_one", "Release", Play)}{cancel}</>}
      {tab === "sent" && <span className="shrink-0 text-[11px] tabular-nums text-mute">{clockOf(Date.parse(x.at))}</span>}
      {tab === "failed" && <><span className="max-w-[45%] truncate text-[11px] text-red-700" title={x.error ?? undefined}>{x.status === "bounced" ? "Recipient address rejected" : x.error ?? "Failed"}</span>{x.retryable && one("resend_one", "Retry", RotateCw)}</>}
      {tab === "skipped" && <><span className="max-w-[45%] truncate text-[11px] text-mute" title={x.error ?? undefined}>{x.error ?? "Not sent"}</span>{x.error === "Stopped by you" && !halted && one("restore_one", "Send", Play)}</>}
    </>
  );
}
