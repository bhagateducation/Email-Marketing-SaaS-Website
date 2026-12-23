"use client";
import { Busy } from "@/components/shell/progress";
import { useRef, useState } from "react";
import { Columns2, Heading, Image as ImageIcon, Minus, MousePointerClick, Sparkles, Ticket, Timer } from "@/components/ico";
import { liveTimer } from "@/lib/email-templates";
import { toast, type Result } from "./client";

type Upload = (prev: Result, fd: FormData) => Promise<Result & { url?: string }>;

/** Puts HTML at the cursor of the nearest email textarea and tells React about it (works for plain and controlled fields). */
function insert(from: HTMLElement, html: string) {
  const ta = from.closest("[data-email-editor]")?.querySelector("textarea");
  if (!ta) return;
  const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? start;
  const next = ta.value.slice(0, start) + html + ta.value.slice(end);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, next);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  ta.focus();
  ta.setSelectionRange(start + html.length, start + html.length);
}

/** Ready-made email blocks in your business's colour (used by the HTML toolbar and the visual editor). */
export function emailBlocks(color: string): [string, typeof Heading, string][] {
  return [
    ["Heading", Heading, `<h2 style="color:${color};font-size:22px;line-height:1.3;margin:0 0 10px">Your heading here</h2>\n`],
    ["Button", MousePointerClick, `<p style="text-align:center;margin:22px 0"><a href="{{purchase_link}}" style="background-color:${color};color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">Join now</a></p>\n`],
    ["Highlight", Sparkles, `<div style="background-color:${color}14;border:1px solid ${color}40;border-radius:10px;padding:14px 16px;margin:16px 0"><p style="margin:0"><b>Why join:</b> live classes, notes and full mock tests.</p></div>\n`],
    ["Coupon", Ticket, `<div style="border:2px dashed ${color};border-radius:12px;padding:16px;margin:18px 0;text-align:center"><p style="margin:0 0 4px;font-size:13px;color:#6b7280">Use code</p><p style="margin:0;font-size:24px;font-weight:bold;color:${color}">SAVE20</p><p style="margin:4px 0 0;font-size:12px;color:#6b7280">Valid till Sunday</p></div>\n`],
    ["2 columns", Columns2, `<table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0"><tr><td width="50%" style="padding:0 8px 0 0;vertical-align:top"><p style="margin:0"><b>Live classes</b><br>Daily doubt sessions</p></td><td width="50%" style="padding:0 0 0 8px;vertical-align:top"><p style="margin:0"><b>Mock tests</b><br>All-India ranking</p></td></tr></table>\n`],
    ["Live timer", Timer, `${liveTimer(color)}\n`],
    ["Divider", Minus, `<hr style="border:0;border-top:1px solid #e6e9f2;margin:22px 0">\n`],
  ];
}

/** Toolbar above an email's HTML: images, buttons, coloured boxes and personal fields, in your business's colour. */
export function EmailToolbar({ upload, color = "#4f46e5" }: { upload?: Upload; color?: string }) {
  const bar = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = (html: string) => bar.current && insert(bar.current, html);
  const blocks = emailBlocks(color);
  return (
    <div ref={bar} className="mb-1.5 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-gray-50/80 p-1" role="toolbar" aria-label="Email blocks">
      {upload && (
        <>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            const fd = new FormData(); fd.set("file", f);
            const r = await upload(undefined, fd).catch(() => ({ error: "Upload failed. Try again." }));
            setBusy(false); e.target.value = "";
            if (r && "url" in r && r.url) add(`<img src="${r.url}" alt="" width="560" style="max-width:100%;height:auto;border-radius:12px;display:block;margin:14px 0">\n`);
            else toast(r);
          }} />
          <button type="button" className="btn btn-sm min-h-9 px-2.5" disabled={busy} onClick={() => file.current?.click()}>{busy && <Busy />}<ImageIcon className="h-3.5 w-3.5" />Image</button>
        </>
      )}
      {blocks.map(([l, Icon, html]) => <button key={l} type="button" className="btn btn-sm min-h-9 px-2.5" onClick={() => add(html)}><Icon className="h-3.5 w-3.5" />{l}</button>)}
      <select aria-label="Insert a personal field" className="input h-9 w-auto min-w-0 max-w-full truncate py-0 text-[12px]" value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
        <option value="">Personal field…</option>
        <option value="{{first_name|there}}">First name</option><option value="{{name}}">Full name</option><option value="{{course|our courses}}">Course</option>
        <option value="{{exam_link}}">Choose-your-exam link</option><option value="{{purchase_link}}">Purchase link</option><option value="{{institute}}">Institute</option><option value="{{score_percent}}">Test score %</option><option value="{{expiry_date}}">Access expiry date</option>
      </select>
    </div>
  );
}
