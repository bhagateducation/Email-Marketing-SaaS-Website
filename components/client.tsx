"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowUpDown, Check, ChevronDown, ChevronUp, CircleAlert, Copy, Loader2, Menu, MoreVertical, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, X } from "lucide-react";

export type Result = { ok?: string; error?: string } | undefined;
type Action = (prev: Result, fd: FormData) => Promise<Result>;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Notice({ r }: { r: Result }) {
  if (!r?.ok && !r?.error) return null;
  return (
    <p role={r.error ? "alert" : "status"} className={cx("flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px]", r.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
      {r.error ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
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
  return (
    <form action={run} className="inline-flex items-center gap-1.5" title={title}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit className={className} confirm={confirm}>{children}</Submit>
      {state?.error && <span role="alert" className="max-w-[220px] text-[11.5px] text-red-700">{state.error}</span>}
    </form>
  );
}

export function Modal({ label, title, children, className = "btn btn-sm", wide }: { label: ReactNode; title: string; children: ReactNode; className?: string; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} className={cx("m-auto w-[calc(100vw-24px)] rounded-[14px] border border-line bg-white p-0 shadow-soft", wide ? "max-w-2xl" : "max-w-md")} aria-label={title}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
          <button type="button" className="rounded-full p-1 text-mute hover:bg-gray-100" aria-label="Close" onClick={() => ref.current?.close()}><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-4">{children}</div>
      </dialog>
    </>
  );
}

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-sm" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : label}
    </button>
  );
}

export type NavItem = { href: string; label: string; icon: ReactNode; tone?: string; group?: string; isNew?: boolean; exact?: boolean; count?: number };

const TILE: Record<string, string> = {
  indigo: "bg-indigo-50 text-indigo-600", emerald: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600", pink: "bg-pink-50 text-pink-600",
  sky: "bg-sky-50 text-sky-600", violet: "bg-violet-50 text-violet-600", teal: "bg-teal-50 text-teal-600", rose: "bg-rose-50 text-rose-600", slate: "bg-slate-100 text-slate-600", orange: "bg-orange-50 text-orange-600",
};
const TILE_ON: Record<string, string> = {
  indigo: "bg-indigo-600", emerald: "bg-emerald-600", amber: "bg-amber-500", pink: "bg-pink-600", sky: "bg-sky-600", violet: "bg-violet-600", teal: "bg-teal-600", rose: "bg-rose-600", slate: "bg-slate-600", orange: "bg-orange-500",
};
const setCookie = (k: string, v: string) => { document.cookie = `${k}=${encodeURIComponent(v)}; path=/; max-age=31536000; samesite=lax`; };

/** Sidebar link with a coloured icon tile. The label hides when the rail is collapsed. */
export function NavLink({ item, onMove, editing }: { item: NavItem; editing?: boolean; onMove?: (dir: -1 | 1) => void }) {
  const path = usePathname();
  const on = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + "/");
  const tone = item.tone ?? "indigo";
  return (
    <Link href={item.href} aria-current={on ? "page" : undefined} title={item.label} onClick={(e) => editing && e.preventDefault()}
      className={cx("nav-link group/l relative flex h-9 items-center gap-2.5 rounded-xl px-1.5 text-[12.5px] font-medium transition-colors", on ? "bg-white text-ink shadow-soft ring-1 ring-line" : "text-copy hover:bg-white/70 hover:text-ink")}>
      <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition [&>svg]:h-[15px] [&>svg]:w-[15px]", on ? cx(TILE_ON[tone], "text-white") : TILE[tone])}>{item.icon}</span>
      <span className="nav-label min-w-0 flex-1 truncate">{item.label}</span>
      {item.isNew && <span className="nav-label chip bg-gradient-to-r from-pink-500 to-orange-400 px-1.5 py-0 text-[9.5px] text-white">NEW</span>}
      {item.isNew && <span className="nav-dot absolute left-7 top-1 h-2 w-2 rounded-full bg-pink-500 ring-2 ring-white" />}
      {item.count ? <span className="nav-label chip bg-indigo-50 text-brand">{item.count}</span> : null}
      {editing && onMove && (
        <span className="nav-label flex shrink-0 gap-0.5">
          <button type="button" aria-label={`Move ${item.label} up`} className="rounded p-0.5 hover:bg-gray-100" onClick={(e) => { e.preventDefault(); onMove(-1); }}><ChevronUp className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label={`Move ${item.label} down`} className="rounded p-0.5 hover:bg-gray-100" onClick={(e) => { e.preventDefault(); onMove(1); }}><ChevronDown className="h-3.5 w-3.5" /></button>
        </span>
      )}
    </Link>
  );
}

/** Thin bar at the top while the next page loads after a link click. */
function NavProgress() {
  const path = usePathname();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a");
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search) || url.pathname.includes("/export")) return;
      setState("busy");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  useEffect(() => { setState((s) => (s === "busy" ? "done" : s)); const t = setTimeout(() => setState("idle"), 400); return () => clearTimeout(t); }, [path]);
  if (state === "idle") return null;
  return <div aria-hidden className={cx("fixed inset-x-0 top-0 z-[60] h-[2.5px] origin-left bg-brand", state === "busy" ? "nav-progress" : "w-full opacity-0 transition-opacity duration-300")} />;
}

/**
 * App frame. Desktop: an icon rail that opens on hover, or stays open when pinned. Mobile: a slide-over drawer.
 * Pin state and menu order live in cookies so the server renders the same layout (no flash).
 */
export function Shell({ nav, brand, mark, footer, top, banner, children, scope, initialPinned = false, initialOrder = [] }: {
  nav: NavItem[]; brand: ReactNode; mark: ReactNode; footer?: ReactNode; top: ReactNode; banner?: ReactNode; children: ReactNode; scope: string; initialPinned?: boolean; initialOrder?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(initialPinned);
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<string[]>(initialOrder);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  const rank = (h: string) => { const i = order.indexOf(h); return i < 0 ? 1e3 + nav.findIndex((n) => n.href === h) : i; };
  const groups = [...new Set(nav.map((n) => n.group ?? ""))];
  const sorted = groups.map((g) => [g, nav.filter((n) => (n.group ?? "") === g).sort((a, b) => rank(a.href) - rank(b.href))] as const);
  const move = (href: string, dir: -1 | 1) => {
    const flat = sorted.flatMap(([, items]) => items.map((i) => i.href));
    const g = nav.find((n) => n.href === href)?.group ?? "";
    const i = flat.indexOf(href), j = i + dir;
    if (j < 0 || j >= flat.length || (nav.find((n) => n.href === flat[j])?.group ?? "") !== g) return; // reorder within a section
    [flat[i], flat[j]] = [flat[j], flat[i]];
    setOrder(flat); setCookie(`nav_order_${scope}`, flat.join(","));
  };
  const pin = (v: boolean) => { setPinned(v); setCookie("nav_pin", v ? "1" : "0"); };
  const wide = pinned || open;

  return (
    <div className={cx("min-h-screen transition-[padding] duration-300", pinned ? "lg:pl-[240px]" : "lg:pl-[72px]")}>
      <NavProgress />
      {open && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-gray-900/40 backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)} />}
      <aside data-wide={wide || undefined}
        className={cx("sidebar group/s fixed inset-y-0 left-0 z-40 flex w-[240px] flex-col border-r border-line bg-[#f6f7fc]/95 backdrop-blur transition-[width,transform,box-shadow] duration-300 ease-out",
          open ? "translate-x-0 shadow-2xl" : "-translate-x-full lg:translate-x-0", !pinned && "lg:w-[72px] lg:hover:w-[240px] lg:hover:shadow-2xl lg:focus-within:w-[240px]")}>
        <div className="flex h-12 items-center gap-2 px-3.5">
          <div className="min-w-0 flex-1"><span className="nav-full">{brand}</span><span className="nav-mark">{mark}</span></div>
          <button type="button" onClick={() => pin(!pinned)} className="nav-label hidden rounded-lg p-1.5 text-mute hover:bg-white hover:text-ink lg:block" aria-label={pinned ? "Collapse sidebar" : "Keep sidebar open"} title={pinned ? "Collapse sidebar" : "Keep sidebar open"}>
            {pinned ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <button className="rounded-lg p-1.5 text-mute hover:bg-white lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
        </div>
        <nav className="nav-scroll flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-2.5 pb-3" aria-label="Main">
          {sorted.map(([g, items]) => (
            <div key={g} className="space-y-0.5">
              {g && <div className="nav-label px-2 pb-0.5 pt-1 text-[10.5px] font-semibold text-mute/80">{g}</div>}
              {items.map((item) => <NavLink key={item.href} item={item} editing={editing} onMove={(d) => move(item.href, d)} />)}
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-2.5">
          <div className="nav-label mb-1 flex gap-1">
            <button type="button" onClick={() => setEditing(!editing)} className={cx("btn btn-sm flex-1", editing && "border-brand text-brand")}><ArrowUpDown className="h-3.5 w-3.5" />{editing ? "Done" : "Arrange menu"}</button>
            {editing && order.length > 0 && <button type="button" className="btn btn-sm" onClick={() => { setOrder([]); setCookie(`nav_order_${scope}`, ""); }}>Reset</button>}
          </div>
          {footer}
        </div>
      </aside>
      <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-line bg-white/80 px-3 backdrop-blur-md sm:px-4">
        <button className="rounded-lg p-1.5 text-ink hover:bg-gray-100 lg:hidden" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu className="h-4 w-4" /></button>
        {top}
      </header>
      {banner}
      <main key={path} className="page-in mx-auto max-w-[1320px] px-3 py-4 sm:px-5 sm:py-5">{children}</main>
    </div>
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
    const off = () => { if (Date.now() - opened > 250) setPos(null); }; // ignore the tail of a smooth scroll that brought the button into view
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close); window.addEventListener("scroll", off, true); window.addEventListener("resize", off);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); window.removeEventListener("scroll", off, true); window.removeEventListener("resize", off); };
  }, [pos]);
  return (
    <>
      <button ref={btn} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!pos} className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-lg px-1 text-mute transition hover:bg-gray-100 hover:text-ink"
        onClick={() => { if (pos) return setPos(null); const r = btn.current!.getBoundingClientRect(); setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 240), right: Math.max(8, window.innerWidth - r.right) }); }}>
        {icon ?? <MoreVertical className="h-4 w-4" />}
      </button>
      {pos && <div ref={menu} role="menu" className="pop-in fixed z-50 min-w-[180px] max-w-[280px] rounded-xl border border-line bg-white p-1 shadow-xl [&_a]:menu-item [&_button]:menu-item" style={pos} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setPos(null); }}>{children}</div>}
    </>
  );
}

/** Animates the first number inside a formatted value ("₹1,23,456", "42%") from zero. */
export function CountUp({ value }: { value: string | number }) {
  const text = String(value);
  const m = text.match(/-?\d[\d,]*(\.\d+)?/);
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (!m || matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(text);
    const target = Number(m[0].replace(/,/g, "")), dec = m[1] ? m[1].length - 1 : 0, start = performance.now();
    if (!Number.isFinite(target) || target === 0) return setShown(text);
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700), v = target * (1 - Math.pow(1 - k, 3));
      setShown(text.replace(m[0], v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec })));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{shown}</>;
}

/**
 * Table with resizable columns, show/hide columns and a density switch. Preferences are kept per table in this browser.
 * Rows stay server-rendered; this only wraps them.
 */
export function DataTable({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  const key = "tbl:" + head.map((h, i) => (typeof h === "string" ? h : i)).join("|");
  const [hidden, setHidden] = useState<number[]>([]);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [dense, setDense] = useState(false);
  const tid = useId().replace(/[^a-z0-9]/gi, "");
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key) || "{}"); setHidden(v.h ?? []); setWidths(v.w ?? {}); setDense(!!v.d); } catch { /* private mode */ } }, [key]);
  const save = (h = hidden, w = widths, d = dense) => { try { localStorage.setItem(key, JSON.stringify({ h, w, d })); } catch { /* ignore */ } };
  const drag = (i: number, e: React.PointerEvent) => {
    e.preventDefault();
    const th = (e.target as HTMLElement).parentElement!, x0 = e.clientX, w0 = th.offsetWidth;
    let w = w0;
    const mv = (ev: PointerEvent) => { w = Math.max(48, w0 + ev.clientX - x0); th.style.width = th.style.minWidth = `${w}px`; };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); const next = { ...widths, [i]: w }; setWidths(next); save(hidden, next); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  const named = head.map((h, i) => [i, typeof h === "string" ? h : ""] as const).filter(([, l]) => l);
  const css = hidden.map((i) => `[data-t="${tid}"] tr > :nth-child(${i + 1}){display:none}`).join("");
  return (
    <div className="group/t relative">
      {css && <style>{css}</style>}
      {named.length > 3 && (
        <div className="absolute right-1.5 top-1 z-10 flex gap-0.5 opacity-60 transition group-hover/t:opacity-100">
          <MoreMenu label="Table options" icon={<SlidersHorizontal className="h-3.5 w-3.5" />}>
            <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold text-mute">Columns</div>
            {named.map(([i, l]) => (
              <label key={i} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-ink hover:bg-gray-50">
                <input type="checkbox" className="accent-indigo-600" checked={!hidden.includes(i)} onChange={(e) => { const h = e.target.checked ? hidden.filter((x) => x !== i) : [...hidden, i]; setHidden(h); save(h); }} />{l}
              </label>
            ))}
            <div className="my-1 border-t border-line" />
            <button type="button" onClick={() => { setDense(!dense); save(hidden, widths, !dense); }}>{dense ? "Comfortable rows" : "Compact rows"}</button>
            <button type="button" onClick={() => { setHidden([]); setWidths({}); setDense(false); try { localStorage.removeItem(key); } catch { /* ignore */ } }}>Reset table</button>
          </MoreMenu>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className={cx("tbl", dense && "tbl-dense")} data-t={tid}>
          <thead><tr>{head.map((h, i) => <th key={i} scope="col" className={cx("group/h relative", named.length > 3 && i === head.length - 1 && "pr-10")} style={widths[i] ? { width: widths[i], minWidth: widths[i] } : undefined}>{h}<span aria-hidden onPointerDown={(e) => drag(i, e)} className="col-grip" /></th>)}</tr></thead>
          <tbody className="rows-in">{children}</tbody>
        </table>
        {empty}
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
