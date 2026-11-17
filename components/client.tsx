"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Check, CircleAlert, Copy, Loader2, Menu, X } from "lucide-react";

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

export function NavLink({ href, children, exact }: { href: string; children: ReactNode; exact?: boolean }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={cx("flex items-center gap-2 rounded-lg px-2.5 py-[5px] text-[12.5px] font-medium [&>svg]:h-[15px] [&>svg]:w-[15px] [&>svg]:shrink-0", on ? "bg-indigo-50 text-brand" : "text-copy hover:bg-gray-50 hover:text-ink")}>
      {children}
    </Link>
  );
}

/** App frame: fixed sidebar on desktop, slide-over drawer on mobile. */
export function Shell({ sidebar, top, banner, children }: { sidebar: ReactNode; top: ReactNode; banner?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  return (
    <div className="min-h-screen lg:pl-[208px]">
      {open && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-gray-900/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cx("fixed inset-y-0 left-0 z-40 flex w-[208px] flex-col border-r border-line bg-white transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>{sidebar}</aside>
      <header className="sticky top-0 z-20 flex h-11 items-center gap-2 border-b border-line bg-white px-3">
        <button className="rounded-lg p-1.5 text-ink hover:bg-gray-100 lg:hidden" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu className="h-4 w-4" /></button>
        {top}
      </header>
      {banner}
      <main className="fade-in mx-auto max-w-[1280px] p-3 sm:p-4">{children}</main>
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
