"use client";
import { Busy } from "@/components/shell/progress";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, Bold, Code2, Eraser, Image as ImageIcon, Italic, Link2, List, ListOrdered, Palette, Redo2, Smile, Trash2, Underline, Undo2, Eye } from "@/components/ico";
import { EmailToolbar, emailBlocks } from "./email-toolbar";
import { toast, type Result } from "./client";
import { PastelDesigner, type DesignBrand } from "./pastel-designer";
import { isDesigned, type LayoutOverrides, type Style } from "@/lib/pastel";

type Upload = (prev: Result, fd: FormData) => Promise<Result & { url?: string }>;

const ICONS: [string, string[]][] = [
  ["Tick and star", ["✅", "✔️", "☑️", "⭐", "🌟", "✨", "🔥", "⚡", "🎯", "🏆", "🥇", "💯", "👍", "🎉", "🚀", "❤️"]],
  ["Study", ["📚", "📖", "📝", "✏️", "🎓", "🧠", "💡", "🧪", "🔬", "📊", "📈", "🏅", "🪖", "🛡️", "🎖️", "🏫"]],
  ["Offer and time", ["🎁", "💰", "₹", "🏷️", "🆓", "🔔", "⏰", "⏳", "📅", "🗓️", "🔒", "📣", "🆕", "➡️", "👉", "▶️"]],
  ["Contact", ["📞", "📱", "💬", "✉️", "📍", "🔗", "🌐", "🙋", "🤝", "👨‍🏫", "📺", "💳", "1️⃣", "2️⃣", "3️⃣", "✔"]],
];
const SIZES = [[220, "Small"], [360, "Medium"], [480, "Large"], [560, "Full width"]] as const;

/**
 * Full email editor: Visual (type, format, add images and icons, drag a picture's corner to stretch or shrink it) or HTML + CSS.
 * Both views edit the same HTML, which is posted in a hidden field named `name`. Pass value + onChange to control it from outside.
 */
export function EmailEditor({ name, defaultValue = "", value, onChange, upload, color = "#4f46e5", disabled, label = "Email content", hint, brand, layouts, kit, onApplyStyle }: {
  name?: string; defaultValue?: string; value?: string; onChange?: (html: string) => void; upload?: Upload; color?: string; disabled?: boolean; label?: string; hint?: ReactNode; brand?: DesignBrand; layouts?: LayoutOverrides; kit?: string; onApplyStyle?: (s: Style) => void;
}) {
  const [html, setHtml] = useState(value ?? defaultValue);
  // An email made with the Soft Pastel designer opens in the designer.
  const [mode, setMode] = useState<"design" | "visual" | "html">(() => (isDesigned(value ?? defaultValue) ? "design" : "visual")), [resets, setResets] = useState(0);
  const [img, setImg] = useState<HTMLImageElement | null>(null), [rect, setRect] = useState<{ l: number; t: number; w: number; h: number } | null>(null), [n, tick] = useState(0);
  const [busy, setBusy] = useState(false), [icons, setIcons] = useState(false);
  const ed = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), saved = useRef<Range | null>(null);
  const set = (h: string) => { setHtml(h); onChange?.(h); };

  // Put the HTML into the editable area when it first shows, and when switching back from the HTML view.
  useEffect(() => { if (mode === "visual" && ed.current) ed.current.innerHTML = html; setImg(null); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Changed from outside (for example another step opened).
  useEffect(() => { if (value !== undefined && value !== html) { setHtml(value); if (mode === "visual" && ed.current) ed.current.innerHTML = value; } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  // The form's reset (after creating a template) empties the editor too.
  useEffect(() => {
    const f = wrap.current?.closest("form"), on = () => setTimeout(() => { setHtml(defaultValue); if (ed.current) ed.current.innerHTML = defaultValue; setImg(null); setResets((x) => x + 1); });
    f?.addEventListener("reset", on); return () => f?.removeEventListener("reset", on);
  }, [defaultValue]);
  // Where the selected picture is, for its outline and corner handle.
  useEffect(() => {
    const box = ed.current?.parentElement; // the positioned box around the editable area
    if (!img || !box || !img.isConnected) { setRect(null); return; }
    const canvas = ed.current!;
    const update = () => {
      const r = img.getBoundingClientRect(), w = box.getBoundingClientRect();
      setRect({ l: r.left - w.left, t: r.top - w.top, w: r.width, h: r.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    observer.observe(img);
    canvas.addEventListener("scroll", update, { passive: true });
    return () => { observer.disconnect(); canvas.removeEventListener("scroll", update); };
  }, [img, html, n]);

  const sync = () => { if (ed.current) set(ed.current.innerHTML); tick((x) => x + 1); };
  const remember = () => { const s = getSelection(); if (s && s.rangeCount && ed.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange(); };
  const restore = () => { ed.current?.focus(); const s = getSelection(); if (saved.current && s) { s.removeAllRanges(); s.addRange(saved.current); } };
  const cmd = (c: string, v?: string) => { restore(); document.execCommand("styleWithCSS", false, "true"); document.execCommand(c, false, v); remember(); sync(); };
  const insert = (h: string) => { restore(); document.execCommand("insertHTML", false, h); remember(); sync(); };
  const size = (im: HTMLImageElement, w: number) => { const px = Math.round(w); im.setAttribute("width", String(px)); im.style.width = `${px}px`; im.style.maxWidth = "100%"; im.style.height = "auto"; im.removeAttribute("height"); tick((x) => x + 1); };
  const align = (im: HTMLImageElement, a: "left" | "center" | "right") => { im.style.display = "block"; im.style.margin = a === "center" ? "14px auto" : a === "right" ? "14px 0 14px auto" : "14px 0"; sync(); };
  const drag = (e: React.PointerEvent) => {
    if (!img) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = img.getBoundingClientRect().width, max = (ed.current?.clientWidth ?? 600) - 32;
    const move = (ev: PointerEvent) => size(img, Math.max(40, Math.min(max, w0 + ev.clientX - x0)));
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); sync(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };

  if (disabled) return <label className="block"><span className="label">{label}</span><textarea className="input font-mono text-[12px]" rows={10} value={html} disabled readOnly /></label>;

  const Btn = ({ title, on, children }: { title: string; on: () => void; children: ReactNode }) => (
    <button type="button" title={title} aria-label={title} className="btn btn-sm min-h-9 min-w-9 shrink-0 px-2" onMouseDown={(e) => e.preventDefault()} onClick={on}>{children}</button>
  );
  const sel = "input h-9 w-auto min-w-0 max-w-full truncate py-0 text-[12px]";

  return (
    <div ref={wrap} className="@container/mail relative min-w-0 max-w-full">
      {name && <input type="hidden" name={name} value={html} />}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="label mb-0">{label}</span>
        <div className="grid w-full min-w-0 grid-cols-3 rounded-xl border border-line bg-surface p-0.5 @[390px]/mail:inline-flex @[390px]/mail:w-auto" role="group" aria-label="Editor view">
          {([["design", "Designer", Palette], ["visual", "Visual", Eye], ["html", "HTML + CSS", Code2]] as const).map(([k, l, I]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-[9px] px-1 py-1 text-[12px] font-semibold transition @[390px]/mail:px-3 ${mode === k ? "bg-ink text-white shadow-sm" : "text-copy hover:text-ink"}`}><I className="hidden size-3.5 shrink-0 @[360px]/mail:block" aria-hidden />{l}</button>
          ))}
        </div>
      </div>

      {mode === "design" ? (
        <PastelDesigner key={resets} value={html} onChange={set} upload={upload} brand={brand} layouts={layouts} kit={kit} onApplyStyle={onApplyStyle} />
      ) : mode === "html" ? (
        <div data-email-editor>
          <EmailToolbar upload={upload} color={color} />
          <textarea className="input font-mono text-[12px]" rows={16} aria-label={label} value={html} onChange={(e) => set(e.target.value)} />
        </div>
      ) : (
        <>
          <div className="mb-1.5 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-gray-50/80 p-1" role="toolbar" aria-label="Formatting">
            <Btn title="Undo" on={() => cmd("undo")}><Undo2 className="h-3.5 w-3.5" /></Btn>
            <Btn title="Redo" on={() => cmd("redo")}><Redo2 className="h-3.5 w-3.5" /></Btn>
            <select aria-label="Text style" className={sel} defaultValue="" onChange={(e) => { if (e.target.value) cmd("formatBlock", e.target.value); e.target.value = ""; }}>
              <option value="">Text style…</option><option value="P">Paragraph</option><option value="H1">Big heading</option><option value="H2">Heading</option><option value="H3">Small heading</option>
            </select>
            <select aria-label="Text size" className={sel} defaultValue="" onChange={(e) => { if (e.target.value) cmd("fontSize", e.target.value); e.target.value = ""; }}>
              <option value="">Size…</option><option value="2">Small</option><option value="3">Normal</option><option value="5">Large</option><option value="6">Huge</option>
            </select>
            <Btn title="Bold" on={() => cmd("bold")}><Bold className="h-3.5 w-3.5" /></Btn>
            <Btn title="Italic" on={() => cmd("italic")}><Italic className="h-3.5 w-3.5" /></Btn>
            <Btn title="Underline" on={() => cmd("underline")}><Underline className="h-3.5 w-3.5" /></Btn>
            <label className="btn btn-sm gap-1 px-2" title="Text colour"><span className="h-3.5 w-3.5 rounded-full border border-line" style={{ background: color }} /><input type="color" defaultValue={color} aria-label="Text colour" className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0" onChange={(e) => cmd("foreColor", e.target.value)} /></label>
            <Btn title="Align left" on={() => cmd("justifyLeft")}><AlignLeft className="h-3.5 w-3.5" /></Btn>
            <Btn title="Centre" on={() => cmd("justifyCenter")}><AlignCenter className="h-3.5 w-3.5" /></Btn>
            <Btn title="Align right" on={() => cmd("justifyRight")}><AlignRight className="h-3.5 w-3.5" /></Btn>
            <Btn title="Bullet list" on={() => cmd("insertUnorderedList")}><List className="h-3.5 w-3.5" /></Btn>
            <Btn title="Numbered list" on={() => cmd("insertOrderedList")}><ListOrdered className="h-3.5 w-3.5" /></Btn>
            <Btn title="Add or change a link" on={() => { restore(); const u = window.prompt("Link address (https://… or {{purchase_link}} for the student's batch)", "{{purchase_link}}"); if (u) cmd("createLink", u); }}><Link2 className="h-3.5 w-3.5" /></Btn>
            <Btn title="Clear formatting" on={() => cmd("removeFormat")}><Eraser className="h-3.5 w-3.5" /></Btn>
            <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
            {upload && (
              <>
                <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
                  const f = e.target.files?.[0]; if (!f) return;
                  setBusy(true);
                  const fd = new FormData(); fd.set("file", f);
                  const r = await upload(undefined, fd).catch(() => ({ error: "Upload failed. Try again." }));
                  setBusy(false); e.target.value = "";
                  if (r && "url" in r && r.url) insert(`<img src="${r.url}" alt="" width="360" style="max-width:100%;height:auto;border-radius:12px;display:block;margin:14px auto">`); else toast(r);
                }} />
                <button type="button" className="btn btn-sm" disabled={busy} onMouseDown={(e) => e.preventDefault()} onClick={() => file.current?.click()}>{busy && <Busy />}<ImageIcon className="h-3.5 w-3.5" />Image</button>
              </>
            )}
            <button type="button" className="btn btn-sm" aria-expanded={icons} onMouseDown={(e) => e.preventDefault()} onClick={() => setIcons(!icons)}><Smile className="h-3.5 w-3.5" />Icons</button>
            <select aria-label="Insert a ready-made block" className={sel} defaultValue="" onChange={(e) => { const b = emailBlocks(color).find(([l]) => l === e.target.value); if (b) insert(b[2]); e.target.value = ""; }}>
              <option value="">Add block…</option>{emailBlocks(color).map(([l]) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select aria-label="Insert a personal field" className={sel} defaultValue="" onChange={(e) => { if (e.target.value) insert(e.target.value); e.target.value = ""; }}>
              <option value="">Personal field…</option>
              <option value="{{first_name|there}}">First name</option><option value="{{name}}">Full name</option><option value="{{course|our courses}}">Batch / course</option>
              <option value="{{exam_link}}">Choose-your-exam link</option><option value="{{purchase_link}}">Purchase link (their batch)</option><option value="{{institute}}">Institute</option><option value="{{score_percent}}">Test score %</option><option value="{{marks}}">Marks</option><option value="{{expiry_date}}">Access expiry date</option>
            </select>
          </div>
          {icons && (
            <div className="mb-1.5 space-y-1.5 rounded-xl border border-line bg-white p-2 shadow-sm" role="group" aria-label="Icons">
              {ICONS.map(([g, list]) => (
                <div key={g} className="flex flex-wrap items-center gap-0.5"><span className="mr-2 w-24 text-[11px] text-mute">{g}</span>
                  {list.map((ic) => <button key={ic} type="button" className="h-8 w-8 rounded-lg text-[18px] hover:bg-gray-100" aria-label={`Insert ${ic}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`<span style="font-size:22px;line-height:1">${ic}</span>&nbsp;`)}>{ic}</button>)}
                </div>
              ))}
            </div>
          )}
          {img && (
            <div className="mb-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-brand/40 bg-indigo-50/60 px-2.5 py-1.5 text-[12px]" role="group" aria-label="Picture size">
              <b className="text-ink">Picture</b>
              <label className="flex min-w-0 max-w-full items-center gap-1.5">Width<input type="range" min={40} max={600} value={Math.round(img.getBoundingClientRect().width)} onChange={(e) => size(img, Number(e.target.value))} onPointerUp={sync} aria-label="Picture width" className="w-32 min-w-0 flex-1" /><span className="w-12 shrink-0 tabular-nums">{Math.round(img.getBoundingClientRect().width)} px</span></label>
              {SIZES.map(([w, l]) => <button key={l} type="button" className="btn btn-sm" onClick={() => { size(img, w); sync(); }}>{l}</button>)}
              <Btn title="Picture left" on={() => align(img, "left")}><AlignLeft className="h-3.5 w-3.5" /></Btn>
              <Btn title="Picture centre" on={() => align(img, "center")}><AlignCenter className="h-3.5 w-3.5" /></Btn>
              <Btn title="Picture right" on={() => align(img, "right")}><AlignRight className="h-3.5 w-3.5" /></Btn>
              <label className="flex min-w-0 flex-wrap items-center gap-1.5">Alt text<input className="input h-9 w-36 min-w-0 max-w-full py-0 text-[12px]" value={img.alt} onChange={(e) => { img.alt = e.target.value; sync(); }} placeholder="Describe the picture" /></label>
              <button type="button" className="btn btn-sm text-red-700" onClick={() => { img.remove(); setImg(null); sync(); }}><Trash2 className="h-3.5 w-3.5" />Remove</button>
            </div>
          )}
          <div className="relative min-w-0 overflow-clip [overflow-clip-margin:8px]">
            <div
              ref={ed} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label} spellCheck
              onFocus={() => { document.execCommand("defaultParagraphSeparator", false, "p"); }}
              onInput={() => { remember(); sync(); }} onKeyUp={remember} onMouseUp={remember} onLoadCapture={() => tick((x) => x + 1)}
              onClick={(e) => { const t = e.target as HTMLElement; setImg(t.tagName === "IMG" ? (t as HTMLImageElement) : null); }}
              className="email-canvas mx-auto min-h-[min(340px,45dvh)] w-full max-w-[640px] overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-white p-3 text-[16px] [overflow-wrap:anywhere] @[400px]/mail:p-4 @[400px]/mail:text-[15px] leading-relaxed text-gray-800 outline-none focus:border-brand [&_a]:text-brand [&_a]:underline [&_h1]:mb-2 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-bold [&_img]:cursor-pointer [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6"
            />
            {rect && img && (
              <div className="pointer-events-none absolute border-2 border-brand" style={{ left: rect.l, top: rect.t, width: rect.w, height: rect.h }}>
                <span role="slider" aria-label="Picture width" aria-valuemin={40} aria-valuemax={Math.max(600, Math.round(rect.w))} aria-valuenow={Math.round(rect.w)} tabIndex={0}
                  onPointerDown={drag} onKeyDown={(e) => {
                    if (!["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp", "Home", "End"].includes(e.key)) return;
                    e.preventDefault();
                    const target = e.key === "Home" ? 40 : e.key === "End" ? 600 : rect.w + (["ArrowLeft", "ArrowDown"].includes(e.key) ? -10 : 10);
                    size(img, Math.max(40, Math.min(600, target)));
                    sync();
                  }} className="pointer-events-auto absolute -bottom-2 -right-2 size-5 touch-none cursor-nwse-resize rounded-full border-2 border-white bg-brand shadow" />
              </div>
            )}
          </div>
          <p className="hint mt-1">Click a picture, then drag its corner dot or use the width slider to stretch or shrink it. Use Personal field to add each student&apos;s name, batch and payment link.</p>
        </>
      )}
      {hint && <p className="hint mt-1">{hint}</p>}
    </div>
  );
}
