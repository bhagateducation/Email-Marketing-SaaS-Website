"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";

/**
 * Top bar: 64px on desktop, 56px on phones (--topbar-h). Left: logo mark (phones) and "Section / Page". Right: student
 * search (a field on wide screens, an icon that opens a search sheet on phones), the workspace switcher and `actions`.
 */
export function Topbar({ mark, crumb, title, search, switcher, actions }: {
  mark?: ReactNode; crumb?: string; title: string; search?: { action: string; placeholder: string }; switcher?: ReactNode; actions?: ReactNode;
}) {
  const [sheet, setSheet] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const path = usePathname(), query = useSearchParams().toString();
  useEffect(() => setSheet(false), [path, query]);
  useEffect(() => {
    if (!sheet) return;
    field.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [sheet]);
  return (
    <header className="topbar">
      {mark && <span className="shrink-0 lg:hidden">{mark}</span>}
      <div className="flex-1 break-words text-[13.5px] leading-tight text-mute">
        {crumb && <span className="hidden sm:inline">{crumb}<span className="mx-1.5 text-[color:var(--faint)]" aria-hidden>/</span></span>}
        <b className="font-bold text-ink">{title}</b>
      </div>
      {search && (
        <Form action={search.action} role="search" aria-label={search.placeholder} className="relative hidden w-[320px] min-w-0 shrink md:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
          <label><span className="sr-only">{search.placeholder}</span><input name="q" type="search" placeholder={search.placeholder} className="input h-9 pl-9 text-[13px]" /></label>
        </Form>
      )}
      {search && <button type="button" className="icon-btn md:hidden" aria-label={search.placeholder} title={search.placeholder} onClick={() => setSheet(true)}><Search aria-hidden /></button>}
      {switcher && <div className="hidden min-w-0 sm:block">{switcher}</div>}
      <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
      {sheet && search && createPortal(
        <div className="fixed inset-0 z-[70] md:hidden" role="dialog" aria-modal="true" aria-label={search.placeholder}>
          <button type="button" aria-label="Close search" className="fade-bg absolute inset-0 bg-[rgb(15_23_42/.5)]" onClick={() => setSheet(false)} />
          <Form action={search.action} role="search" className="pop-in absolute inset-x-0 top-0 flex items-center gap-2 border-b border-line bg-[var(--side)] p-3 shadow-pop">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">{search.placeholder}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
              <input ref={field} name="q" type="search" enterKeyHint="search" placeholder={search.placeholder} className="input pl-9" />
            </label>
            <button type="button" className="icon-btn" aria-label="Close search" onClick={() => setSheet(false)}><X aria-hidden /></button>
          </Form>
        </div>, document.body)}
    </header>
  );
}
