"use client";
import { Busy } from "@/components/shell/progress";
import { Children, cloneElement, isValidElement, useActionState, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Building2, ChevronDown, ChevronRight, Columns3, Copy, Download, Grid3x3, Phone, RotateCcw, Rows3, SlidersHorizontal, SquareCheck, UserRound, type LucideIcon } from "@/components/ico";
import { publicPathname } from "@/lib/paths";
import { csvCell } from "@/lib/csv";
import { iconFor } from "./icons";
import { MoreMenu, toast, type Result } from "./client";
type Action = (prev: Result, fd: FormData) => Promise<Result>;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Plain text of a server-rendered cell, for sorting. */
function textOf(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join(" ");
  if (isValidElement<{ "data-sort"?: string | number }>(n) && n.props["data-sort"] != null) return String(n.props["data-sort"]);
  if (isValidElement(n)) return textOf((n.props as { children?: ReactNode }).children);
  return "";
}
const sortKey = (t: string) => { const v = t.replace(/[₹,%×\s]/g, ""); return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : t.trim().toLowerCase(); };

export type Bulk = { action: Action; options: [string, string][]; withText?: string; noun?: string };

/**
 * Every table: numbered rows, click a header to sort, resize/hide columns, compact rows, and stacked cards on phones.
 * With `bulk`, each row (needs a data-id on its <tr>) gets a checkbox and a bar applies an action to all selected rows.
 */
/** Small icon before a column title, picked from its words. */
function ThIcon({ h }: { h: ReactNode }) {
  if (typeof h !== "string" || !h.trim()) return null;
  const I = iconFor(h);
  if (I === ChevronRight) return null; // no fitting icon: an arrow in a column title looks like a button
  return <I className="h-3 w-3 shrink-0 text-ink" strokeWidth={2.2} aria-hidden />;
}

/** Columns whose cells get a small dark icon before the value, picked from the column name. Phone cells become tap-to-call. */
const CELL_KINDS: [RegExp, LucideIcon, string][] = [
  [/^(client|institute|workspace)s?$/i, Building2, "org"],
  [/^(student|name|customer|lead|member|person|who|contact|owner|user|people|reviewer)s?$/i, UserRound, "user"],
  [/phone|mobile|^call/i, Phone, "phone"],
];
// Headers identify the column. Only identity and call cells need a repeated icon.
const cellKind = (label: string) => CELL_KINDS.find(([re]) => re.test(label.trim()));
function withCellIcon(td: React.ReactElement<Record<string, unknown>>, kind: (typeof CELL_KINDS)[number]) {
  const children = td.props.children as ReactNode;
  // Nested server components can be opaque during SSR and resolved during hydration.
  // Only primitive values may decide this wrapper's structure or telephone link.
  const text = typeof children === "string" || typeof children === "number" ? String(children).trim() : "";
  if (children == null || children === "" || /^[—–-]$/.test(text)) return td;
  const [, Icon, k] = kind;
  const tel = k === "phone" && /^\+?[\d\s-]{8,16}$/.test(text) ? text.replace(/[^\d+]/g, "") : "";
  const icon = <Icon className="cell-ico" strokeWidth={2} aria-hidden />;
  return cloneElement(td, { "data-kind": k }, (
    <span className="cell-ic">
      {tel ? <a href={`tel:${tel}`} title={`Call ${text}`} aria-label={`Call ${text}`} className="cell-call" onClick={(e) => e.stopPropagation()}>{icon}</a> : icon}
      <span className="min-w-0 flex-1">{children}</span>
    </span>
  ));
}

export function DataTable({ head, children, empty, start = 0, bulk, numbered = true, canExport = true }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode; start?: number; bulk?: Bulk; numbered?: boolean; canExport?: boolean }) {
  // Each table remembers its own layout in this browser: hidden columns, widths, compact rows and grid lines.
  const path = publicPathname(usePathname());
  const key = "tbl:" + path.replace(/^\/w\/[^/]+/, "") + ":" + head.map((h, i) => (typeof h === "string" ? h : i)).join("|");
  const [hidden, setHidden] = useState<number[]>([]);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [dense, setDense] = useState(true);
  const [grid, setGrid] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [op, setOp] = useState("");
  const [state, run, busy] = useActionState(bulk?.action ?? (async () => undefined), undefined);
  const tid = useId().replace(/[^a-z0-9]/gi, "");
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key) || "{}"); setHidden(v.h ?? []); setWidths(v.w ?? {}); setDense(v.d ?? true); setGrid(v.g ?? false); } catch { /* private mode */ } }, [key]);
  useEffect(() => { toast(state); if (state?.ok) { setPicked([]); setSelecting(false); } }, [state]);
  const save = (h = hidden, w = widths, d = dense, g = grid) => { try { localStorage.setItem(key, JSON.stringify({ h, w, d, g })); } catch { /* ignore */ } };
  // Selection is useful only when bulk actions or local downloads are available.
  const canSelect = !!bulk || canExport;
  const exportRows = (copy = false) => {
    if (!canExport) return;
    const trs = [...(tableRef.current?.querySelectorAll<HTMLTableRowElement>("tbody > tr") ?? [])].filter((tr) => !picked.length || picked.includes(tr.dataset.row ?? ""));
    const cols = labels.map((l, i) => [l, i] as const).filter(([l, i]) => l && !hidden.includes(i));
    const cell = (v: string) => csvCell(v.replace(/\t/g, " "));
    const lines = [cols.map(([l]) => cell(l)), ...trs.map((tr) => { const tds = [...tr.children].filter((c) => !(c as HTMLElement).hasAttribute("data-n")) as HTMLElement[]; return cols.map(([, i]) => cell((tds[i]?.innerText ?? "").replace(/\s+/g, " ").trim())); })].map((r) => r.join(copy ? "\t" : ","));
    if (copy) { navigator.clipboard?.writeText(lines.join("\n")).then(() => toast({ ok: `Copied ${trs.length} rows` })); return; }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })), download: `${path.split("/").filter(Boolean).pop() || "table"}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const toggleSelect = () => { setSelecting(!selecting); setPicked([]); };
  const [dragging, setDragging] = useState<number | null>(null);
  const clampW = (w: number) => Math.round(Math.min(900, Math.max(56, w)));
  const setWidth = (i: number, w: number | null, store = true) => setWidths((cur) => {
    const next = { ...cur }; if (w == null) delete next[i]; else next[i] = clampW(w);
    if (store) save(hidden, next);
    return next;
  });
  // Drag the right edge of a header. The other columns are frozen at their current width first, so only this one changes and
  // nothing jumps. The width follows the pointer by writing the <col> directly (no re-render of every row per frame) and is saved on release.
  const colRefs = useRef<(HTMLTableColElement | null)[]>([]), tableRef = useRef<HTMLTableElement>(null);
  const lead0 = numbered || bulk || selecting ? 1 : 0; // the number column comes first in the colgroup
  const drag = (i: number, e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const grip = e.currentTarget as HTMLElement, th = grip.parentElement!, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
    try { grip.setPointerCapture(e.pointerId); } catch { /* older browsers: window listeners still follow the pointer */ }
    const snap: Record<number, number> = {};
    [...th.parentElement!.children].forEach((c, j) => { const k = j - lead0; if (k >= 0 && k !== flexIdx && k !== head.length - 1 && k !== i && !hidden.includes(k)) snap[k] = Math.round(c.getBoundingClientRect().width); });
    setWidths((cur) => ({ ...snap, ...cur }));
    let w = w0;
    setDragging(i); document.documentElement.dataset.colDrag = "1";
    const min0 = tableRef.current ? parseFloat(tableRef.current.style.minWidth) || tableRef.current.getBoundingClientRect().width : 0;
    // A column can grow only while the whole table still fits the page width (the last column keeps 140px); past that, the table would run off the screen.
    const room = (tableRef.current?.parentElement?.clientWidth ?? 0) - (numbered || bulk || selecting ? (selecting ? 84 : 52) : 0) - Object.values(snap).reduce((a, b) => a + b, 0) - 140 - (head.length > 0 && !(typeof head[head.length - 1] === "string" && head[head.length - 1]) ? menuMeasured || 88 : 0);
    const cap = room > 0 ? Math.max(room, w0) : 900;
    const mv = (ev: PointerEvent) => { w = Math.min(cap, clampW(w0 + ev.clientX - x0)); const col = colRefs.current[i + lead0]; if (col) col.style.width = `${w}px`; if (tableRef.current) tableRef.current.style.minWidth = `${Math.round(min0 + w - w0)}px`; };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      delete document.documentElement.dataset.colDrag; setDragging(null);
      const next = { ...snap, ...widths, [i]: w }; setWidths(next); save(hidden, next);
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  /** Arrow keys on a focused handle: 16px a step (Shift: 64px); Delete or Enter puts the column back to automatic. */
  const keyResize = (i: number, e: React.KeyboardEvent) => {
    const th = (e.target as HTMLElement).parentElement!, cur = widths[i] ?? th.getBoundingClientRect().width, step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const max = (tableRef.current?.parentElement?.clientWidth ?? 9999) - (tableRef.current?.getBoundingClientRect().width ?? 0) + cur - 0; setWidth(i, e.key === "ArrowRight" && fixed ? Math.min(cur + step, Math.max(cur, max)) : cur + (e.key === "ArrowRight" ? step : -step)); }
    else if (e.key === "Delete" || e.key === "Backspace" || e.key === "Enter") { e.preventDefault(); setWidth(i, null); }
  };
  const labels = head.map((h) => (typeof h === "string" ? h : ""));
  // When the last column is only the row menu (no title), the table buttons sit in its header and it stays narrow; otherwise they float over the last header.
  const lastBlank = head.length > 0 && !labels[head.length - 1];
  // The menu column is as wide as its buttons (Edit, ⋮): measured once while the table is in automatic layout, so the buttons are never cut off.
  const [menuMeasured, setMenuMeasured] = useState(0);
  const menuW = lastBlank ? menuMeasured || 88 : 0;
  useLayoutEffect(() => {
    if (!lastBlank || Object.keys(widths).length > 0) return;
    const th = tableRef.current?.querySelector<HTMLElement>("thead th:last-child");
    if (th) setMenuMeasured(Math.max(48, Math.ceil(th.getBoundingClientRect().width)));
  }, [lastBlank, widths, head.length]);
  const flexIdx = Math.max(0, lastBlank ? head.length - 2 : head.length - 1); // this column takes the spare room; every other column keeps its set width
  const kinds = labels.map(cellKind);
  let rows = Children.toArray(children).filter(isValidElement) as React.ReactElement<{ children?: ReactNode; "data-id"?: string | number }>[];
  if (sort) rows = [...rows].sort((a, b) => {
    const x = sortKey(textOf(Children.toArray(a.props.children)[sort.col])), y = sortKey(textOf(Children.toArray(b.props.children)[sort.col]));
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN", { numeric: true })) * sort.dir;
  });
  const rowId = (r: (typeof rows)[number]) => String(r.props["data-id"] ?? (bulk ? "" : r.key ?? ""));
  const ids = selecting ? rows.map(rowId).filter(Boolean) : [];
  const all = ids.length > 0 && ids.every((i) => picked.includes(i));
  const pick = (id: string, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)));
  // Phones: a row with many fields is a short card (title, one key detail, menu) that opens on tap to show the rest in a two-column grid.
  const collapsible = labels.filter(Boolean).length > 3;
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const flip = (k: string) => setOpenRows((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const body = rows.map((r, ri) => {
    const rk = String(r.key ?? ri), open = openRows.has(rk);
    const cells = Children.toArray(r.props.children).filter(isValidElement).map((td, ci) => {
      const role = lastBlank && ci === head.length - 1 ? "menu" : !collapsible || ci < 2 ? "peek" : "x";
      const c = cloneElement(td as React.ReactElement<Record<string, unknown>>, { "data-label": labels[ci] || undefined, [`data-${role}`]: "" });
      return kinds[ci] ? withCellIcon(c, kinds[ci]!) : c;
    });
    const extra = collapsible ? cells.length - 2 - (lastBlank ? 1 : 0) : 0;
    const toggle = extra > 0 ? (
      <td key="_t" data-toggle>
        <button type="button" className="row-toggle" aria-expanded={open} aria-label={open ? "Hide details" : `Show ${extra} more details`} onClick={(e) => { e.stopPropagation(); flip(rk); }}>
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
      </td>
    ) : null;
    const id = rowId(r);
    const lead = (
      <td key="_n" className="w-px whitespace-nowrap pr-0 text-[11px] tabular-nums text-mute" data-n>
        <span className="flex items-center gap-2">
          {selecting && id && <input type="checkbox" aria-label={`Select row ${start + ri + 1}`} checked={picked.includes(id)} onChange={(e) => pick(id, e.target.checked)} />}
          {numbered && <span className="min-w-[1.5em]">{start + ri + 1}</span>}
        </span>
      </td>
    );
    const tapOpen = (e: React.MouseEvent) => { if (toggle && !(e.target as HTMLElement).closest("a,button,input,select,label,summary,dialog") && matchMedia("(max-width: 639px)").matches) flip(rk); };
    return cloneElement(r, { key: r.key ?? ri, "data-row": selecting && id ? id : undefined, "data-c": toggle ? "" : undefined, "data-open": toggle && open ? "" : undefined, className: cx((r.props as { className?: string }).className, picked.includes(id) && "bg-indigo-50/60"), onClick: selecting && id ? (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label")) pick(id, !picked.includes(id)); } : toggle ? tapOpen : undefined } as never, ...[(numbered || bulk || selecting) ? lead : null, ...cells, toggle].filter(Boolean));
  });
  const named = head.map((h, i) => [i, labels[i]] as const).filter(([, l]) => l);
  const off = numbered || bulk || selecting ? 2 : 1; // nth-child offset for the number column
  // Widths live in a <colgroup> with a fixed table layout (see .tbl-fixed); only hidden columns need generated rules.
  const fixed = Object.keys(widths).length > 0;
  // The last column stays flexible and takes the spare room; the table is never narrower than the columns plus a minimum for it, so it scrolls sideways instead of squeezing that column away.
  const leadW = numbered || bulk || selecting ? (selecting ? 84 : 52) : 0;
  const tableMin = fixed ? leadW + head.reduce<number>((a, _, i) => (i === flexIdx || i === head.length - 1 || hidden.includes(i) ? a : a + (widths[i] ?? 120)), 0) + 140 + menuW : undefined;
  const css = hidden.map((i) => `[data-t="${tid}"] tr > :nth-child(${i + off}){display:none}`).join("");
  // Hidden columns go in a <style> we own in <head>; a <style> rendered by React was not always re-inserted after a reload.
  useLayoutEffect(() => {
    const el = document.getElementById(`tblcss-${tid}`) ?? Object.assign(document.head.appendChild(document.createElement("style")), { id: `tblcss-${tid}` });
    el.textContent = css;
  }, [css, tid]);
  useEffect(() => () => document.getElementById(`tblcss-${tid}`)?.remove(), [tid]);
  const ctl = (named.length > 1 || canSelect) ? (
    <div className={cx("tbl-ctl flex items-center justify-end gap-0.5", lastBlank ? "" : "border-b border-line/70 px-2 py-1 sm:absolute sm:right-1.5 sm:top-1 sm:z-10 sm:border-0 sm:p-0")}>
          {/* Tables with bulk actions show "Select" in plain sight, not only inside the options menu. */}
          {bulk && canSelect && <button type="button" className={cx("btn btn-sm", selecting && "border-brand text-brand")} aria-pressed={selecting} onClick={toggleSelect}><SquareCheck className="h-3.5 w-3.5" />{selecting ? "Done" : "Select"}</button>}
          <MoreMenu label="Table options" icon={<SlidersHorizontal className="h-3.5 w-3.5" />}>
            {canSelect && <button type="button" onClick={toggleSelect}><SquareCheck />{selecting ? "Stop selecting" : bulk ? "Select rows (bulk actions)" : "Select rows"}</button>}
            {canExport && <button type="button" onClick={() => exportRows()}><Download />{picked.length ? `Download ${picked.length} selected (CSV)` : "Download this page (CSV)"}</button>}
            {canExport && <button type="button" onClick={() => exportRows(true)}><Copy />{picked.length ? `Copy ${picked.length} selected` : "Copy this page"}</button>}
            {named.length > 1 && <>
              <div className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[10.5px] font-semibold text-mute"><Columns3 className="h-3 w-3 text-ink" />Show columns</div>
              {named.map(([i, l]) => (
                <label key={i} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-ink hover:bg-gray-50">
                  <input type="checkbox" checked={!hidden.includes(i)} onChange={(e) => { const h = e.target.checked ? hidden.filter((x) => x !== i) : [...hidden, i]; setHidden(h); save(h); }} />{l}
                </label>
              ))}
            </>}
            <div className="my-1 border-t border-line" />
            {Object.keys(widths).length > 0 && <button type="button" onClick={() => { setWidths({}); save(hidden, {}); }}><Columns3 />Reset column widths</button>}
            <label className="menu-item cursor-pointer"><Rows3 /><span className="flex-1">Compact rows</span><input type="checkbox" role="switch" className="switch" checked={dense} onChange={() => { setDense(!dense); save(hidden, widths, !dense); }} /></label>
            <label className="menu-item cursor-pointer"><Grid3x3 /><span className="flex-1">Grid lines</span><input type="checkbox" role="switch" className="switch" checked={grid} onChange={() => { setGrid(!grid); save(hidden, widths, dense, !grid); }} /></label>
            <button type="button" onClick={() => { setHidden([]); setWidths({}); setDense(true); setGrid(false); setSort(null); try { localStorage.removeItem(key); } catch { /* ignore */ } }}><RotateCcw />Reset table</button>
          </MoreMenu>
        </div>
  ) : null;
  return (
    <div className="group/t relative">
      {selecting && (
        <form action={run} className="sticky top-[var(--topbar-h)] z-10 flex flex-wrap items-center gap-2 border-b border-indigo-100 bg-indigo-50/95 px-3 py-2 text-[12.5px] backdrop-blur">
          {picked.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
          <b className="text-ink">{picked.length ? `${picked.length} ${picked.length === 1 ? (bulk?.noun ?? "rows").replace(/s$/, "") : bulk?.noun ?? "rows"} selected` : "Tick rows, or tap a row, to select it"}</b>
          {picked.length > 0 && <button type="button" className="text-brand underline" onClick={() => setPicked([])}>Clear</button>}
          <button type="button" className="ml-auto text-mute underline sm:order-last" onClick={toggleSelect}>Done</button>
          {canExport && picked.length > 0 && <><button type="button" className="btn btn-sm" onClick={() => exportRows()}><Download className="h-3.5 w-3.5" />CSV</button><button type="button" className="btn btn-sm" onClick={() => exportRows(true)}><Copy className="h-3.5 w-3.5" />Copy</button></>}
          {bulk && <>
          <select name="op" required value={op} onChange={(e) => setOp(e.target.value)} className="input h-8 w-auto max-w-[220px]" aria-label="Bulk action"><option value="">Choose action…</option>{bulk.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {bulk.withText && op.startsWith("tag") && <input name="text" required placeholder={bulk.withText} className="input h-8 w-[160px]" />}
          <button className="btn-primary btn-sm" disabled={busy || !op || !picked.length} onClick={(e) => { if (op === "delete" && !confirm(`Delete ${picked.length} records? This cannot be undone.`)) e.preventDefault(); }}>{busy && <Busy />}Apply</button>
          </>}
        </form>
      )}
      {!lastBlank && ctl}
      <div className="overflow-x-auto">
        <table className={cx("tbl cards", dense && "tbl-dense", grid && "tbl-grid", selecting && "tbl-selecting", fixed && "tbl-fixed")} data-t={tid} ref={tableRef} style={tableMin ? { minWidth: tableMin } : undefined}>
          <colgroup>
            {(numbered || bulk || selecting) && <col style={{ width: selecting ? 84 : 52 }} />}
            {head.map((_, i) => <col key={i} ref={(el) => { colRefs.current[i + lead0] = el; }} style={{ width: i === flexIdx ? undefined : widths[i] ? `${widths[i]}px` : lastBlank && i === head.length - 1 ? menuW : undefined, display: hidden.includes(i) ? "none" : undefined }} />)}
          </colgroup>
          <thead>
            <tr>
              {(numbered || bulk || selecting) && <th scope="col" className="w-px pr-0">{selecting && ids.length > 0 ? <input type="checkbox" aria-label="Select all rows" checked={all} onChange={(e) => setPicked(e.target.checked ? ids : [])} /> : canSelect ? <button type="button" onClick={toggleSelect} title="Select rows for bulk actions" aria-label="Select rows for bulk actions" className="rounded px-1 hover:bg-gray-100 hover:text-ink">#</button> : "#"}</th>}
              {head.map((h, i) => (
                <th key={i} scope="col" aria-sort={sort?.col === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                  className={cx("group/h relative", i === head.length - 1 && (lastBlank ? "w-px px-1" : canSelect ? "pr-24" : "pr-10"))}>
                  {labels[i] ? (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort(sort?.col === i ? (sort.dir === 1 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 })} title="Sort">
                      <ThIcon h={h} />{h}<span className={cx("text-[9px]", sort?.col === i ? "text-brand" : "opacity-0 group-hover/h:opacity-60")}>{sort?.col === i && sort.dir === -1 ? "▼" : "▲"}</span>
                    </button>
                  ) : lastBlank && i === head.length - 1 ? ctl : <span className="inline-flex items-center gap-1"><ThIcon h={h} />{h}</span>}
                  {i < flexIdx && <span role="separator" aria-orientation="vertical" aria-label={`Resize ${labels[i] || "column"}: drag, arrow keys, double-click to reset`} title="Drag to resize · double-click to reset"
                    tabIndex={0} aria-valuemin={56} aria-valuemax={900} aria-valuenow={widths[i] ?? 120} aria-valuetext={widths[i] ? `${widths[i]} pixels wide` : "Automatic width"} data-on={dragging === i ? "" : undefined} onPointerDown={(e) => drag(i, e)} onDoubleClick={() => setWidth(i, null)} onKeyDown={(e) => keyResize(i, e)} onClick={(e) => e.stopPropagation()} className="col-grip" />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="rows-in">{body}</tbody>
        </table>
        {empty ?? (rows.length === 0 && <p className="px-4 py-8 text-center text-[12.5px] text-mute">Nothing here yet.</p>)}
      </div>
    </div>
  );
}
