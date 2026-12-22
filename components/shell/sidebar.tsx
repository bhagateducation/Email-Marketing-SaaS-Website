"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "@/components/ico";
import { NavList, type ShellGroup } from "./nav-list";

/** The saved width reserves space. Hover previews the menu over the page. */
export function Sidebar({ groups, base, brand, footer, initialRail = false }: { groups: ShellGroup[]; base: string; brand: ReactNode; footer?: ReactNode; initialRail?: boolean }) {
  const [rail, setRail] = useState(initialRail);
  const [preview, setPreview] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  const toggle = () => {
    cancel();
    setPreview(false);
    setRail(!rail);
    document.cookie = "nav_pin=" + (rail ? "1" : "0") + "; path=/; max-age=31536000; samesite=lax";
  };
  const label = rail ? "Expand menu" : "Collapse menu";
  return (
    <div className="side-slot hidden lg:block" data-auto={rail || undefined}>
      <aside aria-label="Sidebar" className="side flex" data-rail={(rail && !preview) || undefined}
        onPointerEnter={e => {
          if (rail && e.pointerType === "mouse") {
            cancel();
            timer.current = setTimeout(() => setPreview(true), 120);
          }
        }}
        onPointerLeave={() => { cancel(); setPreview(false); }}
        onKeyDown={e => { if (e.key === "Escape") { cancel(); setPreview(false); } }}>
        <div className="side-brand">
          <button type="button" onClick={toggle} aria-label={label} title={preview ? "Keep menu open" : label}
            aria-expanded={!rail || preview} className="icon-btn side-toggle">
            {rail ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          </button>
          <div className="side-label min-w-0 flex-1 overflow-hidden">{brand}</div>
        </div>
        <NavList groups={groups} base={base} />
        {footer && <div className="side-foot">{footer}</div>}
      </aside>
    </div>
  );
}
