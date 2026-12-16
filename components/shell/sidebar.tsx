"use client";
import { useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { NavList, type ShellGroup } from "./nav-list";

/**
 * Desktop sidebar (lg and up): 248px, sticky, grouped menu. It folds to a 72px icon rail; the choice is kept in the
 * `nav_pin` cookie ("0" = rail) so the server renders the same width and nothing jumps on load.
 */
export function Sidebar({ groups, base, brand, mark, footer, initialRail = false }: { groups: ShellGroup[]; base: string; brand: ReactNode; mark: ReactNode; footer?: ReactNode; initialRail?: boolean }) {
  const [rail, setRail] = useState(initialRail);
  const toggle = () => {
    const v = !rail;
    setRail(v);
    document.cookie = `nav_pin=${v ? "0" : "1"}; path=/; max-age=31536000; samesite=lax`;
  };
  const label = rail ? "Expand menu" : "Collapse menu";
  return (
    <aside aria-label="Sidebar" data-rail={rail || undefined} className="side hidden lg:flex">
      {/* Open: the fold button sits beside the brand. Rail: the logo mark on top, the unfold button above the footer. */}
      <div className="side-brand">
        {rail ? mark : <div className="min-w-0 flex-1 overflow-hidden">{brand}</div>}
        {!rail && <button type="button" onClick={toggle} aria-label={label} title={label} className="icon-btn -mr-1"><PanelLeftClose aria-hidden /></button>}
      </div>
      <NavList groups={groups} base={base} />
      <div className="side-foot">
        {rail && <button type="button" onClick={toggle} aria-label={label} title={label} className="side-item mb-1 w-full"><PanelLeftOpen aria-hidden /></button>}
        {footer}
      </div>
    </aside>
  );
}
