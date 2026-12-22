"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "@/components/ico";
import { NavIcon, useIntent, useActiveItem, type ShellItem } from "./nav-list";

/**
 * Phone bottom bar (below lg): up to four main pages and "More", which opens a drawer with the full menu (`more`).
 * Its height is --mobile-bar-h, which the page padding also uses.
 */
export function MobileBar({ items, all, base, more }: { items: ShellItem[]; all: ShellItem[]; base: string; more: ReactNode }) {
  const intent = useIntent(base);
  const [active, pick] = useActiveItem(base, all);
  const [open, setOpen] = useState(false), [closing, setClosing] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const close = () => {
    if (!open) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setOpen(false); return; }
    setClosing(true); setTimeout(() => { setOpen(false); setClosing(false); }, 230);
  };
  useEffect(() => { setOpen(false); setClosing(false); }, [path]);
  useEffect(() => {
    if (open && drawer.current && !drawer.current.open) drawer.current.showModal();
    const desktop = matchMedia("(min-width: 1024px)");
    const off = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", off);
    return () => desktop.removeEventListener("change", off);
  }, [open]);
  const moreOn = !!active && !items.some((i) => i.href === active);
  return (
    <>
      <nav aria-label="Shortcuts" className="mobile-bar lg:hidden" style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}>
        {items.map((i) => (
          <Link {...intent(i)} key={i.href} href={base + i.href} aria-current={i.href === active ? "page" : undefined} className="mobile-tab" onClick={() => pick(i.href)}>
            <NavIcon key="icon" name={i.icon} /><span key="label" className="max-w-full truncate px-1">{i.label.split(" & ")[0]}</span>
          </Link>
        ))}
        <button type="button" className="mobile-tab" aria-current={moreOn ? "page" : undefined} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <Menu aria-hidden /><span>More</span>
        </button>
      </nav>
      {open && createPortal(
        <dialog ref={drawer} onClose={() => setOpen(false)} onCancel={(e) => { e.preventDefault(); close(); }} aria-label="Menu" className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 lg:hidden">
          <button type="button" aria-label="Close menu" className={`${closing ? "fade-out" : "fade-bg"} absolute inset-0 bg-[rgb(15_23_42/.5)]`} onClick={close} />
          <div className={`${closing ? "drawer-out" : "drawer-in"} side side-drawer`} onClick={e => { if ((e.target as Element).closest("a[href]")) setOpen(false); }}>
            <button type="button" aria-label="Close menu" onClick={close} className="icon-btn absolute right-2 top-3"><X aria-hidden /></button>
            {more}
          </div>
        </dialog>, document.body)}
    </>
  );
}
