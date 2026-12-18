"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Building2, Code2, Copy, Eye, GripVertical, ImagePlus, Loader2, Monitor, Plus, RotateCcw, Smartphone, Trash2, X } from "lucide-react";
import { BRAND_LOGO, LAYOUTS, SHORT_CODES, TILE_COLORS, TILE_ICONS, TONES, isDesigned, pastelDefaults, pastelHtml, readDesign, type Align, type Design, type LayoutOverrides, type Look, type Section, type Style, type TextLook, type Tile, type Tone, styleOf } from "@/lib/pastel";
import { KITS } from "@/lib/pastel-kits";
import { toast, type Result } from "./client";

type Upload = (prev: Result, fd: FormData) => Promise<Result & { url?: string }>;
export type DesignBrand = { name?: string; logo?: string; phone?: string; website?: string; tagline?: string };
type Str = { [K in keyof Design]-?: NonNullable<Design[K]> extends string ? K : never }[keyof Design];

const CODE = /\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi;
const blank = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\{\{[^}]*\}\}|Hi|नमस्ते|,|&nbsp;/g, "").trim().length < 3;

/**
 * Soft Pastel designer: one form of fields (text, price, tiles, helplines, logo) shown in 10 layouts with a live preview.
 * Writes the email HTML through onChange; the fields are saved inside that HTML, so a saved email opens here again.
 */
export function PastelDesigner({ value, onChange, upload, brand = {}, layouts, kit, onApplyStyle }: { value: string; onChange: (html: string) => void; upload?: Upload; brand?: DesignBrand; layouts?: LayoutOverrides; kit?: string; onApplyStyle?: (s: Style) => void }) {
  // A new email starts from the kit that fits where it is used (an automation's trigger and product type).
  const [d, setD] = useState<Design>(() => readDesign(value) ?? { ...pastelDefaults(brand), ...(kit && KITS[kit] ? { ...KITS[kit].d, kit } : {}), logo: brand.logo ? BRAND_LOGO : "" });
  const [live, setLive] = useState(() => isDesigned(value) || blank(value));
  const [view, setView] = useState<"desktop" | "mobile">("desktop"), [codes, setCodes] = useState(false), [busy, setBusy] = useState(false), [h, setH] = useState(900);
  const focused = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; put: (v: string) => void } | null>(null), file = useRef<HTMLInputElement>(null);

  // An empty email opened here becomes this design at once, so saving without touching a field does not save a blank email.
  useEffect(() => { if (live && !isDesigned(value)) onChange(pastelHtml(d, layouts)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (next: Design) => { setD(next); if (live) onChange(pastelHtml(next, layouts)); };
  const put = <K extends keyof Design>(k: K, v: Design[K]) => update({ ...d, [k]: v });
  const hide = d.hide ?? [];
  const showSec = (s: Section, on: boolean) => put("hide", on ? hide.filter((x) => x !== s) : [...hide, s]);
  /** A kit replaces the text, tiles and layout; the logo, brand, phones and footer stay. */
  const useKit = (k: string) => {
    if (!KITS[k] || !window.confirm(`"${KITS[k].label}" का design लगाएँ? Heading, text, tiles और layout बदल जाएँगे; logo, brand, phone numbers और footer वही रहेंगे।`)) return;
    update({ ...pastelDefaults(brand), ...KITS[k].d, kit: k, logo: d.logo, brand: d.brand, phones: d.phones, footerMeta: d.footerMeta, helpLabel: d.helpLabel, appLink: d.appLink, tagline: d.tagline, headAlign: d.headAlign, look: d.look });
  };
  const Switch = (label: ReactNode, on: boolean, set: (v: boolean) => void, key?: string) => (
    <label key={key} className="flex min-w-0 cursor-pointer items-center gap-2 text-[12px] text-copy [overflow-wrap:anywhere]"><input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>
  );
  const tile = (i: number, t: Partial<Tile>) => put("tiles", d.tiles.map((x, j) => (j === i ? { ...x, ...t } : x)));
  const move = <T,>(list: T[], i: number, by: number) => { const l = [...list], j = i + by; if (j < 0 || j >= l.length) return l; [l[i], l[j]] = [l[j], l[i]]; return l; };
  /** Drag a tile onto another tile's place. */
  const drag = useRef<number | null>(null), [over, setOver] = useState<number | null>(null);
  const dropAt = (to: number) => { const from = drag.current; drag.current = null; setOver(null); if (from === null || from === to) return; const l = [...d.tiles]; const [x] = l.splice(from, 1); l.splice(to, 0, x); put("tiles", l); };
  const [pick, setPick] = useState<number | null>(null);

  // Style changes (Look): colour, size, alignment, bold for each text part, and the tiles' and card's look.
  const look = d.look ?? {};
  const setLook = (k: keyof Look, v: Look[keyof Look]) => put("look", { ...look, [k]: v });
  const setText = (k: "heading" | "sub" | "body" | "tileTitle" | "tileSub", v: Partial<TextLook>) => setLook(k, { ...(look[k] ?? {}), ...v });
  const Seg = <V extends string | number,>(label: string, opts: [V, ReactNode][], cur: V | undefined, set: (v: V) => void) => (
    <span className="inline-flex max-w-full flex-wrap rounded-md border border-line bg-white p-0.5" role="radiogroup" aria-label={label}>
      {opts.map(([v, l]) => <button key={String(v)} type="button" role="radio" aria-checked={cur === v} title={String(v)} onClick={() => set(v)} className={`grid h-6 min-w-6 place-items-center rounded px-1 text-[11px] font-semibold ${cur === v ? "bg-ink text-white" : "text-copy hover:text-ink"}`}>{l}</button>)}
    </span>
  );
  const Color = (label: string, cur: string | undefined, base: string, set: (v: string) => void) => (
    <input type="color" aria-label={label} title={label} value={cur || base} onChange={(e) => set(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-line bg-white p-0" />
  );
  const TextRow = (k: "heading" | "sub" | "body" | "tileTitle" | "tileSub", label: string, size: number, color: string, align = true) => {
    const l = look[k] ?? {};
    return (
      <div key={k} className="flex flex-wrap items-center gap-1.5">
        <span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">{label}</span>
        <input type="number" min={8} max={48} aria-label={`${label} size`} title="Size (px)" className="input h-6 w-14 px-1 py-0 text-[12px]" value={l.size ?? ""} placeholder={String(size)} onChange={(e) => setText(k, { size: e.target.value ? Number(e.target.value) : undefined })} />
        {Color(`${label} colour`, l.color, color, (v) => setText(k, { color: v }))}
        {align && Seg<Align>(`${label} alignment`, [["left", <AlignLeft key="l" className="h-3.5 w-3.5" />], ["center", <AlignCenter key="c" className="h-3.5 w-3.5" />], ["right", <AlignRight key="r" className="h-3.5 w-3.5" />]], l.align, (v) => setText(k, { align: v }))}
        {Seg<string>(`${label} weight`, [["on", <b key="b">B</b>], ["off", <span key="n">N</span>]], l.bold === undefined ? undefined : l.bold ? "on" : "off", (v) => setText(k, { bold: v === "on" }))}
      </div>
    );
  };

  // A short code goes where the cursor was in the last field used.
  const insert = (code: string) => {
    const f = focused.current;
    if (!f || !f.el.isConnected) return toast({ error: "पहले किसी field में click करें, फिर short code चुनें।" });
    const { el } = f, a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    f.put(el.value.slice(0, a) + code + el.value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + code.length, a + code.length); });
  };
  const track = (put: (v: string) => void) => ({ onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { focused.current = { el: e.currentTarget, put }; } });
  const inp = "input h-8 py-1 text-[12.5px]";
  // Plain functions, not components: a component made inside render would remount its input on every key press.
  const F = ({ k, label, area, hint, ph }: { k: Str; label: string; area?: boolean; hint?: ReactNode; ph?: string }) => (
    <label key={k} className="block min-w-0">
      <span className="mb-0.5 block text-[11.5px] font-semibold text-copy">{label}</span>
      {area
        ? <textarea className="input py-1.5 text-[12.5px]" rows={k === "body" ? 4 : 2} value={d[k] ?? ""} placeholder={ph} onChange={(e) => put(k, e.target.value)} {...track((v) => put(k, v))} />
        : <input className={inp} value={d[k] ?? ""} placeholder={ph} onChange={(e) => put(k, e.target.value)} {...track((v) => put(k, v))} />}
      {hint && <span className="mt-0.5 block text-[11px] text-mute">{hint}</span>}
    </label>
  );
  const Group = ({ title, children, note }: { title: string; children: ReactNode; note?: string }) => (
    <section key={title} className="min-w-0 space-y-2 border-t border-line pt-3 [overflow-wrap:anywhere] first:border-0 first:pt-0">
      <h4 className="text-[12px] font-bold text-ink">{title}{note && <span className="ml-1.5 font-normal text-mute">{note}</span>}</h4>{children}
    </section>
  );

  // Preview: sample values for the short codes, or the short codes themselves highlighted.
  const logoUrl = brand.logo ?? "";
  const html = pastelHtml(d, layouts).split('src="/brand-logo.png"').join(`src="${logoUrl.replace(/"/g, "")}"`);
  const sample: Record<string, string> = { first_name: "रोहित", name: "रोहित शर्मा", email: "rohit@example.com", institute: brand.name ?? "", amount: "699", purchase_link: "#pay" };
  const shown = codes
    ? html.replace(/>([^<]+)</g, (_m, t: string) => `>${t.replace(CODE, '<mark style="background:#FEF3C7;color:#92400E;border-radius:4px;padding:0 2px">$&</mark>')}<`)
    : html.replace(CODE, (_m, k: string, fb?: string) => sample[k.toLowerCase()] || (fb ?? "").trim() || `[${k}]`);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>${shown}</body></html>`;

  return (
    <div className="@container min-w-0 space-y-2.5" data-pastel-designer>
      {!live && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          <span>इस email में पहले से content है। Design इस्तेमाल करने पर वो content इस design से बदल जाएगा।</span>
          <button type="button" className="btn-primary btn-sm" onClick={() => { setLive(true); onChange(pastelHtml(d)); }}>Use this design</button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-gray-50/70 p-2">
        <label className="flex w-full min-w-0 flex-col gap-1 text-[12px] font-semibold text-ink @md:flex-row @md:items-center @md:gap-2">Template type
          <select className="input h-10 w-full min-w-0 truncate py-0 text-[12.5px] @md:flex-1" value="" onChange={(e) => { useKit(e.target.value); e.target.value = ""; }} aria-label="Template type">
            <option value="">{d.kit && KITS[d.kit] ? KITS[d.kit].label : "चुनें…"}</option>
            {[...new Set(Object.values(KITS).map((x) => x.group))].map((g) => <optgroup key={g} label={g}>{Object.entries(KITS).filter(([, x]) => x.group === g).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</optgroup>)}
          </select>
        </label>
        <span className="text-[11px] text-mute">Automation / product के हिसाब से design, tiles और text एक click में।</span>
      </div>
      <div className="flex max-w-full gap-1.5 overflow-x-auto overscroll-x-contain pb-1" role="tablist" aria-label="Layout">
        {LAYOUTS.map((l, i) => (
          <button key={l} type="button" role="tab" aria-selected={d.layout === i + 1} onClick={() => put("layout", i + 1)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition ${d.layout === i + 1 ? "bg-ink text-white shadow-sm" : "border border-line bg-white text-copy hover:text-ink"}`}>{i + 1}. {l}</button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 @4xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3 rounded-2xl border border-line bg-white p-3 @4xl:max-h-[80vh] @4xl:overflow-y-auto">
          <section className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5">
            <h4 className="mb-1 text-[12px] font-bold text-ink">Short codes <span className="font-normal text-mute">— field में click करें, फिर code चुनें</span></h4>
            <div className="flex flex-wrap gap-1">
              {SHORT_CODES.map(([c, l]) => (
                <button key={c} type="button" title={l} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c)}
                  className="rounded-md border border-indigo-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-indigo-700 hover:bg-indigo-100">{c}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-mute">हर Student के लिए भेजते समय अपने-आप भरते हैं। <b>|</b> के बाद वाला text तब दिखता है जब value खाली हो। Pay button में <code>{"{{purchase_link}}"}</code> और Unsubscribe link अपने-आप लगते हैं।</p>
          </section>

          {Group({ title: "दिखाएँ / छिपाएँ", children: <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 @[330px]:grid-cols-2">
            {([["logo", "Logo + name"], ["badge", "Tag badge"], ["alert", "Alert badge"], ["price", "Batch & price box"], ["pay_note", "UPI / QR note"], ["tiles", "Tiles"], ["motivation", "Motivation bar"], ["steps", "3 Steps"], ["helplines", "Helplines"]] as [Section, string][]).map(([s, l]) => Switch(l, !hide.includes(s), (on) => showSec(s, on), s))}
            {Switch("Coupon box ({{offer_code}})", !!d.coupon, (on) => put("coupon", on), "coupon")}
            {Switch("Live timer", !!d.timer, (on) => put("timer", on), "timer")}
          </div> })}

          {Group({ title: "Logo", children: <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="grid h-12 w-24 place-items-center overflow-hidden rounded-lg border border-line bg-gray-50">
                {d.logo && (d.logo !== BRAND_LOGO || logoUrl) ? <img src={d.logo === BRAND_LOGO ? logoUrl : d.logo} alt="Logo" className="max-h-11 max-w-[88px]" /> : <span className="text-[11px] text-mute">No logo</span>}
              </div>
              <button type="button" className="btn btn-sm" aria-pressed={d.logo === BRAND_LOGO} onClick={() => put("logo", BRAND_LOGO)} title="Settings वाला logo, भेजते समय अपने-आप"><Building2 className="h-3.5 w-3.5" />Business logo</button>
              {upload && (
                <>
                  <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
                    const f = e.target.files?.[0]; if (!f) return;
                    setBusy(true); const fd = new FormData(); fd.set("file", f);
                    const r = await upload(undefined, fd).catch(() => ({ error: "Upload failed. Try again." }));
                    setBusy(false); e.target.value = "";
                    if (r && "url" in r && r.url) put("logo", r.url); else toast(r);
                  }} />
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => file.current?.click()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}Upload</button>
                </>
              )}
              {d.logo && <button type="button" className="btn btn-sm" onClick={() => put("logo", "")}><X className="h-3.5 w-3.5" />Remove</button>}
            </div>
          </> })}

          {Group({ title: "Top", children: <>
            <div className="grid grid-cols-1 gap-2 @[330px]:grid-cols-2">{F({ k: "brand", label: "Business name (logo के right में)" })}{F({ k: "tagline", label: "Tagline (name के नीचे)", ph: "India's Premier Defence Coaching" })}</div>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-copy">Logo + name की जगह {Seg<Align>("Header alignment", [["left", "Left"], ["center", "Center"]], d.headAlign ?? "left", (v) => put("headAlign", v))}</div>
            {F({ k: "order", label: "Tag (badge)", ph: "खाली = badge नहीं दिखेगा" })}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">{F({ k: "alert", label: "Alert badge (icon ke saath)", ph: "खाली = नहीं दिखेगा", hint: "जैसे Payment Failed, Demo Booked, Offer Ending" })}
              <div className="flex gap-1 pb-5" role="radiogroup" aria-label="Badge colour">{(Object.keys(TONES) as Tone[]).map((t) => <button key={t} type="button" role="radio" aria-checked={(d.alertTone ?? "red") === t} aria-label={t} title={t} onClick={() => put("alertTone", t)} className={`h-6 w-6 rounded-full border-2 ${(d.alertTone ?? "red") === t ? "border-ink" : "border-white"}`} style={{ background: TONES[t][2] }} />)}</div></div>
            <div className="grid grid-cols-1 gap-2 @[330px]:grid-cols-2">{F({ k: "h1Plain", label: "Heading" })}{F({ k: "h1Grad", label: "Heading (colour part)" })}</div>
            {F({ k: "sub", label: "Message", area: true })}
            {F({ k: "body", label: "Body paragraphs (हर line एक paragraph)", area: true, hint: "<b>bold</b> लिख सकते हैं।" })}
          </> })}

          {Group({ title: "Batch & price", children: <>
            {F({ k: "batchTitle", label: "Batch title" })}
            {F({ k: "batchExams", label: "Exams / sub line" })}
            <div className="grid grid-cols-1 gap-2 @[330px]:grid-cols-3">{F({ k: "price", label: "Price" })}{F({ k: "mrp", label: "MRP (cut)" })}{F({ k: "off", label: "Discount" })}</div>
            {d.layout === 4 && F({ k: "offerLabel", label: "Offer label" })}
          </> })}

          {Group({ title: "Buttons", children: <>
            {F({ k: "ctaPrimary", label: "Pay button" })}
            {F({ k: "ctaLink", label: "Pay button link", ph: "खाली = {{purchase_link}}", hint: <>खाली छोड़ें तो Student के अपने Batch का payment link (<code>{"{{purchase_link}}"}</code>)। या <code>{"{{exam_link}}"}</code> / https://… लिखें।</> })}
            <div className="grid grid-cols-1 gap-2 @[330px]:grid-cols-2">{F({ k: "ctaSecondary", label: "Second button", ph: "खाली = नहीं दिखेगा" })}{F({ k: "appLink", label: "Second button link", ph: "https://…", hint: "खाली हो तो second button नहीं दिखेगा। जिस Student का payment link नहीं है, उसका Pay button भी यहीं जाएगा।" })}</div>
            {Switch(<><img src="/email-icons/play.png" alt="" className="h-4 w-4" />Second button पर Google Play icon</>, d.playIcon, (on) => put("playIcon", on), "play")}
            {F({ k: "micro", label: "Payment note (• से अलग करें, हर हिस्से को icon मिलेगा)", hint: "UPI, QR, PhonePe/GPay/Paytm, Card और तुरंत वाले हिस्सों को अपने-आप icon मिलता है।" })}
          </> })}

          {Group({ title: `Tiles (${d.tiles.length})`, children: <>
            {d.tiles.map((t, i) => (
              <div key={i} draggable onDragStart={(e) => { drag.current = i; e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { drag.current = null; setOver(null); }}
                onDragOver={(e) => { if (drag.current === null) return; e.preventDefault(); if (over !== i) setOver(i); }} onDrop={(e) => { e.preventDefault(); dropAt(i); }}
                className={`space-y-1.5 rounded-xl border bg-gray-50/70 p-2 transition ${over === i && drag.current !== i ? "border-indigo-400 ring-2 ring-indigo-200" : "border-line"}`}>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-mute" aria-label="Drag to move" />
                  <button type="button" aria-label={`Tile ${i + 1} icon`} aria-expanded={pick === i} title="Icon बदलें" onClick={() => setPick(pick === i ? null : i)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full ring-offset-1 hover:ring-2 hover:ring-indigo-300" style={{ background: `linear-gradient(135deg,${TILE_COLORS[t.color]?.[1]},${TILE_COLORS[t.color]?.[0]})` }}>
                    <img src={`/email-icons/tile-${t.icon}.png`} alt="" className="h-3.5 w-3.5" />
                  </button>
                  <select aria-label={`Tile ${i + 1} colour`} className="input h-7 w-auto py-0 text-[12px]" value={t.color} onChange={(e) => tile(i, { color: e.target.value })}>{Object.keys(TILE_COLORS).map((x) => <option key={x}>{x}</option>)}</select>
                  <span className="ml-auto flex">
                    <button type="button" className="btn btn-sm px-1.5" aria-label="Move up" disabled={!i} onClick={() => put("tiles", move(d.tiles, i, -1))}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" className="btn btn-sm px-1.5" aria-label="Move down" disabled={i === d.tiles.length - 1} onClick={() => put("tiles", move(d.tiles, i, 1))}><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" className="btn btn-sm px-1.5 text-red-700" aria-label={`Remove tile ${i + 1}`} onClick={() => put("tiles", d.tiles.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
                {pick === i && (
                  <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-white p-1.5" role="radiogroup" aria-label={`Tile ${i + 1} icons`}>
                    {TILE_ICONS.map((x) => <button key={x} type="button" role="radio" aria-checked={t.icon === x} aria-label={x} title={x} onClick={() => { tile(i, { icon: x }); setPick(null); }} className={`grid h-7 w-7 place-items-center rounded-full ${t.icon === x ? "ring-2 ring-ink ring-offset-1" : ""}`} style={{ background: `linear-gradient(135deg,${TILE_COLORS[t.color]?.[1]},${TILE_COLORS[t.color]?.[0]})` }}><img src={`/email-icons/tile-${x}.png`} alt="" className="h-3.5 w-3.5" /></button>)}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-1.5 @[330px]:grid-cols-2">
                  <input className={inp} aria-label={`Tile ${i + 1} title`} placeholder="Title" value={t.title} onChange={(e) => tile(i, { title: e.target.value })} {...track((v) => tile(i, { title: v }))} />
                  <input className={inp} aria-label={`Tile ${i + 1} sub`} placeholder="Sub line" value={t.sub} onChange={(e) => tile(i, { sub: e.target.value })} {...track((v) => tile(i, { sub: v }))} />
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => put("tiles", [...d.tiles, { icon: "star", color: Object.keys(TILE_COLORS)[d.tiles.length % 9], title: "New feature", sub: "छोटी line" }])}><Plus className="h-3.5 w-3.5" />Add tile</button>
            <p className="text-[11px] text-mute">Tile को पकड़कर ऊपर-नीचे खींचें (या तीर से)। Icon पर click करके बदलें।</p>
            {F({ k: "motivation", label: "Mint motivation bar", ph: "खाली = नहीं दिखेगा" })}
          </> })}

          {Group({ title: "Style", note: "— रंग, size, alignment, bold, spacing", children: <>
            {TextRow("heading", "Heading", 26, "#0F172A")}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">Heading रंगीन भाग</span>{Color("Heading colour part", look.accent, "#4F46E5", (v) => setLook("accent", v))}<span className="text-[11px] text-mute">{look.accent ? "" : "अभी gradient"}</span></div>
            {TextRow("sub", "Message", 13, "#475569")}
            {TextRow("body", "Body", 13.5, "#334155")}
            {TextRow("tileTitle", "Tile title", 12.5, "#0F172A", false)}
            {TextRow("tileSub", "Tile sub line", 11, "#64748B", false)}
            <div className="flex flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">Tiles</span>
              {Color("Tile background", look.tileBg, "#FFFFFF", (v) => setLook("tileBg", v))}{Color("Tile border", look.tileBorder, "#D5DEEA", (v) => setLook("tileBorder", v))}
              {Seg<"pill" | "card">("Tile shape", [["pill", "Pill"], ["card", "Card"]], look.tileShape ?? "pill", (v) => setLook("tileShape", v))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">Computer पर</span>
              {Seg<number>("Tiles per row", [[1, "1"], [2, "2"], [3, "3"]], look.cols ?? 2, (v) => setLook("cols", v))}<span className="text-[11px] text-mute">tiles एक line में (Mobile पर हमेशा 1)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">Spacing</span>
              <label className="flex items-center gap-1 text-[11px] text-mute">Tiles के बीच<input type="number" min={0} max={30} className="input h-6 w-14 px-1 py-0 text-[12px]" value={look.gap ?? ""} placeholder="10" onChange={(e) => setLook("gap", e.target.value ? Number(e.target.value) : undefined)} /></label>
              <label className="flex items-center gap-1 text-[11px] text-mute">Card padding<input type="number" min={8} max={48} className="input h-6 w-14 px-1 py-0 text-[12px]" value={look.pad ?? ""} placeholder="24" onChange={(e) => setLook("pad", e.target.value ? Number(e.target.value) : undefined)} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11.5px] font-semibold text-copy">Pay button</span>{Color("Pay button colour", look.button, "#2563EB", (v) => setLook("button", v))}<span className="text-[11px] text-mute">{look.button ? "" : "अभी gradient"}</span></div>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(look).length > 0 && <button type="button" className="btn btn-sm" onClick={() => put("look", {})}><RotateCcw className="h-3.5 w-3.5" />Style reset</button>}
              {onApplyStyle && <button type="button" className="btn btn-sm" title="Colours, sizes, alignment, tiles (with their text), button and header of this email on every automation email; headings and messages stay as they are" onClick={() => onApplyStyle(styleOf(d))}><Copy className="h-3.5 w-3.5" />यह style सब automation emails पर लगाएँ</button>}
            </div>
          </> })}

          {d.layout === 5 && (
            Group({ title: "3 Steps", note: "(Layout 5)", children: <>
              {d.steps.map(([a, b], i) => (
                <div key={i} className="grid grid-cols-1 gap-1.5 @[330px]:grid-cols-2">
                  <input className={inp} aria-label={`Step ${i + 1} title`} value={a} onChange={(e) => put("steps", d.steps.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} {...track((v) => put("steps", d.steps.map((s, j) => (j === i ? [v, s[1]] : s))))} />
                  <input className={inp} aria-label={`Step ${i + 1} sub`} value={b} onChange={(e) => put("steps", d.steps.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} {...track((v) => put("steps", d.steps.map((s, j) => (j === i ? [s[0], v] : s))))} />
                </div>
              ))}
            </> })
          )}
          {d.layout === 10 && Group({ title: "Refund box", note: "(Layout 10)", children: <><div className="grid grid-cols-1 gap-2 @[330px]:grid-cols-2">{F({ k: "refundTitle", label: "Title" })}{F({ k: "refundSub", label: "Text" })}</div></> })}

          {Group({ title: "Helplines & footer", children: <>
            {F({ k: "helpLabel", label: "Helpline label" })}
            {d.phones.map((p, i) => (
              <div key={i} className="flex gap-1.5">
                <input className={inp} aria-label={`Helpline ${i + 1}`} inputMode="tel" placeholder="Mobile number" value={p} onChange={(e) => put("phones", d.phones.map((x, j) => (j === i ? e.target.value : x)))} />
                <button type="button" className="btn btn-sm px-1.5 text-red-700" aria-label={`Remove helpline ${i + 1}`} onClick={() => put("phones", d.phones.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            {d.phones.length < 4 && <button type="button" className="btn btn-sm" onClick={() => put("phones", [...d.phones, ""])}><Plus className="h-3.5 w-3.5" />Add helpline</button>}
            {F({ k: "footerMeta", label: "Footer line", hint: "Unsubscribe link इसके साथ अपने-आप जुड़ता है।" })}
          </> })}
        </div>

        <div className="min-w-0 @4xl:sticky @4xl:top-2 @4xl:self-start">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex min-w-0 max-w-full rounded-xl border border-line bg-surface p-0.5" role="group" aria-label="Preview size">
              {([["desktop", "Desktop", Monitor], ["mobile", "Mobile", Smartphone]] as const).map(([k, l, I]) => (
                <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold @[360px]:px-3 ${view === k ? "bg-ink text-white" : "text-copy hover:text-ink"}`}><I className="h-3.5 w-3.5" />{l}</button>
              ))}
            </div>
            <div className="inline-flex min-w-0 max-w-full rounded-xl border border-line bg-surface p-0.5" role="group" aria-label="Preview text">
              {([[false, "Sample student", Eye], [true, "Short codes", Code2]] as const).map(([k, l, I]) => (
                <button key={l} type="button" aria-pressed={codes === k} onClick={() => setCodes(k)} className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold @[360px]:px-3 ${codes === k ? "bg-ink text-white" : "text-copy hover:text-ink"}`}><I className="h-3.5 w-3.5" />{l}</button>
              ))}
            </div>
          </div>
          <div className="email-canvas mx-auto overflow-hidden rounded-[20px] border border-line bg-[#F6F7FB] transition-[max-width] duration-300" style={{ maxWidth: view === "mobile" ? 375 : 640 }}>
            <iframe title="Email preview" srcDoc={doc} sandbox="allow-same-origin" className="block w-full border-0" style={{ height: h }}
              onLoad={(e) => { const b = e.currentTarget.contentDocument?.documentElement; if (b) setH(Math.max(300, b.scrollHeight + 8)); }} />
          </div>
          <p className="hint mt-1">Design view इन fields से email दोबारा बनाता है; Visual / HTML में किए गए बदलाव यहाँ edit करने पर हट जाते हैं।</p>
        </div>
      </div>
    </div>
  );
}
