import type { ReactNode } from "react";
import { NavIcon } from "./nav-list";

/**
 * The bar across the top of every page: the page's own icon (in its section colour) with the section name small above the page
 * name, then the search, live dot and account buttons. On a phone it becomes brand - centred title - search, and the theme and
 * install buttons move into the menu sheet.
 */
export function Topbar({ mark, crumb, title, icon, group, switcher, actions }: {
  mark?: ReactNode; crumb?: string; title: string; icon?: string; group?: string; switcher?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="topbar" data-group={group}>
      {mark && <span className="top-mark shrink-0 lg:hidden">{mark}</span>}
      <div className="top-title">
        {icon && <span className="top-gem" aria-hidden><NavIcon name={icon} /></span>}
        <div className="min-w-0">
          {crumb && <small className="top-crumb">{crumb}</small>}
          <b className="top-name" title={title}>{title}</b>
        </div>
      </div>
      {switcher && <div className="hidden max-w-[22%] min-w-0 sm:block">{switcher}</div>}
      <div className="top-actions">{actions}</div>
    </header>
  );
}
