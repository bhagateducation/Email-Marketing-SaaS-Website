"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "@/components/panel-link";
import { useLinkStatus } from "next/link";
import { publicPathname } from "@/lib/paths";
import { headIcon, toneOf } from "./icons";
import { CalendarRange, CircleX, Info, ChevronDown, CircleAlert, Copy, Download, Loader2, MoreVertical, SlidersHorizontal, X, Sun, Moon, Monitor, Eye, EyeOff } from "@/components/ico";
import { ScopeField, useScope } from "@/components/scope-picker";
import { Tick } from "@/components/tick";
import { Sidebar } from "@/components/shell/sidebar";
import { QuickJump } from "./shell/quick-jump";
import { Topbar } from "@/components/shell/topbar";
import { TopProgress, NAV_START } from "@/components/shell/progress";
import { MobileBar } from "@/components/shell/mobile";
import { NavList, useActiveItem, type ShellGroup, type ShellItem } from "@/components/shell/nav-list";

export type Result = { ok?: string; error?: string } | undefined;
type Action = (prev: Result, fd: FormData) => Promise<Result>;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Notice({ r }: { r: Result }) {
  if (!r?.ok && !r?.error) return null;
  return (
    <p role={r.error ? "alert" : "status"} className={cx("flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px]", r.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
      {r.error ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Tick className="mt-px h-4 w-4" />}
      <span className="min-w-0 break-words">{r.error ?? r.ok}</span>
    </p>
  );
}

const Pending = createContext(false);

export function Submit({ children, className = "btn-primary", confirm, name, value }: { children: ReactNode; className?: string; confirm?: string; name?: string; value?: string }) {
  const ctxPending = useContext(Pending);
  const pending = useFormStatus().pending || ctxPending;
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={className} onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

/** Form bound to a server action: shows the returned message, disables while pending, optionally resets on success.
 *  Submitted through onSubmit (not the action prop) so React does not wipe what the user typed when the server says no. */
export function ActionForm({ action, children, className, reset, onOk }: { action: Action; children: ReactNode; className?: string; reset?: boolean; onOk?: () => void }) {
  const [state, run, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) { if (reset) ref.current?.reset(); onOk?.(); }
    toast(state);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(fd));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      <Notice r={state} />
    </form>
  );
}

/** One-button action (delete, pause, approve...). Hidden fields carry the ids. */
export function ActionButton({ action, fields = {}, children, className = "btn btn-sm", confirm, title }: { action: Action; fields?: Record<string, string | number>; children: ReactNode; className?: string; confirm?: string; title?: string }) {
  const [state, run] = useActionState(action, undefined);
  useEffect(() => toast(state), [state]);
  return (
    <form action={run} className="inline-flex items-center gap-1.5" title={title}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit className={className} confirm={confirm}>{children}</Submit>
      {state?.error && <span role="alert" className="max-w-[220px] text-[11.5px] text-red-700">{state.error}</span>}
    </form>
  );
}

/** An on/off switch that saves by itself when flipped. The action gets the fields plus on=1 or on=0; if it fails the switch goes back and the reason is shown. */
export function SwitchToggle({ action, fields, on, label, confirmOn, confirmOff }: { action: Action; fields: Record<string, string | number>; on: boolean; label: string; confirmOn?: string; confirmOff?: string }) {
  const [checked, setChecked] = useState(on);
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => setChecked(on), [on]);
  const flip = () => {
    const next = !checked;
    if (next && confirmOn && !window.confirm(confirmOn)) return;
    if (!next && confirmOff && !window.confirm(confirmOff)) return;
    setChecked(next);
    start(async () => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.set(k, String(v));
      fd.set("on", next ? "1" : "0");
      const r = await action(undefined, fd);
      toast(r);
      if (r?.error) setChecked(!next);
      router.refresh(); // turning one on can switch silent ones off, so the whole list is re-read
    });
  };
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} disabled={pending} onClick={flip}
      className={cx("relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors disabled:opacity-60", checked ? "bg-emerald-500" : "bg-gray-300")}>
      <span className={cx("absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
    </button>
  );
}

/** Popup form: centred on the screen on desktop, a bottom sheet on phones. Always left-aligned, wherever its button sits. */
function ModalIcon({ title }: { title: string }) {
  const I = headIcon(title);
  return <span className={cx("flex h-7 w-7 items-center justify-center rounded-lg", toneOf(title))}><I className="h-4 w-4" aria-hidden /></span>;
}

/** While a dialog or sheet is open it takes one history entry, so the phone's Back button closes it instead of leaving the page. */
function useBackClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const id = Math.random().toString(36).slice(2);
    const openedAt = location.href;
    history.pushState({ ...(history.state ?? {}), bk: id }, "");
    let popped = false;
    const on = () => { popped = true; close(); };
    addEventListener("popstate", on);
    return () => { removeEventListener("popstate", on); if (!popped && history.state?.bk === id && location.href === openedAt) history.back(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

export function Modal({ label, title, children, className = "btn btn-sm", wide, autoOpen, triggerLabel, resetOnClose }: {
  label: ReactNode; title: string; children: ReactNode; className?: string; wide?: boolean | "xl"; autoOpen?: boolean;
  triggerLabel?: string; resetOnClose?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // A table with 50 Edit buttons should not render 50 hidden dialogs, headers and icons.
  // Preserve longer drafts by default. Quick editors opt in to a fresh copy on each open.
  const [built, setBuilt] = useState(false), [shown, setShown] = useState(false);
  useBackClose(shown, () => ref.current?.close());
  const open = () => { setBuilt(true); setShown(true); };
  useEffect(() => { if (autoOpen) open(); }, [autoOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- a link like ?new=1 opens the form
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!shown || !dialog || dialog.open) return;
    dialog.showModal();
    // On touch devices leave the keyboard closed until the user picks a field.
    if (resetOnClose && matchMedia("(pointer: fine)").matches) {
      dialog.querySelector<HTMLInputElement>("input:not([type=hidden]):not(:disabled):not([readonly])")?.focus();
    }
  }, [shown, resetOnClose]);
  // Keep the dialog outside the table. Reordering rows after a save can otherwise detach
  // the dialog from the top layer, and resizing columns would also affect the form.
  return (
    <>
      <button type="button" className={className} title={triggerLabel} aria-label={triggerLabel} aria-haspopup="dialog" aria-expanded={shown} onClick={open}>{label}</button>
      {built && createPortal(<dialog ref={ref} onClose={() => {
        if (ref.current?.open) return;
        setShown(false);
        if (resetOnClose) setBuilt(false);
      }} onClick={(e) => {
        e.stopPropagation(); // A tap in the editor must not select the underlying table row.
        if (e.target === ref.current) ref.current.close();
      }}
        className={cx("panel-modal m-auto w-[calc(100vw-24px)] min-w-0 rounded-[18px] border border-line bg-surface p-0 text-left text-[13px] font-normal whitespace-normal text-copy shadow-pop", wide === "xl" ? "max-w-6xl" : wide ? "max-w-2xl" : "max-w-md")} aria-label={title}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="flex min-w-0 items-center gap-2 break-words text-[15px] font-semibold text-ink"><ModalIcon title={title} /><span className="min-w-0">{title}</span></h2>
          <button type="button" className="grid size-9 shrink-0 place-items-center rounded-lg text-mute hover:bg-page hover:text-ink" aria-label="Close" onClick={() => ref.current?.close()}><X className="size-[18px]" aria-hidden /></button>
        </div>
        <div className="max-h-[min(80dvh,calc(100dvh-96px),720px)] overflow-y-auto overscroll-contain p-4">{children}</div>
      </dialog>, document.body)}
    </>
  );
}

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-sm" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? <Tick className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : label}
    </button>
  );
}

/**
 * A secret the page never holds: dots until someone presses Show or Copy, then it is fetched once from the server
 * (permission-checked and logged) and hidden again after 30 seconds. `reveal` is a bound server action.
 */
export function SecretField({ reveal, label = "Copy", hint = "Hidden for safety" }: { reveal: () => Promise<{ value?: string; error?: string }>; label?: string; hint?: string }) {
  const [value, setValue] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const get = async () => {
    if (value) return value;
    setBusy(true);
    try {
      const r = await reveal();
      if (r.error || !r.value) { toast({ error: r.error ?? "Could not load the secret." }); return ""; }
      return r.value;
    } finally { setBusy(false); }
  };
  const hideLater = (v: string) => { setValue(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setValue(""), 30_000); };
  return (
    <div className="secret-field" data-shown={value ? "" : undefined}>
      <code className="min-w-0 flex-1 break-all text-[11.5px]" aria-live="polite">{value || <span className="tracking-[.25em] text-mute" aria-label={hint}>••••••••••••••••</span>}</code>
      <span className="flex shrink-0 gap-1">
        <button type="button" className="btn btn-sm" aria-pressed={!!value} disabled={busy} onClick={async () => { if (value) { setValue(""); return; } const v = await get(); if (v) hideLater(v); }}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : value ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{value ? "Hide" : "Show"}
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={async () => { const v = await get(); if (!v) return; await navigator.clipboard.writeText(v); setDone(true); setTimeout(() => setDone(false), 1500); }}>
          {done ? <Tick className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : label}
        </button>
      </span>
    </div>
  );
}

/** Shows a server action's result as a toast. Every ActionForm and ActionButton calls it. */
/** After a new version goes live, a tab still running the old one asks for code that no longer exists
 *  (old server action ids, deleted script chunks). Reload once onto the new version instead of failing.
 *  Returns true when it is reloading. A short guard stops a reload loop if the error is something else. */
export function reloadIfStale(e: unknown) {
  const m = String((e as Error)?.message ?? e ?? "") + String((e as Error)?.name ?? "");
  if (!/Server Action|older or newer deployment|ChunkLoadError|Loading chunk|dynamically imported module|Failed to fetch RSC/i.test(m)) return false;
  try {
    const last = Number(sessionStorage.getItem("stale_reload") || 0);
    if (Date.now() - last < 20_000) return false;
    sessionStorage.setItem("stale_reload", String(Date.now()));
  } catch { /* storage blocked: still reload */ }
  location.reload();
  return true;
}

export function toast(r: Result) {
  if (typeof window !== "undefined" && (r?.ok || r?.error)) window.dispatchEvent(new CustomEvent("app:toast", { detail: r }));
}
/** Status messages: a green tick when something is done, red when it failed. Bottom right on desktop, above the tab bar on phones. */
export function Toaster() {
  const [items, setItems] = useState<{ id: number; ok?: string; error?: string }[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const r = (e as CustomEvent<Result>).detail, id = ++n;
      setItems((x) => [...x.slice(-3), { id, ...r }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), r?.error ? 6000 : 3200);
    };
    const err = (e: PromiseRejectionEvent) => { if (!reloadIfStale(e.reason)) on(new CustomEvent("app:toast", { detail: { error: "Something went wrong. Please try again." } })); };
    window.addEventListener("app:toast", on); window.addEventListener("unhandledrejection", err);
    return () => { window.removeEventListener("app:toast", on); window.removeEventListener("unhandledrejection", err); };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[76px] z-[70] flex flex-col items-end gap-2 sm:left-auto sm:right-4 sm:w-[360px] lg:bottom-4" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} role={t.error ? "alert" : "status"} className="toast-in pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl border border-line bg-white px-3.5 py-3 text-[13px] text-ink shadow-xl">
          {t.error ? <CircleX className="h-5 w-5 shrink-0 text-red-500" /> : <Tick className="h-5 w-5" />}
          <span className="min-w-0 flex-1 break-words">{t.error ?? t.ok}</span>
          <button type="button" aria-label="Dismiss" className="rounded p-0.5 text-mute hover:bg-gray-100" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

/** "i" button that explains a feature: what it does and how to use it. Opens as a small card, or a bottom sheet on phones. */
export function InfoTip({ title, children }: { title: string; children: ReactNode }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const open = !!at, setOpen = (v: boolean) => (v ? place() : setAt(null));
  const box = useRef<HTMLSpanElement>(null), pop = useRef<HTMLSpanElement>(null);
  // Opens right under its "i" button (or above it when there is no room), drawn on top of everything.
  const place = (h = 260) => {
    const r = box.current!.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
    const left = Math.min(Math.max(12, r.left - 8), innerWidth - w - 12);
    const below = innerHeight - r.bottom - 20, above = r.top - 20;
    const top = h > below && above > below ? Math.max(12, r.top - 8 - h) : Math.min(r.bottom + 8, Math.max(12, innerHeight - h - 12));
    setAt((o) => (o && o.left === left && o.top === top ? o : { left, top }));
  };
  // After it is drawn, place it again with its real height so it never runs off the screen.
  useLayoutEffect(() => { if (at && pop.current) place(pop.current.offsetHeight); }, [!!at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false); };
    const off = () => setAt(null);
    const scrolled = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setAt(null); }; // the "i" moved away under it
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close); addEventListener("resize", off); addEventListener("scroll", scrolled, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); removeEventListener("resize", off); removeEventListener("scroll", scrolled, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={box} className="relative inline-flex align-middle">
      <button type="button" aria-label={`How ${title} works`} aria-expanded={open} onClick={() => setOpen(!open)}
        className={cx("flex h-5 w-5 items-center justify-center rounded-full border transition", open ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand hover:text-brand")}><Info className="h-3 w-3" strokeWidth={2.5} /></button>
      {at && createPortal(
        <span ref={pop} role="dialog" aria-label={title} style={{ left: at.left, top: at.top }} className="info-pop pop-in z-[80] rounded-2xl border border-line bg-white p-4 text-left text-[13px] font-normal leading-relaxed text-copy shadow-2xl">
          <span className="mb-1.5 flex items-center gap-1.5 text-[14px] font-semibold text-ink"><span className="flex h-6 w-6 items-center justify-center rounded-full ico ico-royal text-white"><Info className="h-3.5 w-3.5" /></span>{title}</span>
          <span className="block space-y-1.5 [&_li]:ml-4 [&_li]:list-disc">{children}</span>
          <button type="button" className="btn btn-sm mt-3 w-full sm:hidden" onClick={() => setOpen(false)}>Got it</button>
        </span>, box.current?.closest("dialog") ?? document.body, // inside a popup it must sit in that popup, or the popup covers it
      )}
    </span>
  );
}

/** Light, dark or the phone's own setting. Saved in this browser; the page script in the root layout applies it before paint. */
export function ThemeToggle() {
  const [mode, setMode] = useState<"system" | "light" | "dark">("light");
  useEffect(() => { try { const v = localStorage.getItem("theme"); if (v === "system" || v === "dark") setMode(v); } catch { /* private mode */ } }, []);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { const dark = mode === "dark" || (mode === "system" && mq.matches); document.documentElement.dataset.theme = dark ? "dark" : "light"; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b0f19" : "#f4f6fb"); };
    apply(); mq.addEventListener("change", apply);
    return () => { mq.removeEventListener("change", apply); };
  }, [mode]);
  // Leaving the panel (public pages) goes back to light.
  useEffect(() => () => { delete document.documentElement.dataset.theme; }, []);
  const next = { system: "light", light: "dark", dark: "system" } as const;
  const I = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  const label = `Theme: ${mode === "system" ? "same as device" : mode}. Click to change.`;
  return <button type="button" title={label} aria-label={label} className="icon-btn" onClick={() => { const v = next[mode]; setMode(v); try { localStorage.setItem("theme", v); } catch { /* ignore */ } }}><I className="h-[18px] w-[18px]" /></button>;
}

/** Date filter pills (desktop). The pressed one turns selected at once; the page follows when it has loaded. */
export function PeriodPills({ items }: { items: { label: string; href: string; on: boolean }[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const path = usePathname(), sp = useSearchParams();
  useEffect(() => setPicked(null), [path, sp]);
  return <>{items.map((i) => {
    const on = picked ? picked === i.href : i.on;
    return <Link key={i.href} href={i.href} aria-current={on ? "true" : undefined} onClick={() => setPicked(i.href)}>{i.label}</Link>;
  })}</>;
}

/** Small spinner inside a tab link while its page loads. Not used in the sidebar menu. */
export function LinkSpinner() {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-label="Loading" /> : null;
}

/**
 * App frame: sidebar (desktop), top bar with the notices strip under it (both sticky), the page, and the phone bottom bar.
 * `groups` hrefs are relative to `base` ("/<slug>" or "/admin"). Nothing here remounts the page on navigation.
 */
export function Shell({ groups, base, name, brand, mark, footer, search, switcher, notices, live: liveSlug, initialRail = false, children }: {
  groups: ShellGroup[]; base: string; name: string; brand: ReactNode; mark: ReactNode; footer?: ReactNode; search?: { action: string; placeholder: string };
  switcher?: ReactNode; notices?: ReactNode; live?: string; initialRail?: boolean; children: ReactNode;
}) {
  const all = groups.flatMap((g) => g.items);
  const [active] = useActiveItem(base, all);
  const group = groups.find((g) => g.items.some((i) => i.href === active));
  const current = group?.items.find((i) => i.href === active);
  // Phone bar: Overview, Students, Hot leads, Email when the person has them; free places go to the next menu items.
  const own = (i: ShellItem, h: string) => i.href.split("?")[0] === h || !!i.match?.includes(h);
  const picked = PHONE_TABS.map((h) => all.find((i) => own(i, h))).filter((i): i is ShellItem => !!i);
  const tabs = [...picked, ...all.filter((i) => !picked.includes(i))].slice(0, 4);
  return (
    <div data-section={active ?? ""} className="panel-shell flex min-h-dvh">
      <TopProgress />
      <Toaster />
      <Sidebar groups={groups} base={base} brand={brand} footer={footer} initialRail={initialRail} />
      <div className="flex min-w-0 flex-1 flex-col pb-[var(--mobile-bar-h)]">
        <div className="sticky top-0 z-30">
          <Topbar mark={mark} crumb={current && group?.group !== current.label ? group?.group : undefined} title={current?.label ?? name} icon={current?.icon} group={group?.group} switcher={switcher}
            actions={<><QuickJump groups={groups} base={base} search={search} />{liveSlug && active !== "/monitor" && active !== "/health" && <LiveSync key={liveSlug} slug={liveSlug} every={active === "/emails" || active === "" ? 5000 : 15000} />}<span className="top-extra"><ThemeToggle /><InstallApp /></span></>} />
        </div>
        {notices}
        <main className="mx-auto w-full min-w-0 max-w-[1600px] px-3 pb-12 pt-4 sm:px-5 sm:pb-[60px] sm:pt-5 xl:px-7">{children}</main>
      </div>
      <MobileBar items={tabs} all={all} base={base} more={
        <>
          <div className="side-brand pr-10">{brand}</div>
          <div className="more-quick sm:hidden"><span>Theme and app</span><ThemeToggle /><InstallApp /></div>
          {switcher && <div className="mb-3 px-1.5 sm:hidden">{switcher}</div>}
          <NavList groups={groups} base={base} />
          {footer && <div className="side-foot">{footer}</div>}
        </>
      } />
    </div>
  );
}
const PHONE_TABS = ["", "/customers", "/hot-leads", "/emails"];

/**
 * Keeps every open page of a business up to date without reloading. Every few seconds (only while the tab is visible) it
 * asks for the business's live version; when that moved, the page's numbers, charts and lists refresh in place, keeping
 * scroll, open menus and anything typed. While someone is typing or has a dialog open it waits and refreshes right after.
 * A small "Live" dot in the top bar shows it is connected and pulses when new data arrives.
 */
export function LiveSync({ slug, every = 5000 }: { slug: string; every?: number }) {
  const router = useRouter();
  const [state, setState] = useState<"live" | "off" | "new">("live");
  const [refreshing, refresh] = useTransition();
  const inFlight = useRef(false);
  useEffect(() => { inFlight.current = refreshing; }, [refreshing]);
  const [at, setAt] = useState<string>("");
  const ver = useRef<number | null>(null), pending = useRef(false);
  const lastRefresh = useRef(0);
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    let fails = 0, lastScroll = 0;
    const busy = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!(document.querySelector("dialog[open]") || (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))));
    };
    const apply = () => {
      if (stop || !pending.current) return;
      if (document.hidden || inFlight.current || busy()) return; // tried again on the next tick or when focus leaves the field
      // Busy workspaces can change every second. Coalesce page refreshes and
      // wait for scrolling to settle so the list stays responsive.
      const wait = Math.max(lastRefresh.current + Math.min(every * 2, 30_000), lastScroll + 400) - Date.now();
      clearTimeout(retry);
      if (wait > 0) { retry = setTimeout(apply, wait); return; }
      pending.current = false;
      lastRefresh.current = Date.now();
      refresh(() => router.refresh());
      setState("new"); setAt(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }));
      setTimeout(() => setState("live"), 1600);
    };
    let reading = false;
    const controller = new AbortController();
    const tick = async () => {
      if (stop || reading) return;
      reading = true;
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`/api/live/${encodeURIComponent(slug)}`, { signal: controller.signal, cache: "no-store", credentials: "same-origin" });
          if (!r.ok) throw new Error(String(r.status));
          const { v } = (await r.json()) as { v: number };
          fails = 0;
          setState((x) => (x === "off" ? "live" : x));
          if (ver.current !== null && v !== ver.current) pending.current = true;
          ver.current = v;
          apply();
        } catch { fails++; if (fails >= 2) setState("off"); }
      }
      reading = false;
      if (stop) return;
      timer = setTimeout(tick, fails ? Math.min(60_000, every * 2 ** fails) : every); // back off while the server is unreachable
    };
    const wake = () => { if (document.visibilityState === "visible" && !reading) { clearTimeout(timer); tick(); } };
    const leave = () => setTimeout(apply, 0);
    const scroll = () => { lastScroll = Date.now(); };
    tick();
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("focusout", leave);
    window.addEventListener("scroll", scroll, { passive: true, capture: true });
    return () => { stop = true; controller.abort(); clearTimeout(timer); clearTimeout(retry); document.removeEventListener("visibilitychange", wake); document.removeEventListener("focusout", leave); window.removeEventListener("scroll", scroll, true); };
  }, [slug, every, router]);
  const label = state === "off" ? "Live updates paused: reconnecting" : at ? `Live: updated at ${at}` : "Live: updates by itself";
  return (
    <span className="live-chip" data-state={state} title={label} role="status" aria-label={label}>
      <span className="live-chip-dot" aria-hidden /><span className="hidden sm:inline">{state === "off" ? "Offline" : "Live"}</span>
    </span>
  );
}

/** "⋮" button with a small menu. Positioned fixed so table scroll boxes never clip it. */
export function MoreMenu({ children, label = "More actions", icon }: { children: ReactNode; label?: string; icon?: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setPos(null); };
    const opened = Date.now();
    const off = (event?: Event) => { if (event?.target instanceof Node && menu.current?.contains(event.target)) return; if (Date.now() - opened > 250) setPos(null); }; // ignore menu scrolling and the tail of a smooth scroll
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close); window.addEventListener("scroll", off, true); window.addEventListener("resize", off);
    const page = btn.current?.closest("main") ?? document.body, width = page.clientWidth;
    const ro = new ResizeObserver(() => { if (page.clientWidth !== width) off(); }); ro.observe(page); // the page gets narrower when the sidebar opens; live pages change height all the time
    return () => { ro.disconnect(); document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); window.removeEventListener("scroll", off, true); window.removeEventListener("resize", off); };
  }, [pos]);
  return (
    <>
      <button ref={btn} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!pos} className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-lg px-1 text-ink transition hover:bg-gray-100"
        onClick={() => { if (pos) return setPos(null); const r = btn.current!.getBoundingClientRect(); setPos({ top: Math.max(8, Math.min(r.bottom + 4, window.innerHeight - 240)), right: Math.max(8, Math.min(window.innerWidth - 288, window.innerWidth - r.right)) }); }}>
        {icon ?? <MoreVertical className="h-4 w-4" />}
      </button>
      {pos && createPortal(<div ref={menu} role="menu" className="pop-in fixed z-[80] min-w-[180px] max-w-[280px] overflow-y-auto break-words rounded-xl border border-line bg-white p-1 shadow-xl [&_a:not(dialog_*)]:menu-item [&_button:not(dialog_*)]:menu-item" style={{ ...pos, maxHeight: `calc(100dvh - ${pos.top + 8}px)` }} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setPos(null); }}>{children}</div>, document.body)}
    </>
  );
}

// Display the final value immediately, including during live updates.
export function CountUp({ value }: { value: string | number }) {
  return <>{value}</>;
}

export type { Bulk } from "./data-table";

/** <select> that navigates on change (workspace switcher, filters). */
export function JumpSelect({ options, value, label }: { options: [string, string][]; value: string; label: string }) {
  const router = useRouter();
  return (
    <select aria-label={label} className="input h-9 max-w-[200px] py-0 text-[13px]" value={value} onChange={(e) => { dispatchEvent(new Event(NAV_START)); router.push(e.target.value); }}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

/** Shows a full email design in a sandboxed frame (no scripts, own CSS), sized to its content. */
export function EmailFrame({ html, minHeight = 420 }: { html: string; minHeight?: number }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(minHeight);
  const fit = () => { const d = ref.current?.contentDocument; if (d?.body) setH(Math.max(minHeight, d.documentElement.scrollHeight + 4)); };
  return <iframe ref={ref} title="Email preview" sandbox="allow-same-origin" srcDoc={html} onLoad={fit} className="block w-full rounded-xl border border-line bg-white" style={{ height: h }} />;
}

/** Re-reads the page's server data every few minutes while the tab is visible (live reports). */
export function AutoRefresh({ minutes = 5 }: { minutes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, minutes * 60_000);
    return () => clearInterval(t);
  }, [router, minutes]);
  return null;
}

/** "Custom" pill that shows From / To date boxes only when pressed, so preset ranges take less room.
 *  While closed the boxes are not in the form, so applying other filters keeps the preset range (sent as `days`). */
/**
 * Phones: the date filter as one button ("Today ▾"). Tapping it opens a small list of periods plus custom dates, so the whole filter takes the space
 * of one button. Bigger screens keep the row of pills (each date filter renders those with "hidden sm:flex").
 */
export function PhonePeriod({ items, from, to, custom, action, keep = [], current }: { items: { label: string; href: string; on: boolean }[]; from: string; to: string; custom: boolean; action: string; keep?: [string, string][]; current?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null);
  const path = publicPathname(usePathname()), sp = useSearchParams();
  useEffect(() => setOpen(false), [path, sp]);
  useBackClose(open, () => setOpen(false));
  useLayoutEffect(() => {
    const r = open ? box.current?.getBoundingClientRect() : null;
    setAt(r ? { left: Math.max(12, r.left), top: r.bottom + 6 } : null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => box.current?.contains(t as Node) || pop.current?.contains(t as Node);
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !inside(e.target)) setOpen(false); };
    const moved = (e: Event) => { if (!inside(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close); addEventListener("scroll", moved, true); addEventListener("resize", moved);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); removeEventListener("scroll", moved, true); removeEventListener("resize", moved); };
  }, [open]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [path, sp]);
  const isOn = (i: { href: string; on: boolean }) => (picked ? picked === i.href : i.on);
  const label = picked ? items.find((i) => i.href === picked)?.label ?? "Period" : custom ? (from && to ? (from === to ? from : `${from} → ${to}`) : "Custom dates") : items.find((i) => i.on)?.label ?? current ?? "Period"; // a period from a link (say 90 days) shows its own name
  return (
    <div ref={box} className="relative sm:hidden">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex h-8 max-w-[220px] items-center gap-1.5 rounded-full border border-field bg-surface px-3 text-[12.5px] font-semibold text-ink shadow-sm">
        <CalendarRange className="h-3.5 w-3.5 shrink-0" /><span className="break-words">{label}</span><ChevronDown className={cx("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {/* In a portal: cards further down the page made their own layers and covered the menu, so taps fell through to them. */}
      {open && at && createPortal(
        <div ref={pop} role="dialog" aria-label="Choose a period" className="pop-in fixed z-[80] w-[min(272px,calc(100vw-24px))] rounded-2xl border border-line bg-surface p-1.5 shadow-xl" style={{ left: at.left, top: at.top, transformOrigin: "top left" }}>
          <div className="grid grid-cols-2 gap-1">
            {items.map((i) => (
              <Link key={i.href} href={i.href} aria-current={isOn(i) ? "true" : undefined} onClick={() => setPicked(i.href)}
                className={cx("rounded-xl px-3 py-2 text-[12.5px] font-semibold transition", isOn(i) ? "bg-ink text-white" : "text-copy hover:bg-gray-50 hover:text-ink")}>{i.label}</Link>
            ))}
          </div>
          <form method="get" action={action} className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-line px-1 pb-1 pt-2" aria-label="Custom dates">
            {keep.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <div className="col-span-2 flex items-center gap-1.5 text-[11.5px] font-semibold text-mute"><CalendarRange className="h-3.5 w-3.5 text-ink" />Custom dates</div>
            <label className="text-[11px] text-mute">From<input type="date" name="from" defaultValue={from} className="input mt-0.5" required /></label>
            <label className="text-[11px] text-mute">To<input type="date" name="to" defaultValue={to} className="input mt-0.5" required /></label>
            <button className="btn-primary btn-sm col-span-2">Apply</button>
          </form>
        </div>, document.body,
      )}
    </div>
  );
}

export function CustomDates({ from, to, on, days, apply }: { from: string; to: string; on: boolean; days?: string; apply?: boolean }) {
  const [open, setOpen] = useState(on);
  return (
    <>
      <button type="button" aria-pressed={open} onClick={() => setOpen(!open)}
        className={cx("btn", open && "!border-brand !bg-[var(--primary-soft)] !text-[var(--primary-ink)]")}>
        <CalendarRange className="h-3.5 w-3.5" />Custom
      </button>
      {open ? (
        <span className="pop-in inline-flex flex-wrap items-center gap-1.5">
          <label className="inline-label">From<span className="-ml-1 text-red-600">*</span><input type="date" name="from" defaultValue={from} className="input" required /></label>
          <label className="inline-label">To<span className="-ml-1 text-red-600">*</span><input type="date" name="to" defaultValue={to} className="input" required /></label>
          {apply && <button className="btn-primary btn-sm">Apply</button>}
        </span>
      ) : days ? <input type="hidden" name="days" value={days} /> : null}
    </>
  );
}

const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow"; // one place: rename the product with NEXT_PUBLIC_PRODUCT_NAME
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvent: InstallEvent | null = null; // the browser fires this once, maybe before the button exists
if (typeof window !== "undefined") addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e as InstallEvent; });

/** "Install app" button. It works out the device: one tap installs where the browser allows it (Chrome, Edge, Android),
 *  and everywhere else (iPhone, iPad, Safari, Firefox) it shows the two steps for that device. Hidden once installed. */
export function InstallApp() {
  const [ev, setEv] = useState<InstallEvent | null>(null), [help, setHelp] = useState(false), [env, setEnv] = useState<"ios" | "android" | "desktop" | null>(null), [mac, setMac] = useState(false);
  useBackClose(help, () => setHelp(false));
  useEffect(() => {
    const ua = navigator.userAgent, standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (standalone) return;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    setEnv(ios ? "ios" : /Android/.test(ua) ? "android" : "desktop"); setMac(/Macintosh/.test(ua) && !ios);
    setEv(installEvent);
    const on = (e: Event) => { e.preventDefault(); installEvent = e as InstallEvent; setEv(installEvent); };
    const done = () => { installEvent = null; setEv(null); setEnv(null); };
    addEventListener("beforeinstallprompt", on); addEventListener("appinstalled", done);
    return () => { removeEventListener("beforeinstallprompt", on); removeEventListener("appinstalled", done); };
  }, []);
  if (!env) return null;
  const go = async () => {
    if (!ev) { setHelp(true); return; }
    await ev.prompt(); await ev.userChoice.catch(() => null); installEvent = null; setEv(null);
  };
  const steps = env === "ios"
    ? ["Tap the Share button in Safari (square with an arrow).", "Scroll down and tap Add to Home Screen, then Add."]
    : env === "android"
      ? ["Open the browser menu (three dots) at the top right.", "Tap Install app or Add to Home screen."]
      : mac ? ["In Safari choose File, then Add to Dock.", "In Chrome or Edge use the install icon at the right end of the address bar."]
        : ["Look for the install icon at the right end of the address bar, or open the browser menu.", `Choose Install ${PRODUCT_NAME}.`];
  return (
    <>
      <button type="button" onClick={go} className="btn h-9 shrink-0 border-brand/30 bg-brand/5 px-2.5 text-[12px] text-brand hover:bg-brand/10 min-[420px]:px-3" title={env === "desktop" ? "Install on this computer" : "Install on this phone"}>
        <Download className="h-3.5 w-3.5" /><span className="hidden min-[420px]:inline">Install app</span>
      </button>
      {help && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-gray-900/40 p-3 sm:items-center" role="dialog" aria-label="Install the app" onClick={() => setHelp(false)}>
          <div className="sheet-in w-full max-w-sm rounded-2xl bg-white p-4 text-[13px] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-ink"><span className="flex h-7 w-7 items-center justify-center rounded-full ico ico-royal text-white"><Download className="h-4 w-4" aria-hidden /></span>Install {PRODUCT_NAME}</h2><button type="button" aria-label="Close" className="rounded-full p-1 text-mute hover:bg-gray-100" onClick={() => setHelp(false)}><X className="h-4 w-4" /></button></div>
            <p className="mt-1 text-mute">Opens like an app, full screen, with its own icon.</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink">{steps.map((t) => <li key={t}>{t}</li>)}</ol>
            <button type="button" className="btn-primary btn-sm mt-4 w-full" onClick={() => setHelp(false)}>Got it</button>
          </div>
        </div>
      )}
    </>
  );
}

/** One "Filters" button that opens every filter option in a small panel, so the page shows data instead of a row of
 *  dropdowns. Place it inside the filter <form>: the fields stay in the form while the panel is closed. */
/** The Filters button of a page. It always holds the product-type choice; `bare` is for pages with no other filters (no Apply button needed). */
export function FilterMenu({ count = 0, clearHref, children, bare }: { count?: number; clearHref?: string; children?: ReactNode; bare?: boolean }) {
  const [open, setOpen] = useState(false);
  const [scope] = useScope();
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useBackClose(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    // Phones: the page behind the sheet stays still while filters are open.
    const phone = matchMedia("(max-width: 639px)").matches, root = document.documentElement, was = root.style.overflow;
    if (phone) root.style.overflow = "hidden";
    // Keyboard and screen-reader users land inside the panel (on its close button, so a phone keyboard does not pop up).
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[data-filter-panel] [data-close]")?.focus({ preventScroll: true }));
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); if (phone) root.style.overflow = was; };
  }, [open]);
  const n = count + (scope ? 1 : 0);
  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} className={cx("btn", (open || n > 0) && "border-brand text-brand")}>
        <SlidersHorizontal className="h-3.5 w-3.5" />Filters{n > 0 && <span className="chip bg-brand px-1.5 py-0 text-[10.5px] text-white">{n}</span>}
      </button>
      {/* Phones: a bottom sheet over a dimmed page, with its own title, close button and a footer that stays in view. Wider screens: a panel under the button. */}
      {open && <div className="fade-bg fixed inset-0 z-[59] bg-gray-900/45 backdrop-blur-[2px] sm:hidden" aria-hidden onClick={() => setOpen(false)} />}
      <div id={panelId} data-filter-panel hidden={!open} role="dialog" aria-label="Filters" className="filter-sheet pop-in absolute right-0 top-10 z-40 flex w-[min(320px,calc(100vw-24px))] flex-col rounded-2xl border border-line bg-white text-left shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:z-[60] max-sm:max-h-[85dvh] max-sm:w-full max-sm:rounded-b-none [&_.input]:w-full [&_select]:max-w-none">
        <span className="mx-auto mt-2 block h-1 w-10 shrink-0 rounded-full bg-gray-300 sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2">
          <span className="flex items-center gap-2 text-[13.5px] font-semibold text-ink"><SlidersHorizontal className="h-4 w-4" aria-hidden />Filters{n > 0 && <span className="text-[11.5px] font-medium text-mute">· {n} on</span>}</span>
          <button type="button" data-close aria-label="Close filters" className="rounded-full p-1.5 text-mute hover:bg-gray-100 hover:text-ink" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3">
          <ScopeField />
          {children}
        </div>
        {!bare && <div className="flex shrink-0 gap-2 border-t border-line bg-white p-3 max-sm:pb-[calc(12px+env(safe-area-inset-bottom))]">
          <button className="btn-primary btn-sm flex-1 max-sm:h-10">Apply filters</button>
          {clearHref && count > 0 && <a href={clearHref} className="btn btn-sm max-sm:h-10">Clear all</a>}
        </div>}
      </div>
    </div>
  );
}

/** "View" in the Email log: the email a student got, loaded only when opened. */
export function SentEmail({ load }: { load: () => Promise<{ subject: string; to: string; html: string | null } | null> }) {
  const [m, setM] = useState<{ subject: string; to: string; html: string | null } | null | undefined>(undefined);
  useEffect(() => { load().then(setM, () => setM(null)); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per open: a page refresh hands a new (same) action
  if (m === undefined) return <div className="flex items-center justify-center gap-2 py-16 text-[12.5px] text-mute"><Loader2 className="h-4 w-4 animate-spin" />Loading the email…</div>;
  if (!m) return <p className="py-10 text-center text-[12.5px] text-mute">This email could not be found.</p>;
  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-gray-50 px-3 py-2 text-[12.5px]"><div className="break-words"><span className="text-mute">To: </span><b className="text-ink">{m.to}</b></div><div className="break-words"><span className="text-mute">Subject: </span><b className="text-ink">{m.subject}</b></div></div>
      {m.html ? <EmailFrame html={m.html} /> : <p className="rounded-xl border border-dashed border-line py-10 text-center text-[12.5px] text-mute">The text of this email was removed to save space (Storage → saved email text). Its subject and status are kept.</p>}
    </div>
  );
}
