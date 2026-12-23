"use client";
import { Busy } from "@/components/shell/progress";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "@/components/ico";

export type TemplateRow = { id: number; name: string; subject: string; used: string; on: boolean; designed: boolean };

/** The email itself, small: its own page in a frame that loads only when it is about to be seen, scaled to the card. */
export function Shot({ src, title }: { src: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.style.setProperty("--k", String(Math.min(1, el.clientWidth / 600)));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div ref={box} className="tpl__shot"><iframe src={src} title={`Preview: ${title}`} loading="lazy" sandbox="" tabIndex={-1} aria-hidden /></div>;
}

/** Search and filter over the cards the page has already drawn. */
export function TemplateGallery({ rows, cards }: { rows: TemplateRow[]; cards: ReactNode[] }) {
  const [q, setQ] = useState(""), [show, setShow] = useState<"" | "used" | "free">(""), find = q.trim().toLowerCase();
  const match = (r: TemplateRow) => (!find || (r.name + " " + r.subject).toLowerCase().includes(find)) && (!show || (show === "used") === !!r.used);
  const n = rows.filter(match).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <label className="relative min-w-[190px] flex-1"><span className="sr-only">Search templates</span><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or subject" className="input pl-8" /></label>
        <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="input w-auto"><option value="">All templates</option><option value="used">Used in an automation</option><option value="free">Not used yet</option></select>
        <span className="text-[12px] text-mute" role="status">{n} of {rows.length}</span>
      </div>
      {n === 0 && <p className="px-4 py-10 text-center text-[13px] text-mute">No template matches this search.</p>}
      <div className="tpl-grid">{rows.map((r, i) => <div key={r.id} className="contents" style={match(r) ? undefined : { display: "none" }}>{cards[i]}</div>)}</div>
    </>
  );
}

/** Loads one template's email when its editor opens, so the page itself stays light however many templates there are. */
export function LoadTemplate({ load, children }: { load: () => Promise<string | null>; children: (html: string) => ReactNode }) {
  const [html, setHtml] = useState<string | null | undefined>(undefined);
  useEffect(() => { load().then(setHtml, () => setHtml(null)); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per open
  if (html === undefined) return <div className="flex items-center justify-center gap-2 py-16 text-[12.5px] text-mute"><Busy />Opening the template…</div>;
  if (html === null) return <p className="py-10 text-center text-[12.5px] text-mute">This template could not be opened. Close this and try again.</p>;
  return <>{children(html)}</>;
}
