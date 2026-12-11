"use client";
import { Children, Fragment, cloneElement, createContext, isValidElement, startTransition, useActionState, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link, { useLinkStatus } from "next/link";
import { publicPathname } from "@/lib/paths";
import { headIcon, iconFor, toneOf } from "./icons";
import { Search as SearchIcon, Activity, BarChart3, CreditCard as CreditCardIcon, Smartphone, Target, Webhook, GripVertical, ChevronRight, BookOpen, Building2, MapPin, Mail as MailIcon, Phone, UserRound, ArrowUpDown, CalendarRange, SquareCheck, Grid3x3, Rows3, RotateCcw, Columns3, CircleX, Info, LayoutGrid, ChevronDown, ChevronUp, CircleAlert, Copy, Download, Loader2, Menu, MoreVertical, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, X, LayoutDashboard, ListChecks, BadgeIndianRupee, Package, Users, ClipboardCheck, Megaphone, Crown, MailOpen, Crosshair, Inbox, Bot, Settings2, LayoutTemplate, Plug, Radio, Layers, Flame, Image as ImageIcon, Lock, Sun, Moon, Monitor, Eye, EyeOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ScopeField, useScope } from "@/components/scope-picker";
import { GoogleAdsLogo, MetaLogo } from "@/components/brand-icons";
import { Tick } from "@/components/tick";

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

export function Submit({ children, className = "btn-primary", confirm }: { children: ReactNode; className?: string; confirm?: string }) {
  const ctxPending = useContext(Pending);
  const pending = useFormStatus().pending || ctxPending;
  return (
    <button type="submit" disabled={pending} className={className} onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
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

export function Modal({ label, title, children, className = "btn btn-sm", wide, autoOpen }: { label: ReactNode; title: string; children: ReactNode; className?: string; wide?: boolean | "xl"; autoOpen?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  // The form inside is built on first open, so a table with 50 Edit buttons does not put 50 forms (and editors) on the page.
  const [built, setBuilt] = useState(false), [shown, setShown] = useState(false);
  useBackClose(shown, () => ref.current?.close());
  const open = () => { setBuilt(true); setShown(true); requestAnimationFrame(() => ref.current?.showModal()); };
  useEffect(() => { if (autoOpen) open(); }, [autoOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- a link like ?new=1 opens the form
  // A row that moves after a save (lists are sorted) takes its open dialog out of the page and back in, which drops it out of
  // modal mode: it then sits inside the table and another Edit can open over it. Put it back on top as a modal.
  useLayoutEffect(() => { const d = ref.current; if (d?.open && !d.matches(":modal")) { d.close(); d.showModal(); } });
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={open}>{label}</button>
      <dialog ref={ref} onClose={() => { if (!ref.current?.open) setShown(false); }} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
        className={cx("m-auto w-[calc(100vw-24px)] rounded-[18px] border border-line bg-white p-0 text-left text-[13px] font-normal text-copy shadow-2xl", wide === "xl" ? "max-w-6xl" : wide ? "max-w-2xl" : "max-w-md")} aria-label={title}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-ink"><ModalIcon title={title} />{title}</h2>
          <button type="button" className="rounded-full p-1 text-ink hover:bg-gray-100" aria-label="Close" onClick={() => ref.current?.close()}><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[min(80vh,720px)] overflow-y-auto p-4">{built && children}</div>
      </dialog>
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

/** Phone navigation: the four most used pages in a bottom tab bar, fetched ahead (phones only: the bar is hidden on desktop) so a tap opens them at once. Everything else is in the menu (☰) that slides in from the left. */
const PHONE_TABS = ["Dashboard", "Student database", "Email Marketing", "Analytics"];
function MobileTabs({ nav }: { nav: NavItem[] }) {
  const path = publicPathname(usePathname());
  const picked = PHONE_TABS.map((l) => nav.find((n) => n.label === l)).filter(Boolean) as NavItem[];
  const main = [...picked, ...nav.filter((n) => !picked.includes(n))].slice(0, 4); // pages this person cannot open are replaced by the next ones
  return (
    <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-12px_rgb(0_0_0/.18)] backdrop-blur-md lg:hidden">
      {main.map((i) => {
        const on = navOn(i, path);
        return (
          <Link key={i.href} href={i.href} prefetch aria-current={on ? "page" : undefined} className="relative flex h-[58px] flex-col items-center justify-center gap-1 text-[10.5px] font-medium text-mute transition active:scale-95 aria-[current]:text-brand">
            <TabIcon className={cx("flex h-8 w-8 items-center justify-center rounded-full [&>svg]:h-[18px] [&>svg]:w-[18px]", tile(i.tone, on))}>{i.icon}</TabIcon>
            <span className="max-w-full truncate px-1">{i.label.replace(/ database$/, "").replace(/ Marketing$/, "")}</span>
            {i.isNew && <span className="absolute right-[22%] top-2 h-2 w-2 rounded-full bg-pink-500" />}
          </Link>
        );
      })}
    </nav>
  );
}

/** Phone sidebar: the full menu slides in from the left, with every section and its sub-pages (tap the arrow to open them). */
function MobileDrawer({ nav, brand, footer }: { nav: NavItem[]; brand: ReactNode; footer?: ReactNode }) {
  const [open, setOpenNow] = useState(false), [closing, setClosing] = useState(false), isOpen = useRef(false);
  isOpen.current = open;
  // Closing slides the menu back out before it is removed, so it leaves the way it came in.
  const setOpen = useCallback((v: boolean) => {
    if (v) { setClosing(false); setOpenNow(true); return; }
    if (!isOpen.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setOpenNow(false); return; }
    setClosing(true); setTimeout(() => { setOpenNow(false); setClosing(false); }, 230);
  }, []);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && drawer.current && !drawer.current.open) drawer.current.showModal();
    const desktop = matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) drawer.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);
  const path = publicPathname(usePathname());
  const query = useSearchParams().toString();
  useEffect(() => setOpen(false), [path, query]);
  useBackClose(open, () => setOpen(false));
  useEffect(() => { document.documentElement.style.overflow = open ? "hidden" : ""; return () => { document.documentElement.style.overflow = ""; }; }, [open]);
  const groups = [...new Set(nav.map((n) => n.group ?? ""))];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="-ml-1 rounded-lg p-1.5 text-ink hover:bg-gray-100 lg:hidden"><Menu className="h-5 w-5" /></button>
      {open && createPortal(
        <dialog ref={drawer} onClose={() => setOpen(false)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 lg:hidden" aria-label="Menu">
          <button type="button" aria-label="Close menu" className={cx(closing ? "fade-out" : "fade-bg", "absolute inset-0 bg-gray-900/45 backdrop-blur-[2px]")} onClick={() => setOpen(false)} />
          <div className={cx(closing ? "drawer-out" : "drawer-in", "absolute inset-y-0 left-0 flex w-[86vw] max-w-[320px] flex-col rounded-r-3xl bg-surface shadow-2xl")}>
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4"><div className="min-w-0 flex-1 overflow-hidden">{brand}</div><button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-ink hover:bg-gray-100"><X className="h-5 w-5" /></button></div>
            <nav className="nav-scroll flex-1 overflow-y-auto px-3 py-3" aria-label="Main">
              {groups.map((g) => (
                <div key={g} className="mb-3 space-y-0.5">
                  {g && <div className="px-2 pb-1 text-[11px] font-semibold text-mute">{g}</div>}
                  {nav.filter((n) => (n.group ?? "") === g).map((i) => <NavLink key={i.href} item={i} />)}
                </div>
              ))}
            </nav>
            {footer && <div className="shrink-0 border-t border-line p-3 pb-[calc(12px+env(safe-area-inset-bottom))]">{footer}</div>}
          </div>
        </dialog>, document.body)}
    </>
  );
}

/** Light, dark or the phone's own setting. Saved in this browser; the page script in the root layout applies it before paint. */
export function ThemeToggle() {
  const [mode, setMode] = useState<"system" | "light" | "dark">("light");
  useEffect(() => { try { const v = localStorage.getItem("theme"); if (v === "system" || v === "dark") setMode(v); } catch { /* private mode */ } }, []);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { const dark = mode === "dark" || (mode === "system" && mq.matches); document.documentElement.dataset.theme = dark ? "dark" : "light"; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0f1320" : "#f6f8fd"); };
    apply(); mq.addEventListener("change", apply);
    return () => { mq.removeEventListener("change", apply); };
  }, [mode]);
  // Leaving the panel (public pages) goes back to light.
  useEffect(() => () => { delete document.documentElement.dataset.theme; }, []);
  const next = { system: "light", light: "dark", dark: "system" } as const;
  const I = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  const label = `Theme: ${mode === "system" ? "same as device" : mode}. Click to change.`;
  return <button type="button" title={label} aria-label={label} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition hover:border-indigo-200 hover:text-brand" onClick={() => { const v = next[mode]; setMode(v); try { localStorage.setItem("theme", v); } catch { /* ignore */ } }}><I className="h-[18px] w-[18px]" /></button>;
}

export type NavItem = { href: string; label: string; icon: ReactNode; tone?: string; group?: string; isNew?: boolean; locked?: boolean; exact?: boolean; count?: number; also?: string[]; children?: { href: string; label: string; group?: string; also?: string[] }[]; find?: { href: string; label: string }[] };

// Menu icon tiles: a soft tint of the item's colour with the icon in that colour, so the menu reads calmly; the open page
// (and the hovered row) fills with the colour. Same tiles in the rail, phone tabs, "More" sheet and page finder.
const TILE: Record<string, string> = {
  indigo: "nt-royal", emerald: "nt-sky", amber: "nt-peri", pink: "nt-rose", sky: "nt-royal", violet: "nt-violet",
  teal: "nt-peri", rose: "nt-rose", slate: "nt-slate", orange: "nt-violet", meta: "nt-meta", gads: "nt-gads",
};
const tile = (tone: string | undefined, on: boolean) => cx("nt", TILE[tone ?? "indigo"] ?? "nt-royal", on && "nt-on");
const setCookie = (k: string, v: string) => { document.cookie = `${k}=${encodeURIComponent(v)}; path=/; max-age=31536000; samesite=lax`; };

// Icons for the sub-pages under a menu item; anything else falls back to iconFor().
const SUB_ICON: Record<string, LucideIcon> = {
  Overview: LayoutDashboard, "All metrics": ListChecks, Revenue: BadgeIndianRupee, "Products & categories": Package, "Students & funnel": Users, Tests: ClipboardCheck, "Ads & ROI": Megaphone,
  "All students": Users, "Paid customers": Crown, "Email database": MailOpen, "Who to email": Crosshair, "Every email": Inbox, "Automatic emails": Bot, "Campaign emails": Megaphone,
  "Delivery settings": Settings2, "Live sending": Radio, "Live dashboard": Radio, "Email campaigns": Megaphone, "Email logs": Inbox, "Email settings": Settings2, "Email reports": BarChart3, "All campaigns": Megaphone, Templates: LayoutTemplate, "Connect & results": Plug, "Live report": Radio,
  Campaigns: Megaphone, "Ad sets": Layers, "Ad groups": Layers, Ads: Flame, Creatives: ImageIcon, "Images, videos & text": ImageIcon, "Audience & placements": Users, "Networks, devices & places": Radio,
  "Leads & follow-up": UserRound, "Import students": Download, "Business & branding": Building2, "Team & roles": Users, "Plan & billing": CreditCardIcon, "Storage & data": Layers,
  "Sales from ads": BadgeIndianRupee, "All integrations": Plug, "Appx app": Smartphone, Webhooks: Webhook, Razorpay: CreditCardIcon, "Email sending": MailIcon, "Meta Ads": MetaLogo as unknown as LucideIcon, "Google Ads": GoogleAdsLogo as unknown as LucideIcon, Conversions: ListChecks,
};
/** A menu item is open on its own page and on the other pages it groups (Email Marketing covers campaigns, automations and reports). */
const navOn = (i: NavItem, path: string) => [i.href, ...(i.also ?? [])].some((h) => (i.exact && !i.also ? path === h : path === h || path.startsWith(h + "/")));
const SidebarMode = createContext({ compact: false, expanded: true, expand: () => {} });
/** Sidebar link with a coloured icon tile. The label hides when the rail is collapsed. */
/** Sub-pages under a menu item. A child is active when its path and its ?tab match the current page. */
function SubLinks({ items, id, open }: { items: { href: string; label: string; group?: string; also?: string[] }[]; id: string; open: boolean }) {
  const path = publicPathname(usePathname()), sp = useSearchParams();
  // Exactly one sub-page is marked: a link to this page's own ?tab wins; otherwise the longest path that contains this page
  // (so /integrations/email marks "Email sending", not "All integrations", and a workflow page marks "Email campaigns").
  const active = (() => {
    const tab = sp.get("tab");
    const pats = items.flatMap((c, i) => [c.href, ...(c.also ?? [])].map((h) => { const u = new URL(h, "http://x"); return { i, p: u.pathname, t: u.searchParams.get("tab") }; }));
    const exact = pats.find((x) => x.t && x.p === path && x.t === tab);
    if (exact) return exact.i;
    return pats.filter((x) => !x.t && (path === x.p || path.startsWith(x.p + "/"))).sort((a, b) => b.p.length - a.p.length)[0]?.i ?? -1;
  })();
  return (
    // Always in the page, so opening and closing can animate its height; `inert` keeps a closed one out of tab order and screen readers.
    <div id={id} className="sub-wrap" data-open={open || undefined} inert={!open}><div className="sub-inner"><div className="sub-links nav-label relative ml-[21px] mt-0.5 space-y-px pl-3">
      {items.map((c, i) => {
        const on = i === active;
        return <Fragment key={c.href}>{c.group && c.group !== items[i - 1]?.group && <div className="px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-mute first:pt-0.5">{c.group}</div>}<Link href={c.href} prefetch={false} aria-current={on ? "page" : undefined} className={cx("sub-link relative flex h-8 items-center gap-2 rounded-lg px-2 text-[12.5px] transition-colors", on ? "bg-indigo-50 font-semibold text-brand" : "text-copy hover:bg-gray-50 hover:text-ink")}>{(() => { const I = SUB_ICON[c.label] ?? iconFor(c.label); return <span className={cx("sub-ico", toneOf(c.label).replace("ico ", ""))} aria-hidden><I strokeWidth={2.3} /></span>; })()}<span className="truncate">{c.label}</span></Link></Fragment>;
      })}
    </div></div></div>
  );
}

export function NavLink({ item, onMove, editing }: { item: NavItem; editing?: boolean; onMove?: (dir: -1 | 1) => void }) {
  const path = publicPathname(usePathname());
  const mode = useContext(SidebarMode), panelId = useId();
  const on = navOn(item, path);
  const [open, setOpen] = useState(on && !mode.compact), picked = useRef(false);
  useEffect(() => {
    if (mode.compact && !mode.expanded) { picked.current = false; setOpen(false); }
    else setOpen(picked.current || (on && !mode.compact));
  }, [on, path, mode.compact, mode.expanded]);
  if (item.children?.length && !editing) return (
    <div>
      <NavLinkInner item={item} on={on} expanded={open} controls={panelId} onToggle={() => {
        mode.expand();
        setOpen(current => { picked.current = !current; return !current; });
      }} />
      <SubLinks items={item.children} id={panelId} open={open} />
    </div>
  );
  return <NavLinkInner item={item} on={on} editing={editing} onMove={onMove} />;
}

function NavLinkInner({ item, on, onMove, editing, onToggle, expanded, controls }: { item: NavItem; on: boolean; editing?: boolean; onMove?: (dir: -1 | 1) => void; onToggle?: () => void; expanded?: boolean; controls?: string }) {
  const tone = item.tone ?? "indigo";
  const className = cx("nav-link group/l relative flex h-10 w-full items-center gap-2.5 rounded-xl px-1.5 text-left text-[13px] font-medium transition-colors", on ? "font-semibold text-ink" : "text-copy hover:text-ink");
  const content = <>
      <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full [&>svg]:h-[17px] [&>svg]:w-[17px]", tile(tone, on))}>{item.icon}</span>
      <span className="nav-label min-w-0 flex-1 truncate">{item.label}</span>
      {item.isNew && <span className="nav-label chip bg-[#c0265f] px-1.5 py-0 text-[9.5px] text-white">NEW</span>}
      {item.isNew && <span className="nav-dot absolute left-9 top-1.5 h-2 w-2 rounded-full bg-pink-500 ring-2 ring-white" />}
      {item.count ? <span className="nav-label chip bg-indigo-50 text-brand">{item.count}</span> : null}
      {item.locked && <Lock className="nav-label h-3.5 w-3.5 shrink-0 text-ink" aria-label="Paid plans" />}
      {onToggle && <ChevronDown className={cx("nav-label h-4 w-4 shrink-0 text-mute transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)]", expanded && "rotate-180")} aria-hidden />}
      {editing && onMove && (
        <span className="nav-label flex shrink-0 items-center gap-0.5">
          <GripVertical className="h-4 w-4 cursor-grab text-mute" aria-hidden />
          <button type="button" aria-label={`Move ${item.label} up`} className="rounded p-0.5 hover:bg-gray-100" onClick={(e) => { e.preventDefault(); onMove(-1); }}><ChevronUp className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label={`Move ${item.label} down`} className="rounded p-0.5 hover:bg-gray-100" onClick={(e) => { e.preventDefault(); onMove(1); }}><ChevronDown className="h-3.5 w-3.5" /></button>
        </span>
      )}
    </>;
  if (editing) return <div className={className} title={item.label}>{content}</div>;
  if (onToggle) return <button type="button" className={className} title={item.label} aria-label={item.label} aria-expanded={expanded} aria-controls={controls} data-nav-current={on || undefined} onClick={onToggle}>{content}</button>;
  return <Link href={item.href} prefetch={false} aria-current={on ? "page" : undefined} title={item.label} className={className}>{content}</Link>;
}

/**
 * Thin bar at the top from the moment a link or filter is pressed until the new page is on screen, so a slow page
 * never looks like the click did nothing. Starts on any same-site link click or GET form submit; ends when the address changes.
 */
export function NavProgress() {
  const [busy, setBusy] = useState(false);
  const path = usePathname(), sp = useSearchParams();
  useEffect(() => setBusy(false), [path, sp]);
  useEffect(() => {
    const go = (url: string) => { const u = new URL(url, location.href); if (u.origin === location.origin && u.pathname + u.search !== location.pathname + location.search) setBusy(true); };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      go(a.href);
    };
    const submit = (e: SubmitEvent) => { const f = e.target as HTMLFormElement; if (f.method.toLowerCase() === "get") go(`${f.action}?${new URLSearchParams(new FormData(f) as never)}`); };
    // Capture phase: Next's links cancel the browser's own navigation before a normal listener would see the click.
    document.addEventListener("click", click, true); document.addEventListener("submit", submit, true);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("submit", submit, true); };
  }, []);
  useEffect(() => { if (!busy) return; const t = setTimeout(() => setBusy(false), 12000); return () => clearTimeout(t); }, [busy]); // never stuck, e.g. a link whose click a page handles itself
  // After a quarter second the whole page dims under a loader, so a slower page is clearly loading (quick ones never flash it).
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (!busy) return; const t = setTimeout(() => setSlow(true), 250); return () => clearTimeout(t); }, [busy]);
  if (!busy) return null;
  return <>
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-[3px]"><div className="nav-progress h-full rounded-r-full bg-brand shadow-[0_0_8px_rgb(99_102_241/.6)]" /></div>
    {slow && <div role="status" aria-live="polite" className="fade-bg fixed inset-0 z-[85] flex items-center justify-center bg-page/55 backdrop-blur-[2px]">
      <span className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-[13px] font-semibold text-ink shadow-xl"><Loader2 className="h-5 w-5 animate-spin text-brand" />Loading…</span>
    </div>}
  </>;
}

/** Date filter pills (desktop). The pressed one turns selected at once; the page follows when it has loaded. */
export function PeriodPills({ items }: { items: { label: string; href: string; on: boolean }[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const path = usePathname(), sp = useSearchParams();
  useEffect(() => setPicked(null), [path, sp]);
  return <>{items.map((i) => {
    const on = picked ? picked === i.href : i.on;
    return <Link key={i.href} href={i.href} aria-current={on ? "true" : undefined} onClick={() => setPicked(i.href)}
      className={cx("rounded-full px-3 py-1 text-[12px] font-semibold transition", on ? "bg-brand text-white shadow-[0_6px_14px_-5px_rgb(31_63_180/.7)]" : "text-copy hover:text-brand")}>{i.label}</Link>;
  })}</>;
}

/** A bottom-bar icon: answers the tap at once with a ring while the page comes. */
function TabIcon({ className, children }: { className: string; children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={cx(className, pending && "scale-110 ring-4 ring-brand/20")}>{children}</span>;
}

/** Small spinner inside a tab link while its page loads. Not used in the sidebar menu. */
export function LinkSpinner() {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-label="Loading" /> : null;
}

/**
 * App frame. Desktop: an icon rail that opens on hover, or stays open when pinned. Mobile: a slide-over drawer.
 * Pin state and menu order live in cookies so the server renders the same layout (no flash).
 */
export function Shell({ nav, brand, mark, footer, top, banner, children, scope, live: liveSlug, initialPinned = false, initialOrder = [], initialGroups = {} }: {
  live?: string; nav: NavItem[]; brand: ReactNode; mark: ReactNode; footer?: ReactNode; top: ReactNode; banner?: ReactNode; children: ReactNode; scope: string; initialPinned?: boolean; initialOrder?: string[]; initialGroups?: Record<string, string>;
}) {
  const [pinned, setPinned] = useState(initialPinned);
  const [hover, setHover] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<string[]>(initialOrder);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sidebar = useRef<HTMLElement>(null);
  const expandSidebar = useCallback(() => { clearTimeout(timer.current); setHover(true); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const path = publicPathname(usePathname()), router = useRouter();
  const [find, setFind] = useState("");
  // The hover panel closes only when the pointer leaves it, so clicking between options keeps it open.
  // Items can be dragged to any position, also into another section: `ov` holds the section an item was moved to.
  const groups = [...new Set(nav.map((n) => n.group ?? ""))];
  const [ov, setOv] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initialGroups).filter(([, g]) => groups.includes(g))));
  const eff = nav.map((n) => (ov[n.href] != null ? { ...n, group: ov[n.href] } : n));
  const rank = (h: string) => { const i = order.indexOf(h); return i < 0 ? 1e3 + nav.findIndex((n) => n.href === h) : i; };
  const sorted = groups.map((g) => [g, eff.filter((n) => (n.group ?? "") === g).sort((a, b) => rank(a.href) - rank(b.href))] as const);
  const flat = sorted.flatMap(([, items]) => items);
  const save = (o: string[], v: Record<string, string>) => {
    setCookie(`nav_order_${scope}`, o.join(","));
    const moved = Object.fromEntries(Object.entries(v).filter(([h, g]) => (nav.find((n) => n.href === h)?.group ?? "") !== g));
    setCookie(`nav_group_${scope}`, Object.keys(moved).length ? JSON.stringify(moved) : "");
  };
  const move = (href: string, dir: -1 | 1) => {
    const hrefs = flat.map((i) => i.href);
    const g = eff.find((n) => n.href === href)?.group ?? "";
    const i = hrefs.indexOf(href), j = i + dir;
    if (j < 0 || j >= hrefs.length || (eff.find((n) => n.href === hrefs[j])?.group ?? "") !== g) return; // the arrows reorder within a section; drag to change section
    [hrefs[i], hrefs[j]] = [hrefs[j], hrefs[i]];
    setOrder(hrefs); save(hrefs, ov);
  };

  // Drag and drop. The row follows the pointer; the others slide aside (FLIP) as it passes over them; dropping saves the position.
  const rows = useRef(new Map<string, HTMLElement>()), zones = useRef(new Map<string, HTMLElement>()), navBox = useRef<HTMLElement>(null);
  const live = useRef({ order, ov, eff, groups, flat });
  live.current = { order, ov, eff, groups, flat };
  const flip = useRef<Map<string, number> | null>(null), place = useRef<() => void>(() => {});
  const [dragging, setDragging] = useState<string | null>(null);
  useLayoutEffect(() => {
    const prev = flip.current;
    if (prev) {
      flip.current = null;
      for (const [h, top] of prev) {
        const el = rows.current.get(h);
        if (!el || h === dragging) continue;
        const dy = top - el.getBoundingClientRect().top;
        if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 190, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    }
    place.current();
  }, [order, ov, dragging]);
  const startDrag = (e: React.PointerEvent, href: string) => {
    if (!editing || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const el = rows.current.get(href);
    if (!el) return;
    e.preventDefault();
    const grab = e.clientY - el.getBoundingClientRect().top;
    let y = e.clientY, shift = 0, edge = 0;
    const L = live.current;
    setOrder(L.flat.map((i) => i.href)); live.current.order = L.flat.map((i) => i.href); // from now on every item has its own position
    setDragging(href);
    place.current = () => { // keep the row under the pointer, whatever the layout did
      el.style.transform = "none";
      const natural = el.getBoundingClientRect().top;
      shift = y - grab - natural;
      el.style.transform = `translateY(${shift}px)`;
    };
    const reorder = () => {
      const { order: ord, ov: o, eff: items, groups: gs } = live.current;
      const gOf = (h: string) => o[h] ?? items.find((n) => n.href === h)?.group ?? "";
      let g = gs[0];
      for (const x of gs) { const z = zones.current.get(x); if (z && z.getBoundingClientRect().top <= y) g = x; }
      const inG = ord.filter((h) => h !== href && gOf(h) === g);
      const before = inG.find((h) => { const r = rows.current.get(h)?.getBoundingClientRect(); return r ? y < r.top + r.height / 2 : false; });
      const rest = ord.filter((h) => h !== href);
      const at = before ? rest.indexOf(before) : inG.length ? rest.indexOf(inG[inG.length - 1]) + 1 : rest.length;
      const next = [...rest.slice(0, at), href, ...rest.slice(at)];
      if (next.join() === ord.join() && gOf(href) === g) return;
      flip.current = new Map(ord.map((h) => [h, rows.current.get(h)?.getBoundingClientRect().top ?? 0]));
      const nov = { ...o, [href]: g };
      live.current.order = next; live.current.ov = nov;
      setOrder(next); setOv(nov);
    };
    const onMove = (ev: PointerEvent) => {
      y = ev.clientY;
      const nb = navBox.current?.getBoundingClientRect();
      edge = nb ? (y < nb.top + 48 ? -1 : y > nb.bottom - 48 ? 1 : 0) : 0;
      place.current(); reorder();
    };
    const timer = setInterval(() => { if (edge && navBox.current) { navBox.current.scrollTop += edge * 9; place.current(); reorder(); } }, 16);
    const end = () => {
      clearInterval(timer);
      removeEventListener("pointermove", onMove); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
      const from = shift;
      el.style.transform = "";
      el.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 170, easing: "cubic-bezier(.2,.8,.2,1)" });
      place.current = () => {};
      setDragging(null);
      save(live.current.order, live.current.ov);
    };
    addEventListener("pointermove", onMove); addEventListener("pointerup", end); addEventListener("pointercancel", end);
    requestAnimationFrame(() => place.current());
  };
  // "Find a page": menu items, their sub-pages and the tabs inside them (item.find), by name.
  const fq = find.trim().toLowerCase();
  const hits = fq ? flat.flatMap((i) => [{ href: i.href, label: i.label, parent: "", item: i }, ...[...(i.children ?? []), ...(i.find ?? [])].filter((c) => c.href !== i.href).map((c) => ({ href: c.href, label: c.label, parent: i.label, item: i }))])
    .filter((x, k, all) => `${x.label} ${x.parent}`.toLowerCase().includes(fq) && all.findIndex((y) => y.href === x.href) === k).slice(0, 14) : [];
  useEffect(() => setFind(""), [path]);
  // Sliding highlight behind the open page's menu item. It moves the moment an item is clicked (not when the page arrives),
  // and follows when sub-menus open or close, so the menu feels instant.
  const ink = useRef<HTMLSpanElement>(null);
  const inkTo = useCallback((el?: Element | null) => {
    const box = navBox.current, i = ink.current;
    el ??= box?.querySelector('.nav-link[aria-current="page"], .nav-link[data-nav-current]');
    if (!box || !i) return;
    if (!el) { i.style.opacity = "0"; return; }
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    i.style.transform = `translateY(${r.top - b.top + box.scrollTop}px)`; i.style.height = `${r.height}px`; i.style.opacity = "1";
  }, []);
  useEffect(() => {
    const box = navBox.current;
    if (!box) return;
    inkTo();
    // While a sub-menu opens or closes, the rows below it slide; the highlight follows them frame by frame until it settles.
    let raf = 0, until = 0;
    const follow = () => { inkTo(); if (performance.now() < until) raf = requestAnimationFrame(follow); };
    const mo = new MutationObserver(() => { until = performance.now() + 380; cancelAnimationFrame(raf); raf = requestAnimationFrame(follow); });
    mo.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current", "data-nav-current", "data-open"] });
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [path, inkTo]);
  // The open page's menu item stays in view: a long menu scrolls to it on every page change.
  useEffect(() => {
    const box = navBox.current, el = box?.querySelector<HTMLElement>('[aria-current="page"]') ?? box?.querySelector<HTMLElement>('[data-nav-current]');
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop + 8 || top > box.scrollTop + box.clientHeight - 56) box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "instant" });
  }, [path]);
  const pin = (v: boolean) => { setPinned(v); setHover(false); setCookie("nav_pin", v ? "1" : "0"); };
  const wide = pinned || hover || focusWithin || editing;
  const sidebarMode = useMemo(() => ({ compact: !pinned, expanded: wide, expand: expandSidebar }), [pinned, wide, expandSidebar]);
  useEffect(() => {
    if (pinned || !wide || editing || find) return;
    const outside = (e: PointerEvent) => { if (!sidebar.current?.contains(e.target as Node)) { clearTimeout(timer.current); setHover(false); setFocusWithin(false); } };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [pinned, wide, editing, find]);
  // The page makes room for the sidebar in one layout pass, then slides into place on the GPU, in step with the sidebar.
  const content = useRef<HTMLDivElement>(null), firstPaint = useRef(true);
  useLayoutEffect(() => {
    if (firstPaint.current) { firstPaint.current = false; return; }
    const el = content.current;
    if (!el || innerWidth < 1024 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Web Animations leave nothing on the element when they end, so the page can never stay shifted sideways.
    const a = el.animate([{ transform: `translateX(${pinned ? -172 : 172}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.22,.8,.24,1)" });
    return () => a.cancel();
  }, [pinned]);
  // Hover intent: opens after a short rest, closes shortly after the pointer leaves. The page shrinks beside it, sliding in step.
  const enter = () => { clearTimeout(timer.current); if (!hover) timer.current = setTimeout(() => setHover(true), 120); };
  const leave = () => { clearTimeout(timer.current); if (!editing && !find) timer.current = setTimeout(() => setHover(false), 150); };

  return (
    <div className={cx("min-h-screen pb-[76px] lg:pb-0", pinned ? "lg:pl-[260px]" : "lg:pl-[80px]")}>
      <NavProgress />
      <Toaster />
      <aside ref={sidebar} aria-label="Sidebar" data-wide={wide || undefined} data-pinned={pinned || undefined} onMouseEnter={enter} onMouseLeave={leave}
        onFocus={(e) => { if (e.target.matches(":focus-visible")) setFocusWithin(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocusWithin(false); }}
        className={cx("sidebar fixed inset-y-3 left-3 z-40 hidden flex-col overflow-hidden border border-line bg-surface shadow-soft lg:flex")}>
        <SidebarMode.Provider value={sidebarMode}>
        <div className="relative flex h-14 shrink-0 items-center px-[18px]">
          <div className={cx("min-w-0 flex-1 overflow-hidden whitespace-nowrap", wide && "pr-8")}>{brand}</div>
          <button type="button" onClick={() => pin(!pinned)} className="nav-label absolute right-3 rounded-full p-1.5 text-brand hover:bg-indigo-50" aria-label={pinned ? "Collapse sidebar" : "Keep sidebar open"} title={pinned ? "Collapse sidebar" : "Keep sidebar open"}>
            {pinned ? <PanelLeftClose className="h-[18px] w-[18px]" /> : <PanelLeftOpen className="h-[18px] w-[18px]" />}
          </button>
        </div>
        {!editing && (
          <div className="nav-find nav-label shrink-0 px-3 pb-2">
            <label className="relative block"><span className="sr-only">Find a page</span><SearchIcon className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-mute" aria-hidden />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a page" className="input h-8 pl-8 text-[12.5px]" autoComplete="off"
                onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); router.push(hits[0].href); setFind(""); } else if (e.key === "Escape") setFind(""); }} />
            </label>
          </div>
        )}
        <nav ref={navBox} className="nav-scroll relative flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3" aria-label="Main"
          onPointerDownCapture={(e) => { const a = (e.target as Element).closest("a.nav-link"); if (a && !editing && e.button === 0) inkTo(a); /* a section heading only opens its pages: the highlight stays */ }}>
          {!fq && !editing && <span ref={ink} className="nav-ink" aria-hidden />}
          {fq ? (
            <div className="space-y-0.5" role="list" aria-label="Pages found">
              {hits.length === 0 && <p className="nav-label px-2 py-3 text-[12px] text-mute">No page called &ldquo;{find.trim()}&rdquo;.</p>}
              {hits.map((x, k) => (
                <Link key={x.href} href={x.href} prefetch={false} role="listitem" onClick={() => setFind("")} className={cx("flex h-10 items-center gap-2.5 rounded-xl px-2.5 text-[13px] text-copy hover:bg-indigo-50 hover:text-brand", k === 0 && "bg-indigo-50 text-brand")}>
                  <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full [&>svg]:h-4 [&>svg]:w-4", tile(x.item.tone, false))}>{x.item.icon}</span>
                  <span className="nav-label min-w-0 flex-1"><span className="block truncate font-medium">{x.label}</span>{x.parent && <span className="block truncate text-[11px] text-mute">{x.parent}</span>}</span>
                </Link>
              ))}
            </div>
          ) : sorted.map(([g, items]) => (!items.length && !editing ? null : (
            <div key={g} ref={(z) => { if (z) zones.current.set(g, z); else zones.current.delete(g); }} className="nav-group space-y-0.5">
              {g && <div className="nav-group-label truncate px-2.5 text-[10.5px] font-semibold uppercase tracking-[.08em] text-mute/80">{g}</div>}
              {items.map((item) => (
                <div key={item.href} ref={(r) => { if (r) rows.current.set(item.href, r); else rows.current.delete(item.href); }} onPointerDown={(e) => startDrag(e, item.href)}
                  className={cx(editing && "touch-none select-none", dragging === item.href && "relative z-50 cursor-grabbing rounded-xl bg-white shadow-lg ring-1 ring-brand/30")}>
                  <NavLink item={item} editing={editing} onMove={(d) => move(item.href, d)} />
                </div>
              ))}
              {editing && !items.length && <div className="nav-label mx-1 rounded-lg border border-dashed border-line py-2.5 text-center text-[11.5px] text-mute">Drop here</div>}
            </div>
          )))}
        </nav>
        <div className="nav-foot shrink-0 border-t border-line p-3">
          <div className="nav-label mb-1 flex gap-1">
            <button type="button" onClick={() => setEditing(!editing)} className={cx("btn btn-sm flex-1", editing && "border-brand text-brand")}><ArrowUpDown className="h-3.5 w-3.5" />{editing ? "Done" : "Arrange menu"}</button>
            {editing && (order.length > 0 || Object.keys(ov).length > 0) && <button type="button" className="btn btn-sm" onClick={() => { setOrder([]); setOv({}); setCookie(`nav_order_${scope}`, ""); setCookie(`nav_group_${scope}`, ""); }}>Reset</button>}
          </div>
          {footer}
        </div>
        </SidebarMode.Provider>
      </aside>
      <MobileTabs nav={flat} />
      <div ref={content} className="min-w-0">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-line bg-white/95 px-3 sm:px-5 lg:border-transparent lg:bg-page/95">
        <MobileDrawer nav={flat} brand={brand} footer={footer} />
        <span className="shrink-0 lg:hidden">{mark}</span>
        {/* Page-specific items take the free space; the theme and install buttons always end the bar, the same size, side by side. */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">{top}</div>
        <div className="flex shrink-0 items-center gap-1.5">
          {liveSlug && <LiveSync slug={liveSlug} />}
          <ThemeToggle />
          <InstallApp />
        </div>
      </header>
      {banner}
      <main key={path} className="page-in mx-auto min-w-0 max-w-[1680px] px-3 py-4 sm:px-4 sm:py-5 xl:px-6">{children}</main>
      </div>
    </div>
  );
}

/**
 * Keeps every open page of a business up to date without reloading. Every few seconds (only while the tab is visible) it
 * asks for the business's live version; when that moved, the page's numbers, charts and lists refresh in place, keeping
 * scroll, open menus and anything typed. While someone is typing or has a dialog open it waits and refreshes right after.
 * A small "Live" dot in the top bar shows it is connected and pulses when new data arrives.
 */
export function LiveSync({ slug, every = 5000 }: { slug: string; every?: number }) {
  const router = useRouter();
  const [state, setState] = useState<"live" | "off" | "new">("live");
  const [at, setAt] = useState<string>("");
  const ver = useRef<number | null>(null), pending = useRef(false);
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined, fails = 0;
    const busy = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!(document.querySelector("dialog[open]") || (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))));
    };
    const apply = () => {
      if (!pending.current) return;
      if (busy()) return; // tried again on the next tick or when focus leaves the field
      pending.current = false;
      startTransition(() => router.refresh());
      setState("new"); setAt(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }));
      setTimeout(() => setState("live"), 1600);
    };
    const tick = async () => {
      if (stop) return;
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`/api/live/${encodeURIComponent(slug)}`, { cache: "no-store", credentials: "same-origin" });
          if (!r.ok) throw new Error(String(r.status));
          const { v } = (await r.json()) as { v: number };
          fails = 0;
          setState((x) => (x === "off" ? "live" : x));
          if (ver.current !== null && v !== ver.current) pending.current = true;
          ver.current = v;
          apply();
        } catch { fails++; if (fails >= 2) setState("off"); }
      }
      timer = setTimeout(tick, fails ? Math.min(60_000, every * 2 ** fails) : every); // back off while the server is unreachable
    };
    const wake = () => { if (document.visibilityState === "visible") { clearTimeout(timer); tick(); } };
    const leave = () => setTimeout(apply, 0);
    tick();
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("focusout", leave);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); document.removeEventListener("focusout", leave); };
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

/** Animates the first number inside a formatted value ("₹1,23,456", "42%") from zero. */
export function CountUp({ value }: { value: string | number }) {
  const text = String(value);
  const m = text.match(/-?\d[\d,]*(\.\d+)?/);
  const [shown, setShown] = useState(text);
  const from = useRef(0); // the number on screen: a live update counts on from it (12, 13, 14…), the first paint counts up from 0
  useEffect(() => {
    if (!m || matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(text);
    const target = Number(m[0].replace(/,/g, "")), dec = m[1] ? m[1].length - 1 : 0, start = performance.now(), a = from.current;
    if (!Number.isFinite(target) || target === a) { from.current = target; return setShown(text); }
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900), v = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setShown(text.replace(m[0], v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec })));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{shown}</>;
}

/** Plain text of a server-rendered cell, for sorting. */
function textOf(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join(" ");
  if (isValidElement(n)) return textOf((n.props as { children?: ReactNode }).children);
  return "";
}
const sortKey = (t: string) => { const v = t.replace(/[₹,%×\s]/g, ""); return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : t.trim().toLowerCase(); };

export type Bulk = { action: Action; options: [string, string][]; withText?: string; noun?: string };

/**
 * Every table: numbered rows, click a header to sort, resize/hide columns, compact rows, and stacked cards on phones.
 * With `bulk`, each row (needs a data-id on its <tr>) gets a checkbox and a bar applies an action to all selected rows.
 */
/** Small icon before a column title, picked from its words. */
function ThIcon({ h }: { h: ReactNode }) {
  if (typeof h !== "string" || !h.trim()) return null;
  const I = iconFor(h);
  if (I === ChevronRight) return null; // no fitting icon: an arrow in a column title looks like a button
  return <I className="h-3 w-3 shrink-0 text-ink" strokeWidth={2.2} aria-hidden />;
}

/** Columns whose cells get a small dark icon before the value, picked from the column name. Phone cells become tap-to-call. */
const CELL_KINDS: [RegExp, LucideIcon, string][] = [
  [/^(client|institute|workspace)s?$/i, Building2, "org"],
  [/^(student|name|customer|lead|member|person|who|contact|owner|user|people|reviewer)s?$/i, UserRound, "user"],
  [/phone|mobile|^call/i, Phone, "phone"],
  [/^e-?mail( address)?$/i, MailIcon, "email"],
  [/^(course|courses|courses? bought|product|products|batch)$/i, BookOpen, "course"],
  [/^(city|state|region|location|place|states and places)$/i, MapPin, "place"],
];
/** The column's own icon: a known kind first, otherwise the same icon its header shows. Columns without a name get none. */
const cellKind = (label: string): (typeof CELL_KINDS)[number] | undefined => {
  if (!label.trim()) return undefined;
  const known = CELL_KINDS.find(([re]) => re.test(label.trim()));
  if (known) return known;
  const I = iconFor(label);
  return I === ChevronRight ? undefined : [/./, I, "auto"];
};
function withCellIcon(td: React.ReactElement<Record<string, unknown>>, kind: (typeof CELL_KINDS)[number]) {
  const children = td.props.children as ReactNode;
  // Nested server components can be opaque during SSR and resolved during hydration.
  // Only primitive values may decide this wrapper's structure or telephone link.
  const text = typeof children === "string" || typeof children === "number" ? String(children).trim() : "";
  if (children == null || children === "" || /^[—–-]$/.test(text)) return td;
  const [, Icon, k] = kind;
  const tel = k === "phone" && /^\+?[\d\s-]{8,16}$/.test(text) ? text.replace(/[^\d+]/g, "") : "";
  const icon = <Icon className="cell-ico" strokeWidth={2} aria-hidden />;
  return cloneElement(td, { "data-kind": k }, (
    <span className="cell-ic">
      {tel ? <a href={`tel:${tel}`} title={`Call ${text}`} aria-label={`Call ${text}`} className="cell-call" onClick={(e) => e.stopPropagation()}>{icon}</a> : icon}
      <span className="min-w-0 flex-1">{children}</span>
    </span>
  ));
}

export function DataTable({ head, children, empty, start = 0, bulk, numbered = true }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode; start?: number; bulk?: Bulk; numbered?: boolean }) {
  // Each table remembers its own layout in this browser: hidden columns, widths, compact rows and grid lines.
  const path = publicPathname(usePathname());
  const key = "tbl:" + path.replace(/^\/w\/[^/]+/, "") + ":" + head.map((h, i) => (typeof h === "string" ? h : i)).join("|");
  const [hidden, setHidden] = useState<number[]>([]);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [dense, setDense] = useState(false);
  const [grid, setGrid] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [op, setOp] = useState("");
  const [state, run, busy] = useActionState(bulk?.action ?? (async () => undefined), undefined);
  const tid = useId().replace(/[^a-z0-9]/gi, "");
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key) || "{}"); setHidden(v.h ?? []); setWidths(v.w ?? {}); setDense(!!v.d); setGrid(v.g ?? true); } catch { /* private mode */ } }, [key]);
  useEffect(() => { toast(state); if (state?.ok) { setPicked([]); setSelecting(false); } }, [state]);
  const save = (h = hidden, w = widths, d = dense, g = grid) => { try { localStorage.setItem(key, JSON.stringify({ h, w, d, g })); } catch { /* ignore */ } };
  // Every table can select rows: tables with a bulk action apply it, every table can download or copy the picked rows.
  const canSelect = true;
  const exportRows = (copy = false) => {
    const trs = [...(tableRef.current?.querySelectorAll<HTMLTableRowElement>("tbody > tr") ?? [])].filter((tr) => !picked.length || picked.includes(tr.dataset.row ?? ""));
    const cols = labels.map((l, i) => [l, i] as const).filter(([l, i]) => l && !hidden.includes(i));
    const cell = (v: string) => (/[",\n\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [cols.map(([l]) => cell(l)), ...trs.map((tr) => { const tds = [...tr.children].filter((c) => !(c as HTMLElement).hasAttribute("data-n")) as HTMLElement[]; return cols.map(([, i]) => cell((tds[i]?.innerText ?? "").replace(/\s+/g, " ").trim())); })].map((r) => r.join(copy ? "\t" : ","));
    if (copy) { navigator.clipboard?.writeText(lines.join("\n")).then(() => toast({ ok: `Copied ${trs.length} rows` })); return; }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })), download: `${path.split("/").filter(Boolean).pop() || "table"}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const toggleSelect = () => { setSelecting(!selecting); setPicked([]); };
  const [dragging, setDragging] = useState<number | null>(null);
  const clampW = (w: number) => Math.round(Math.min(900, Math.max(56, w)));
  const setWidth = (i: number, w: number | null, store = true) => setWidths((cur) => {
    const next = { ...cur }; if (w == null) delete next[i]; else next[i] = clampW(w);
    if (store) save(hidden, next);
    return next;
  });
  // Drag the right edge of a header. The other columns are frozen at their current width first, so only this one changes and
  // nothing jumps. The width follows the pointer by writing the <col> directly (no re-render of every row per frame) and is saved on release.
  const colRefs = useRef<(HTMLTableColElement | null)[]>([]), tableRef = useRef<HTMLTableElement>(null);
  const lead0 = numbered || bulk || selecting ? 1 : 0; // the number column comes first in the colgroup
  const drag = (i: number, e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const grip = e.currentTarget as HTMLElement, th = grip.parentElement!, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
    try { grip.setPointerCapture(e.pointerId); } catch { /* older browsers: window listeners still follow the pointer */ }
    const snap: Record<number, number> = {};
    [...th.parentElement!.children].forEach((c, j) => { const k = j - lead0; if (k >= 0 && k !== flexIdx && k !== head.length - 1 && k !== i && !hidden.includes(k)) snap[k] = Math.round(c.getBoundingClientRect().width); });
    setWidths((cur) => ({ ...snap, ...cur }));
    let w = w0;
    setDragging(i); document.documentElement.dataset.colDrag = "1";
    const min0 = tableRef.current ? parseFloat(tableRef.current.style.minWidth) || tableRef.current.getBoundingClientRect().width : 0;
    // A column can grow only while the whole table still fits the page width (the last column keeps 140px); past that, the table would run off the screen.
    const room = (tableRef.current?.parentElement?.clientWidth ?? 0) - (numbered || bulk || selecting ? (selecting ? 84 : 52) : 0) - Object.values(snap).reduce((a, b) => a + b, 0) - 140 - (head.length > 0 && !(typeof head[head.length - 1] === "string" && head[head.length - 1]) ? menuMeasured || 88 : 0);
    const cap = room > 0 ? Math.max(room, w0) : 900;
    const mv = (ev: PointerEvent) => { w = Math.min(cap, clampW(w0 + ev.clientX - x0)); const col = colRefs.current[i + lead0]; if (col) col.style.width = `${w}px`; if (tableRef.current) tableRef.current.style.minWidth = `${Math.round(min0 + w - w0)}px`; };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      delete document.documentElement.dataset.colDrag; setDragging(null);
      const next = { ...snap, ...widths, [i]: w }; setWidths(next); save(hidden, next);
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  /** Arrow keys on a focused handle: 16px a step (Shift: 64px); Delete or Enter puts the column back to automatic. */
  const keyResize = (i: number, e: React.KeyboardEvent) => {
    const th = (e.target as HTMLElement).parentElement!, cur = widths[i] ?? th.getBoundingClientRect().width, step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const max = (tableRef.current?.parentElement?.clientWidth ?? 9999) - (tableRef.current?.getBoundingClientRect().width ?? 0) + cur - 0; setWidth(i, e.key === "ArrowRight" && fixed ? Math.min(cur + step, Math.max(cur, max)) : cur + (e.key === "ArrowRight" ? step : -step)); }
    else if (e.key === "Delete" || e.key === "Backspace" || e.key === "Enter") { e.preventDefault(); setWidth(i, null); }
  };
  const labels = head.map((h) => (typeof h === "string" ? h : ""));
  // When the last column is only the row menu (no title), the table buttons sit in its header and it stays narrow; otherwise they float over the last header.
  const lastBlank = head.length > 0 && !labels[head.length - 1];
  // The menu column is as wide as its buttons (Edit, ⋮): measured once while the table is in automatic layout, so the buttons are never cut off.
  const [menuMeasured, setMenuMeasured] = useState(0);
  const menuW = lastBlank ? menuMeasured || 88 : 0;
  useLayoutEffect(() => {
    if (!lastBlank || Object.keys(widths).length > 0) return;
    const th = tableRef.current?.querySelector<HTMLElement>("thead th:last-child");
    if (th) setMenuMeasured(Math.max(48, Math.ceil(th.getBoundingClientRect().width)));
  }, [lastBlank, widths, head.length]);
  const flexIdx = Math.max(0, lastBlank ? head.length - 2 : head.length - 1); // this column takes the spare room; every other column keeps its set width
  const kinds = labels.map(cellKind);
  let rows = Children.toArray(children).filter(isValidElement) as React.ReactElement<{ children?: ReactNode; "data-id"?: string | number }>[];
  if (sort) rows = [...rows].sort((a, b) => {
    const x = sortKey(textOf(Children.toArray(a.props.children)[sort.col])), y = sortKey(textOf(Children.toArray(b.props.children)[sort.col]));
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN", { numeric: true })) * sort.dir;
  });
  const rowId = (r: (typeof rows)[number]) => String(r.props["data-id"] ?? (bulk ? "" : r.key ?? ""));
  const ids = selecting ? rows.map(rowId).filter(Boolean) : [];
  const all = ids.length > 0 && ids.every((i) => picked.includes(i));
  const pick = (id: string, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)));
  // Phones: a row with many fields is a short card (title, one key detail, menu) that opens on tap to show the rest in a two-column grid.
  const collapsible = labels.filter(Boolean).length > 3;
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const flip = (k: string) => setOpenRows((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const body = rows.map((r, ri) => {
    const rk = String(r.key ?? ri), open = openRows.has(rk);
    const cells = Children.toArray(r.props.children).filter(isValidElement).map((td, ci) => {
      const role = lastBlank && ci === head.length - 1 ? "menu" : !collapsible || ci < 2 ? "peek" : "x";
      const c = cloneElement(td as React.ReactElement<Record<string, unknown>>, { "data-label": labels[ci] || undefined, [`data-${role}`]: "" });
      return kinds[ci] ? withCellIcon(c, kinds[ci]!) : c;
    });
    const extra = collapsible ? cells.length - 2 - (lastBlank ? 1 : 0) : 0;
    const toggle = extra > 0 ? (
      <td key="_t" data-toggle>
        <button type="button" className="row-toggle" aria-expanded={open} aria-label={open ? "Hide details" : `Show ${extra} more details`} onClick={(e) => { e.stopPropagation(); flip(rk); }}>
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
      </td>
    ) : null;
    const id = rowId(r);
    const lead = (
      <td key="_n" className="w-px whitespace-nowrap pr-0 text-[11px] tabular-nums text-mute" data-n>
        <span className="flex items-center gap-2">
          {selecting && id && <input type="checkbox" aria-label={`Select row ${start + ri + 1}`} checked={picked.includes(id)} onChange={(e) => pick(id, e.target.checked)} />}
          {numbered && <span className="min-w-[1.5em]">{start + ri + 1}</span>}
        </span>
      </td>
    );
    const tapOpen = (e: React.MouseEvent) => { if (toggle && !(e.target as HTMLElement).closest("a,button,input,select,label,summary,dialog") && matchMedia("(max-width: 639px)").matches) flip(rk); };
    return cloneElement(r, { key: r.key ?? ri, "data-row": selecting && id ? id : undefined, "data-c": toggle ? "" : undefined, "data-open": toggle && open ? "" : undefined, className: cx((r.props as { className?: string }).className, picked.includes(id) && "bg-indigo-50/60"), onClick: selecting && id ? (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label")) pick(id, !picked.includes(id)); } : toggle ? tapOpen : undefined } as never, ...[(numbered || bulk || selecting) ? lead : null, ...cells, toggle].filter(Boolean));
  });
  const named = head.map((h, i) => [i, labels[i]] as const).filter(([, l]) => l);
  const off = numbered || bulk || selecting ? 2 : 1; // nth-child offset for the number column
  // Widths live in a <colgroup> with a fixed table layout (see .tbl-fixed); only hidden columns need generated rules.
  const fixed = Object.keys(widths).length > 0;
  // The last column stays flexible and takes the spare room; the table is never narrower than the columns plus a minimum for it, so it scrolls sideways instead of squeezing that column away.
  const leadW = numbered || bulk || selecting ? (selecting ? 84 : 52) : 0;
  const tableMin = fixed ? leadW + head.reduce<number>((a, _, i) => (i === flexIdx || i === head.length - 1 || hidden.includes(i) ? a : a + (widths[i] ?? 120)), 0) + 140 + menuW : undefined;
  const css = hidden.map((i) => `[data-t="${tid}"] tr > :nth-child(${i + off}){display:none}`).join("");
  // Hidden columns go in a <style> we own in <head>; a <style> rendered by React was not always re-inserted after a reload.
  useLayoutEffect(() => {
    const el = document.getElementById(`tblcss-${tid}`) ?? Object.assign(document.head.appendChild(document.createElement("style")), { id: `tblcss-${tid}` });
    el.textContent = css;
  }, [css, tid]);
  useEffect(() => () => document.getElementById(`tblcss-${tid}`)?.remove(), [tid]);
  const ctl = (named.length > 1 || canSelect) ? (
    <div className={cx("flex items-center justify-end gap-0.5", lastBlank ? "" : "border-b border-line/70 px-2 py-1 sm:absolute sm:right-1.5 sm:top-1 sm:z-10 sm:border-0 sm:p-0")}>
          {/* Tables with bulk actions show "Select" in plain sight, not only inside the options menu. */}
          {bulk && canSelect && <button type="button" className={cx("btn btn-sm", selecting && "border-brand text-brand")} aria-pressed={selecting} onClick={toggleSelect}><SquareCheck className="h-3.5 w-3.5" />{selecting ? "Done" : "Select"}</button>}
          <MoreMenu label="Table options" icon={<SlidersHorizontal className="h-3.5 w-3.5" />}>
            {canSelect && <button type="button" onClick={toggleSelect}><SquareCheck />{selecting ? "Stop selecting" : bulk ? "Select rows (bulk actions)" : "Select rows"}</button>}
            <button type="button" onClick={() => exportRows()}><Download />{picked.length ? `Download ${picked.length} selected (CSV)` : "Download this page (CSV)"}</button>
            <button type="button" onClick={() => exportRows(true)}><Copy />{picked.length ? `Copy ${picked.length} selected` : "Copy this page"}</button>
            {named.length > 1 && <>
              <div className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[10.5px] font-semibold text-mute"><Columns3 className="h-3 w-3 text-ink" />Show columns</div>
              {named.map(([i, l]) => (
                <label key={i} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-ink hover:bg-gray-50">
                  <input type="checkbox" checked={!hidden.includes(i)} onChange={(e) => { const h = e.target.checked ? hidden.filter((x) => x !== i) : [...hidden, i]; setHidden(h); save(h); }} />{l}
                </label>
              ))}
            </>}
            <div className="my-1 border-t border-line" />
            {Object.keys(widths).length > 0 && <button type="button" onClick={() => { setWidths({}); save(hidden, {}); }}><Columns3 />Reset column widths</button>}
            <label className="menu-item cursor-pointer"><Rows3 /><span className="flex-1">Compact rows</span><input type="checkbox" role="switch" className="switch" checked={dense} onChange={() => { setDense(!dense); save(hidden, widths, !dense); }} /></label>
            <label className="menu-item cursor-pointer"><Grid3x3 /><span className="flex-1">Grid lines</span><input type="checkbox" role="switch" className="switch" checked={grid} onChange={() => { setGrid(!grid); save(hidden, widths, dense, !grid); }} /></label>
            <button type="button" onClick={() => { setHidden([]); setWidths({}); setDense(false); setGrid(true); setSort(null); try { localStorage.removeItem(key); } catch { /* ignore */ } }}><RotateCcw />Reset table</button>
          </MoreMenu>
        </div>
  ) : null;
  return (
    <div className="group/t relative">
      {selecting && (
        <form action={run} className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-indigo-100 bg-indigo-50/95 px-3 py-2 text-[12.5px] backdrop-blur">
          {picked.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
          <b className="text-ink">{picked.length ? `${picked.length} ${picked.length === 1 ? (bulk?.noun ?? "rows").replace(/s$/, "") : bulk?.noun ?? "rows"} selected` : "Tick rows, or tap a row, to select it"}</b>
          {picked.length > 0 && <button type="button" className="text-brand underline" onClick={() => setPicked([])}>Clear</button>}
          <button type="button" className="ml-auto text-mute underline sm:order-last" onClick={toggleSelect}>Done</button>
          {picked.length > 0 && <><button type="button" className="btn btn-sm" onClick={() => exportRows()}><Download className="h-3.5 w-3.5" />CSV</button><button type="button" className="btn btn-sm" onClick={() => exportRows(true)}><Copy className="h-3.5 w-3.5" />Copy</button></>}
          {bulk && <>
          <select name="op" required value={op} onChange={(e) => setOp(e.target.value)} className="input h-8 w-auto max-w-[220px]" aria-label="Bulk action"><option value="">Choose action…</option>{bulk.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {bulk.withText && op.startsWith("tag") && <input name="text" required placeholder={bulk.withText} className="input h-8 w-[160px]" />}
          <button className="btn-primary btn-sm" disabled={busy || !op || !picked.length} onClick={(e) => { if (op === "delete" && !confirm(`Delete ${picked.length} records? This cannot be undone.`)) e.preventDefault(); }}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Apply</button>
          </>}
        </form>
      )}
      {!lastBlank && ctl}
      <div className="overflow-x-auto">
        <table className={cx("tbl cards", dense && "tbl-dense", grid && "tbl-grid", selecting && "tbl-selecting", fixed && "tbl-fixed")} data-t={tid} ref={tableRef} style={tableMin ? { minWidth: tableMin } : undefined}>
          <colgroup>
            {(numbered || bulk || selecting) && <col style={{ width: selecting ? 84 : 52 }} />}
            {head.map((_, i) => <col key={i} ref={(el) => { colRefs.current[i + lead0] = el; }} style={{ width: i === flexIdx ? undefined : widths[i] ? `${widths[i]}px` : lastBlank && i === head.length - 1 ? menuW : undefined, display: hidden.includes(i) ? "none" : undefined }} />)}
          </colgroup>
          <thead>
            <tr>
              {(numbered || bulk || selecting) && <th scope="col" className="w-px pr-0">{selecting && ids.length > 0 ? <input type="checkbox" aria-label="Select all rows" checked={all} onChange={(e) => setPicked(e.target.checked ? ids : [])} /> : canSelect ? <button type="button" onClick={toggleSelect} title="Select rows for bulk actions" aria-label="Select rows for bulk actions" className="rounded px-1 hover:bg-gray-100 hover:text-ink">#</button> : "#"}</th>}
              {head.map((h, i) => (
                <th key={i} scope="col" aria-sort={sort?.col === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                  className={cx("group/h relative", i === head.length - 1 && (lastBlank ? "w-px px-1" : canSelect ? "pr-24" : "pr-10"))}>
                  {labels[i] ? (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort(sort?.col === i ? (sort.dir === 1 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 })} title="Sort">
                      <ThIcon h={h} />{h}<span className={cx("text-[9px]", sort?.col === i ? "text-brand" : "opacity-0 group-hover/h:opacity-60")}>{sort?.col === i && sort.dir === -1 ? "▼" : "▲"}</span>
                    </button>
                  ) : lastBlank && i === head.length - 1 ? ctl : <span className="inline-flex items-center gap-1"><ThIcon h={h} />{h}</span>}
                  {i < flexIdx && <span role="separator" aria-orientation="vertical" aria-label={`Resize ${labels[i] || "column"}: drag, arrow keys, double-click to reset`} title="Drag to resize · double-click to reset"
                    tabIndex={0} aria-valuemin={56} aria-valuemax={900} aria-valuenow={widths[i] ?? 120} aria-valuetext={widths[i] ? `${widths[i]} pixels wide` : "Automatic width"} data-on={dragging === i ? "" : undefined} onPointerDown={(e) => drag(i, e)} onDoubleClick={() => setWidth(i, null)} onKeyDown={(e) => keyResize(i, e)} onClick={(e) => e.stopPropagation()} className="col-grip" />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="rows-in">{body}</tbody>
        </table>
        {empty ?? (rows.length === 0 && <p className="px-4 py-8 text-center text-[12.5px] text-mute">Nothing here yet.</p>)}
      </div>
    </div>
  );
}

/** <select> that navigates on change (workspace switcher, filters). */
export function JumpSelect({ options, value, label }: { options: [string, string][]; value: string; label: string }) {
  return (
    <select aria-label={label} className="input h-7 max-w-[190px] py-0 text-[12px]" value={value} onChange={(e) => { window.location.href = e.target.value; }}>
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
        <CalendarRange className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{label}</span><ChevronDown className={cx("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-180")} />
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
        className={cx("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition", open ? "border-transparent bg-ink text-white shadow-sm" : "border-line bg-white text-copy hover:text-ink")}>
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
      <button type="button" onClick={go} className="btn pop-in h-8 shrink-0 border-brand/30 bg-brand/5 px-2.5 text-[12px] text-brand hover:bg-brand/10 min-[420px]:px-3" title={env === "desktop" ? "Install on this computer" : "Install on this phone"}>
        <Download className="h-3.5 w-3.5" /><span className="hidden min-[420px]:inline">{env === "desktop" ? "Install on computer" : "Install app"}</span>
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
      <div className="rounded-xl bg-gray-50 px-3 py-2 text-[12.5px]"><div className="truncate"><span className="text-mute">To: </span><b className="text-ink">{m.to}</b></div><div className="truncate"><span className="text-mute">Subject: </span><b className="text-ink">{m.subject}</b></div></div>
      {m.html ? <EmailFrame html={m.html} /> : <p className="rounded-xl border border-dashed border-line py-10 text-center text-[12.5px] text-mute">The text of this email was removed to save space (Storage → saved email text). Its subject and status are kept.</p>}
    </div>
  );
}
