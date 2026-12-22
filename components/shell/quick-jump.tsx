"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Search, X } from "@/components/ico";
import { NavIcon, type ShellGroup } from "./nav-list";

export function QuickJump({ groups, base, search }: {
  groups: ShellGroup[]; base: string; search?: { action: string; placeholder: string };
}) {
  const dialog = useRef<HTMLDialogElement>(null), field = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [index, setIndex] = useState(0);
  const router = useRouter();
  const label = search ? "Find students or pages" : "Find a page";
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    field.current?.focus();
  }, [open]);
  useEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index, open]);
  const term = q.trim();
  const options = open ? groups.flatMap(g => g.items.map(i => ({ ...i, group: g.group, url: base + i.href })))
    .filter(i => (i.label + " " + i.group + " " + i.href).toLowerCase().includes(term.toLowerCase())) : [];
  if (search && term) options.push({ label: "Search students for “" + term + "”", icon: "Contact", group: "Students", href: "", url: search.action + "?" + new URLSearchParams({ q: term }) });
  const go = (url: string) => { dialog.current?.close(); router.push(url); };
  return <>
    <button className="jump-trigger" aria-label={label} title={label + " (Ctrl K)"} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Search className="size-[17px]" aria-hidden /><span className="hidden md:inline">{label}</span><kbd className="ml-auto hidden rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] lg:block">Ctrl K</kbd>
    </button>
    {open && <dialog ref={dialog} aria-label={label} className="jump-dialog" onClose={() => { setOpen(false); setIndex(0); setQ(""); }} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <div className="flex items-center gap-3 border-b border-line p-3">
          <Search className="ml-1 size-5 text-mute" aria-hidden />
          <input ref={field} role="combobox" aria-expanded aria-controls="jump-options" aria-activedescendant={options.length ? "jump-" + index : undefined}
            aria-label={label} placeholder={label} value={q} maxLength={100} className="min-w-0 flex-1 text-base text-ink outline-none"
            onChange={e => { setQ(e.target.value); setIndex(0); }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || !options.length) return;
              if (e.key === "Enter") { e.preventDefault(); go(options[index].url); }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault(); setIndex((index + (e.key === "ArrowUp" ? -1 : 1) + options.length) % options.length);
              }
            }} />
          <button aria-label="Close search" className="icon-btn" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <div role="listbox" aria-label="Results" id="jump-options" className="max-h-[55dvh] overflow-y-auto overscroll-contain p-2">
          {options.map((opt, n) => <button type="button" key={opt.url} tabIndex={-1} role="option" id={"jump-" + n} aria-selected={index === n}
            className="side-item w-full hover:bg-page aria-selected:bg-[var(--primary-soft)] aria-selected:text-[var(--primary-ink)]"
            onClick={() => go(opt.url)}>
            <NavIcon name={opt.icon}/><span className="min-w-0 flex-1 break-words">{opt.label}</span><span className="text-xs text-mute">{opt.group}</span><ArrowUpRight aria-hidden/>
          </button>)}
        </div>
        {!options.length && <p className="p-4 text-center text-mute">No matching pages</p>}
      </div>
    </dialog>}
  </>;
}
