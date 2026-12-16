"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Account notices (support view, password reset, scope, sending paused, failed emails, emails off, billing) as one strip
 * under the top bar. Two show; the rest wait behind an "N more" toggle. Children that render nothing do not count.
 */
export function Notices({ children }: { children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0), [all, setAll] = useState(false);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const read = () => setCount(el.children.length);
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { childList: true });
    return () => mo.disconnect();
  }, []);
  const hidden = count - 2;
  return (
    <div className="notices" data-all={all || undefined}>
      <div ref={list} className="notices-list">{children}</div>
      {hidden > 0 && (
        <button type="button" className="notices-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `${hidden} more notice${hidden === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}
