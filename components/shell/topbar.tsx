import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function Topbar({ mark, crumb, title, switcher, actions }: {
  mark?: ReactNode; crumb?: string; title: string; switcher?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="topbar">
      {mark && <span className="shrink-0 lg:hidden">{mark}</span>}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[13.5px] text-mute">
        {crumb && <span className="hidden shrink-0 items-center gap-1.5 lg:flex">{crumb}<ChevronRight className="size-3.5" aria-hidden /></span>}
        <b className="truncate font-bold text-ink" title={title}>{title}</b>
      </div>
      {switcher && <div className="hidden max-w-[22%] min-w-0 sm:block">{switcher}</div>}
      <div className="flex shrink-0 items-center gap-1 md:gap-2">{actions}</div>
    </header>
  );
}
