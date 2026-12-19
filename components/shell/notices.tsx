"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Most serious first, so the two that show are never a reminder while an alert waits behind "N more". */
const RANK: Record<string, number> = { bad: 0, support: 1, warn: 2 };
const rank = (el: Element) => RANK[el.getAttribute("data-tone") ?? ""] ?? 3;

/**
 * Account notices (support view, password reset, scope, sending paused, failed emails, emails off, billing) as one strip
 * under the top bar. They are ordered by severity (bad, support, warn, then info; CSS `order` from data-tone) and two show;
 * the rest wait behind an "N more" toggle. Children that render nothing do not count. The layout also passes them in this
 * order, so the first paint (before this runs) already shows the right two.
 */
export function Notices({ children }: { children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0), [all, setAll] = useState(false), [ranked, setRanked] = useState(false);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const read = () => {
      // A strip can change tone while the page is open (sending paused -> stopped), so the cut is worked out again on every change.
      const kids = [...el.children].map((c, i) => ({ c, r: rank(c), i })).sort((a, b) => a.r - b.r || a.i - b.i);
      kids.forEach(({ c }, i) => c.toggleAttribute("data-over", i >= 2));
      setCount(kids.length);
      setRanked(true);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-tone"] });
    return () => mo.disconnect();
  }, []);
  const hidden = count - 2;
  return (
    <div className="notices" data-all={all || undefined}>
      <div ref={list} className="notices-list" data-ranked={ranked || undefined}>{children}</div>
      {hidden > 0 && (
        <button type="button" className="notices-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `${hidden} more notice${hidden === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}
