"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "@/components/ico";
import { NavIcon, useIntent, useActiveItem, type ShellItem } from "./nav-list";

const OPEN = "shell:menu";
/** The menu button at the left of the top bar on phones and tablets: opens the drawer below. */
export function MenuButton() {
  return <button type="button" aria-label="Open menu" aria-haspopup="dialog" className="icon-btn menu-btn lg:hidden" onClick={() => dispatchEvent(new Event(OPEN))}><Menu aria-hidden /></button>;
}

/**
 * Phone bottom bar (below lg): the five main pages. The full menu (`more`) is a drawer from the left, opened by MenuButton.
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
  useEffect(() => { const show = () => setOpen(true); addEventListener(OPEN, show); return () => removeEventListener(OPEN, show); }, []);
  return (
    <>
      <nav aria-label="Shortcuts" className="mobile-bar lg:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((i) => (
          <Link {...intent(i)} prefetch={i.href === active ? false : null} key={i.href} href={base + i.href} aria-current={i.href === active ? "page" : undefined} className="mobile-tab" onClick={() => pick(i.href)}>
            <NavIcon key="icon" name={i.icon} /><span key="label" className="max-w-full truncate px-1">{i.label.split(" & ")[0]}</span>
          </Link>
        ))}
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
