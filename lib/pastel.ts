// Soft Pastel email designs: 10 layouts built from one set of fields (text, price, tiles, helplines, logo).
// Output is a body fragment for the normal send pipeline: tables + inline CSS, one <style> block (kept in <head> at send time),
// icons as hosted PNGs (Gmail does not show inline SVG). {{short_codes}} stay in the text and are filled per student when sent.
// The fields are saved inside the email (hidden div, base64 JSON), so the designer can open a saved email again.
// Every layout is HTML with [[tokens]] (LAYOUT_CODE). The platform owner can replace any layout's code or the shared CSS
// (Admin → Email layouts); pastelHtml takes those overrides.

export type Tile = { icon: string; color: string; title: string; sub: string };
export type Tone = "red" | "green" | "amber" | "blue";
/** Sections a switch in the designer can hide. */
export const SECTIONS = ["logo", "badge", "alert", "price", "pay_note", "tiles", "motivation", "steps", "helplines"] as const;
export type Section = (typeof SECTIONS)[number];
export type Design = {
  layout: number; kit?: string; logo: string; brand: string; order: string; alert: string; alertTone?: Tone; h1Plain: string; h1Grad: string; sub: string; body?: string;
  batchTitle: string; batchExams: string; price: string; mrp: string; off: string; offerLabel: string; coupon?: boolean; timer?: boolean;
  ctaPrimary: string; ctaLink?: string; ctaSecondary: string; appLink: string; playIcon: boolean; micro: string;
  tiles: Tile[]; motivation: string; steps: [string, string][]; refundTitle: string; refundSub: string;
  helpLabel: string; phones: string[]; footerMeta: string; hide?: Section[];
  /** Line under the business name, next to the logo ("India's Premier Defence Coaching"). */
  tagline?: string; headAlign?: Align; look?: Look;
};
export type Align = "left" | "center" | "right";
export type TextLook = { size?: number; color?: string; align?: Align; bold?: boolean };
/** Style changes made in the designer. Anything left out keeps the layout's own look. */
export type Look = {
  heading?: TextLook; accent?: string; sub?: TextLook; body?: TextLook; tileTitle?: TextLook; tileSub?: TextLook;
  tileBg?: string; tileBorder?: string; tileShape?: "pill" | "card"; cols?: number; gap?: number; pad?: number; button?: string;
};
export type LayoutOverrides = { css?: string; layouts?: Record<string, string> };

export const LAYOUTS = ["Classic Centered", "Split Ticket", "Ultra Compact", "Offer Coupon", "3-Step Flow", "Urgency Strip", "Feature Grid", "Order Receipt", "App Sheet", "Pastel Bento"];
export const TILE_ICONS = ["x", "video", "check", "chat", "zap", "grad", "shield", "book", "trophy", "clock", "star", "users", "gift", "target", "award", "file", "pdf", "percent", "headset", "calendar", "rupee", "mobile", "rocket", "live", "phone"];
/** name: [solid, light end of the gradient, glow] */
export const TILE_COLORS: Record<string, [string, string, string]> = {
  blue: ["#2563EB", "#3B82F6", "rgba(37,99,235,0.40)"], green: ["#16A34A", "#22C55E", "rgba(22,163,74,0.40)"], purple: ["#6D28D9", "#8B5CF6", "rgba(109,40,217,0.40)"],
  orange: ["#EA580C", "#F97316", "rgba(234,88,12,0.40)"], pink: ["#DB2777", "#EC4899", "rgba(219,39,119,0.40)"], teal: ["#0D9488", "#14B8A6", "rgba(13,148,136,0.40)"],
  red: ["#E11D48", "#FB7185", "rgba(225,29,72,0.40)"], indigo: ["#4F46E5", "#6366F1", "rgba(79,70,229,0.40)"], amber: ["#D97706", "#F59E0B", "rgba(217,119,6,0.40)"],
};
/** Alert badge colours: [background, border, icon circle, text, icon]. */
export const TONES: Record<Tone, [string, string, string, string, string]> = {
  red: ["#FEF2F2", "#FECACA", "#DC2626", "#B91C1C", "x"], green: ["#ECFDF5", "#A7F3D0", "#16A34A", "#047857", "check"],
  amber: ["#FFFBEB", "#FDE68A", "#D97706", "#B45309", "clock"], blue: ["#EFF6FF", "#BFDBFE", "#2563EB", "#1D4ED8", "star"],
};
/** The business logo saved in Settings, filled in when the email is sent (and in previews). */
export const BRAND_LOGO = "brand";

/** Short codes the designer offers. Each is filled for every student at send time; text after | shows when the value is missing. */
export const SHORT_CODES: [string, string][] = [
  ["{{first_name|दोस्त}}", "Student का पहला नाम"], ["{{name}}", "पूरा नाम"], ["{{email}}", "Student का Email"], ["{{course|आपका Batch}}", "Batch / Course का नाम"],
  ["{{institute}}", "आपके Institute का नाम"], ["{{amount}}", "Payment की राशि"], ["{{offer}}", "Offer का नाम"], ["{{offer_code}}", "Coupon Code"],
  ["{{expiry_date|जल्द}}", "Offer / Access की Last Date"], ["{{event_date}}", "Class / Event की Date"], ["{{test_title|Test}}", "Test का नाम"],
  ["{{marks}}", "Test में मिले Marks"], ["{{total_marks}}", "Test के कुल Marks"], ["{{score_percent}}", "Test Score %"], ["{{purchase_link}}", "Payment link (Pay button में अपने-आप)"],
];

// ---------------------------------------------------------------- tiles for each product type
const t = (icon: string, color: string, title: string, sub: string): Tile => ({ icon, color, title, sub });
export const PRODUCT_TILES: Record<string, Tile[]> = {
  course: [t("video", "blue", "Live + Recorded", "जीरो से क्लासेस"), t("check", "green", "Free Test & PDF", "Ranking + Mock"), t("chat", "purple", "24×7 Support", "Doubt Group"),
    t("zap", "orange", "Instant Active", "UPI & QR Payment"), t("grad", "pink", "Exam Focused", "हर Exam की तैयारी"), t("shield", "teal", "Safe Refund", "24–48 घंटे में")],
  test: [t("file", "blue", "Full Mock Tests", "Latest Exam Pattern"), t("trophy", "amber", "All India Rank", "हर Test के बाद"), t("check", "green", "Detailed Solutions", "हर सवाल का हल"),
    t("target", "purple", "Topic Analysis", "कहाँ Marks कटे"), t("pdf", "pink", "PDF + PYQ", "Download करें"), t("zap", "orange", "Instant Unlock", "Payment के तुरंत बाद")],
  digital: [t("pdf", "blue", "Instant Download", "Payment के तुरंत बाद"), t("mobile", "green", "App में खोलें", "कभी भी, कहीं भी"), t("book", "purple", "Exam Ready Notes", "आसान भाषा में"),
    t("shield", "teal", "Safe Payment", "UPI / Card / QR")],
  other: [t("zap", "blue", "Instant Access", "Payment के तुरंत बाद"), t("shield", "green", "Safe Payment", "UPI / Card / QR"), t("headset", "purple", "Support Team", "हर सवाल का जवाब"),
    t("star", "amber", "Trusted by Students", "हज़ारों Students")],
};

export function pastelDefaults(b: { name?: string; logo?: string; phone?: string; website?: string; tagline?: string } = {}): Design {
  const site = b.website ? (/^https?:\/\//i.test(b.website) ? b.website : `https://${b.website}`) : "";
  return {
    layout: 1, logo: b.logo ?? "", brand: "{{institute}}", order: "", alert: "Payment Failed", alertTone: "red", h1Plain: "पेमेंट पूरा", h1Grad: "नहीं हो पाया!",
    sub: "नमस्ते {{first_name|दोस्त}}, चिंता न करें — अगर पैसे कट गए हैं, तो 24–48 घंटे में आपके अकाउंट में Refund हो जाएंगे।", body: "",
    batchTitle: "{{course|आपका Batch}}", batchExams: "Army GD • TDN • WMP • Nursing • Tech • Clerk", price: "₹699/-", mrp: "₹1099/-", off: "36% OFF", offerLabel: "LOCKED OFFER PRICE",
    coupon: false, timer: false, ctaPrimary: "पेमेंट दोबारा पूरा करें — ₹699/-", ctaLink: "", ctaSecondary: "App Download करें", appLink: site, playIcon: true,
    micro: "UPI • PhonePe • GPay • Paytm • QR से तुरंत एक्टिवेट",
    tiles: PRODUCT_TILES.course.map((x) => ({ ...x })),
    motivation: "अगर लक्ष्य Defence Exam में Selection का है, तो अपनी सीट अभी लॉक करें!",
    steps: [["नीचे क्लिक करें", "Retry लिंक खोलें"], ["UPI / QR से पे करें", "सिर्फ ₹699/- (36% OFF)"], ["तुरंत क्लासेस शुरू", "My Course में Add"]],
    refundTitle: "Safe Refund", refundSub: "24–48 घंटे में — 100% सुरक्षित रिफंड।",
    helpLabel: "मदद चाहिए? कॉल करें (9:00 AM – 6:00 PM)", phones: b.phone ? [b.phone] : [], footerMeta: `${b.name || "{{institute}}"}`, hide: [],
    tagline: b.tagline ?? "", headAlign: "left", look: {},
  };
}

// ---------------------------------------------------------------- saving the fields inside the email
const b64 = (s: string) => { const u = new TextEncoder().encode(s); let x = ""; for (const c of u) x += String.fromCharCode(c); return btoa(x); };
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
export const isDesigned = (html: string) => html.includes("ep-design");
/** The designer fields saved in an email, or null when the email was not made with the designer. */
export function readDesign(html: string): Design | null {
  const tag = html.match(/<div[^>]*ep-design[^>]*>/)?.[0], v = tag?.match(/title="([A-Za-z0-9+/=]+)"/)?.[1];
  if (!v) return null;
  try { const d = JSON.parse(unb64(v)); return d && typeof d === "object" && Array.isArray(d.tiles) ? { ...pastelDefaults(), ...d } : null; } catch { return null; }
}
/** The look of an email (colours, sizes, alignment, header) without its words, to copy onto other emails. */
/** Tiles are copied too, so every email shows the same course highlights. */
export type Style = Pick<Design, "look" | "headAlign" | "tagline"> & { tiles?: Tile[] };
export const styleOf = (d: Design): Style => ({ look: d.look ?? {}, headAlign: d.headAlign, tagline: d.tagline, tiles: d.tiles });
/** The same email with another email's style; emails not made with the designer stay as they are. */
export function restyle(html: string, s: Style, over: LayoutOverrides = {}) {
  const d = readDesign(html);
  return d ? pastelHtml({ ...d, look: s.look ?? {}, headAlign: s.headAlign, tagline: s.tagline, ...(s.tiles?.length ? { tiles: s.tiles } : {}) }, over) : html;
}

// ---------------------------------------------------------------- building blocks
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Escaped text where only <b>, </b> and <br> survive (body paragraphs written with a little bold). */
const rich = (s: string) => esc(s).replace(/&lt;(\/?)b&gt;/g, "<$1b>").replace(/&lt;br\s*\/?&gt;/g, "<br>");
const FONT = `'Poppins','Noto Sans Devanagari',Arial,sans-serif`;
const icon = (name: string, px = 16, extra = "display:block;") => `<img src="/email-icons/tile-${TILE_ICONS.includes(name) ? name : "check"}.png" width="${px}" height="${px}" alt="" style="${extra}width:${px}px;height:${px}px;border:0">`;
const tone = (c: string) => TILE_COLORS[c] ?? TILE_COLORS.blue;
const telHref = (n: string) => { const d = String(n).replace(/[^0-9+]/g, ""); return `tel:${d.startsWith("+") ? d : "+91" + d.replace(/^0+/, "")}`; };
const site = (u: string) => (/^https?:\/\/[^\s"<>{}|]+$/i.test(u.trim()) ? u.trim() : "");
const href = (u: string) => esc(site(u));
/** The Pay button: its own link (a short code such as {{exam_link}}, or a web address), else the student's payment link,
 *  falling back to the second button's link, so the button never goes nowhere. */
const pay = (d: D) => {
  const own = String(d.ctaLink ?? "").trim();
  if (/^\{\{\s*[a-z_]+\s*(\|[^}]*)?\}\}$/i.test(own) || site(own)) return esc(own);
  return `{{purchase_link${site(d.appLink) ? `|${esc(site(d.appLink))}` : ""}}}`;
};
const logoSrc = (d: D) => (d.logo.trim() === BRAND_LOGO ? "/brand-logo.png" : esc(d.logo.trim()));
const T = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;
type D = Design & { body: string; alertTone: Tone; hide: Section[]; ctaLink: string; look: Look; inner: number };
const hidden = (d: D, s: Section) => d.hide.includes(s);

// ---------------------------------------------------------------- designer style changes (Look)
const hex = (c?: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : "");
const ALIGNS: Align[] = ["left", "center", "right"];
const num = (v: unknown, min: number, max: number) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : undefined; };
/** font size, line height, colour, weight and alignment, with the designer's changes over the layout's own values. */
function txt(l: TextLook | undefined, size: number, color: string, weight: number, align = "", line?: number) {
  const s = num(l?.size, 8, 48), a = l?.align && ALIGNS.includes(l.align) ? l.align : align;
  return `font-size:${s ?? size}px; line-height:${s ? Math.round(s * 1.42) : line ?? Math.round(size * 1.35)}px; color:${hex(l?.color) || color}; font-weight:${l?.bold === undefined ? weight : l.bold ? 800 : 400};${a ? ` text-align:${a};` : ""}`;
}
/** Boxes side by side on a wide screen that fall under each other on a phone, without a media query
 *  (quoted replies and many mail apps drop the <style> block). Each box is at most w px wide. */
function fluid(cells: string[], w: number | number[], gap: number, align = "left") {
  return `<div style="font-size:0; line-height:0; text-align:center;">${cells.map((c, i) => `<div class="ep-fl" style="display:inline-block; width:100%; max-width:${Math.floor(Array.isArray(w) ? w[i] : w)}px; vertical-align:top;"><div style="padding:0 ${gap / 2}px ${gap}px ${gap / 2}px; font-size:13px; line-height:normal; text-align:${align};">${c}</div></div>`).join("")}</div>`;
}

function pillTile(d: D, x: Tile) {
  const [bg, light, glow] = tone(x.color), L = d.look, r = L.tileShape === "card" ? "16px" : "999px";
  return `<table ${T} style="background-color:${hex(L.tileBg) || "#FFFFFF"}; border:1px solid ${hex(L.tileBorder) || "#D5DEEA"}; border-radius:${r}; box-shadow:0 10px 22px -8px rgba(15,23,42,0.20), 0 2px 5px rgba(15,23,42,0.07);"><tr>
<td width="44" valign="middle" style="padding:7px 0 7px 7px;"><table role="presentation" width="34" height="34" cellpadding="0" cellspacing="0" border="0" bgcolor="${bg}" style="width:34px; height:34px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg,${light},${bg}); box-shadow:0 4px 10px -2px ${glow};"><tr><td align="center" valign="middle" style="line-height:0;">${icon(x.icon)}</td></tr></table></td>
<td valign="middle" style="padding:7px 10px 7px 8px; text-align:left;"><div style="font-family:${FONT}; ${txt(L.tileTitle, 12.5, "#0F172A", 700, "", 16)}">${esc(x.title)}</div><div style="font-family:${FONT}; ${txt(L.tileSub, 11, "#64748B", 500, "", 15)}">${esc(x.sub)}</div></td></tr></table>`;
}

const motivationBar = (d: D) => (!hidden(d, "motivation") && d.motivation.trim() ? `<div style="background-color:#ECFDF5; border:1px solid #A7F3D0; border-radius:14px; padding:10px 14px; font-size:12px; line-height:17px; font-weight:700; color:#065F46; text-align:center;">${esc(d.motivation)}</div>` : "");
/** The tiles (2 per row on a computer by default, 1 per row on a phone), with the mint motivation bar under them. */
function tiles(d: D, panel = true, motivation = true) {
  const list = hidden(d, "tiles") ? [] : d.tiles;
  const bar = motivation ? motivationBar(d) : "";
  const cols = num(d.look.cols, 1, 3) ?? 2, gap = num(d.look.gap, 0, 30) ?? 10;
  const grid = (list.length ? fluid(list.map((x) => pillTile(d, x)), (d.inner - (panel ? 32 : 0)) / cols, gap) : "") + bar;
  if (!grid) return "";
  if (!panel) return `<div style="margin-bottom:16px;">${grid}</div>`;
  return `<table ${T} style="background-color:rgba(255,255,255,0.92); border-radius:22px; margin-bottom:18px; box-shadow:0 12px 30px -10px rgba(79,70,229,0.08), 0 4px 14px rgba(37,99,235,0.04);"><tr><td class="ep-panel" style="padding:16px;">${grid}</td></tr></table>`;
}

const PHONE_TONES = ["green", "blue", "purple"];
const footLine = (d: D, size: string) => `<div style="font-family:${FONT}; font-size:${size}; line-height:18px; font-weight:500; color:#94A3B8; text-align:center;">${esc(d.footerMeta)} &nbsp;&bull;&nbsp; <a href="#unsubscribe" target="_blank" style="color:#64748B; text-decoration:underline;">Unsubscribe</a></div>`;
/** Helpline cards (or small pills when compact) and the footer line with the unsubscribe link. The footer line always stays. */
function helplines(d: D, compact = false) {
  const phones = hidden(d, "helplines") ? [] : d.phones.map((x) => x.trim()).filter(Boolean);
  const label = d.helpLabel.trim() && phones.length ? `<div style="font-family:${FONT}; font-size:${compact ? "11.5px" : "12px"}; line-height:18px; font-weight:600; color:#64748B; margin-bottom:${compact ? 9 : 12}px;">${esc(d.helpLabel)}</div>` : "";
  if (compact) {
    const pill = (n: string, i: number) => { const [bg, light] = tone(PHONE_TONES[i % 3]); return `<a href="${telHref(n)}" style="display:inline-block; background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:999px; padding:5px 12px 5px 6px; margin:0 3px 6px 3px; text-decoration:none; box-shadow:0 3px 8px -3px rgba(15,23,42,0.07); vertical-align:middle;"><span style="display:inline-block; width:22px; height:22px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg,${light},${bg}); text-align:center; line-height:22px; vertical-align:middle; margin-right:6px;">${icon("phone", 11, "display:inline-block;vertical-align:middle;margin-top:-2px;")}</span><span style="font-family:${FONT}; font-size:11.5px; line-height:16px; font-weight:700; color:#0F172A; vertical-align:middle;">${esc(n)}</span></a>`; };
    return `<table ${T} style="border-top:1px solid #E2E8F0;"><tr><td align="center" style="padding-top:14px; text-align:center;">${label}${phones.length ? `<div style="font-size:0; line-height:0; text-align:center; margin-bottom:10px;">${phones.map(pill).join("")}</div>` : ""}${footLine(d, "11px")}</td></tr></table>`;
  }
  const card = (n: string, i: number) => { const [bg, light] = tone(PHONE_TONES[i % 3]); return `<a href="${telHref(n)}" style="text-decoration:none; display:block;"><table ${T} style="background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:14px; box-shadow:0 4px 12px -4px rgba(15,23,42,0.07);"><tr>
<td width="38" valign="middle" style="padding:8px 0 8px 8px;"><table role="presentation" width="28" height="28" cellpadding="0" cellspacing="0" border="0" bgcolor="${bg}" style="width:28px; height:28px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg, ${light}, ${bg});"><tr><td align="center" valign="middle" style="line-height:0;">${icon("phone", 13)}</td></tr></table></td>
<td valign="middle" style="padding:8px 6px 8px 4px; text-align:left;"><div style="font-family:${FONT}; font-size:9px; line-height:12px; font-weight:700; color:#94A3B8; text-transform:uppercase;">HELPLINE${phones.length > 1 ? ` ${i + 1}` : ""}</div><div style="font-family:${FONT}; font-size:12.5px; line-height:16px; font-weight:800; color:#0F172A;">${esc(n)}</div></td></tr></table></a>`; };
  return `<table ${T} style="border-top:1px solid #E2E8F0;"><tr><td align="center" style="padding-top:18px; text-align:center;">${label}${phones.length ? `<div style="margin-bottom:6px;">${fluid(phones.map(card), d.inner / phones.length, 8)}</div>` : ""}${footLine(d, "11.5px")}</td></tr></table>`;
}

/** Pay button background: the designer's colour, else the blue gradient. */
const payBg = (d: D) => { const c = hex(d.look.button); return c ? `bgcolor="${c}" style="border-radius:999px; background-color:${c};` : `bgcolor="#2563EB" style="border-radius:999px; background-color:#2563EB; background-image:linear-gradient(135deg, #4F46E5 0%, #2563EB 100%);`; };
const primary = (d: D) => `<table ${T} align="center" style="margin:0 auto 10px auto;"><tr><td align="center" ${payBg(d)} box-shadow:0 10px 22px -6px rgba(37,99,235,0.42);"><a href="${pay(d)}" target="_blank" class="ep-btn" style="display:block; padding:13px 18px; font-family:${FONT}; font-size:14px; line-height:20px; font-weight:700; color:#FFFFFF; text-decoration:none; border-radius:999px; text-align:center;">${esc(d.ctaPrimary)} &nbsp;&rarr;</a></td></tr></table>`;
const play = (d: D) => (d.playIcon ? `<img src="/email-icons/play.png" width="16" height="16" alt="Google Play" style="display:inline-block; width:16px; height:16px; border:0; vertical-align:middle; margin:-3px 7px 0 0;">` : "");
const secondaryOn = (d: D) => !!d.ctaSecondary.trim() && !!site(d.appLink); // a second button with no link is left out
function dual(d: D) {
  if (!secondaryOn(d)) return primary(d);
  // Side by side on a computer, one under the other on a phone.
  const a = `<table ${T}><tr><td align="center" ${payBg(d)} box-shadow:0 10px 22px -6px rgba(37,99,235,0.42);"><a href="${pay(d)}" target="_blank" class="ep-btn" style="display:block; padding:12px 16px; font-family:${FONT}; font-size:13.5px; line-height:19px; font-weight:700; color:#FFFFFF; text-decoration:none; border-radius:999px; text-align:center;">${esc(d.ctaPrimary)} &rarr;</a></td></tr></table>`;
  const b = `<table ${T}><tr><td align="center" style="border-radius:999px; background-color:#FFFFFF; border:1px solid #CBD5E1; box-shadow:0 4px 12px -4px rgba(15,23,42,0.08);"><a href="${href(d.appLink)}" target="_blank" class="ep-btn" style="display:block; padding:11px 14px; font-family:${FONT}; font-size:13px; line-height:19px; font-weight:700; color:#0F172A; text-decoration:none; border-radius:999px; text-align:center; white-space:nowrap;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></td></tr></table>`;
  return `<div style="margin:0 0 2px 0;">${fluid([a, b], [d.inner * 0.58, d.inner * 0.42], 10, "center")}</div>`;
}
/** Picks a small icon for one part of the payment note ("UPI", "QR से…", "Card"…). */
const payIcon = (s: string) => (/qr/i.test(s) ? "qr" : /upi/i.test(s) ? "upi" : /card|debit|credit|emi/i.test(s) ? "card" : /phonepe|pay|wallet/i.test(s) ? "wallet" : /तुरंत|instant|active/i.test(s) ? "zap" : "");
/** The payment note as small pills with icons: "UPI • PhonePe • QR" becomes three pills. */
const micro = (d: D, mb = "16") => {
  const parts = hidden(d, "pay_note") ? [] : d.micro.split(/\s*[•|]\s*/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return "";
  return `<div style="margin:0 0 ${esc(mb)}px 0; font-size:11px; color:#64748B; line-height:26px; text-align:center;">${parts.map((s) => { const i = payIcon(s); return `<span style="display:inline-block; white-space:nowrap; margin:2px 3px; padding:2px 9px 2px ${i ? 6 : 9}px; background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:999px; font-size:11px; line-height:18px; font-weight:600; color:#475569; vertical-align:middle;">${i ? `<img src="/email-icons/pay-${i}.png" width="12" height="12" alt="" style="display:inline-block; width:12px; height:12px; border:0; vertical-align:middle; margin:-2px 4px 0 0;">` : ""}${esc(s)}</span>`; }).join("")}</div>`;
};
/** Badge with an icon above the heading ("Payment Failed", "Demo Booked"…), so the reason for the email is clear at a glance. */
const alertPill = (d: D) => {
  if (hidden(d, "alert") || !d.alert.trim()) return "";
  const [bg, line, dot, text, ic] = TONES[d.alertTone] ?? TONES.red;
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 10px auto;"><tr><td bgcolor="${bg}" style="background-color:${bg}; border:1px solid ${line}; border-radius:999px; padding:4px 14px 4px 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="22" height="22" bgcolor="${dot}" style="width:22px; height:22px; border-radius:999px; background-color:${dot}; text-align:center; line-height:0;">${icon(ic, 14, "display:inline-block; margin-top:4px;")}</td><td style="padding-left:7px; font-family:${FONT}; font-size:12px; line-height:16px; font-weight:800; color:${text}; letter-spacing:0.2px;">${esc(d.alert)}</td></tr></table></td></tr></table>`;
};
const heading = (d: D, size = "26", line = "34") => {
  const acc = hex(d.look.accent);
  return `<h1 class="ep-h1" style="margin:0 auto 8px auto; font-family:${FONT}; ${txt(d.look.heading, Number(size) || 26, "#0F172A", 800, "center", Number(line) || 34)}">${esc(d.h1Plain)} <span${acc ? "" : ` class="ep-grad"`} style="color:${acc || "#4F46E5"};">${esc(d.h1Grad)}</span></h1>`;
};
/** Coupon ticket with the student's {{offer_code}}. */
const coupon = (d: D) => (d.coupon ? `<table ${T} style="margin:0 0 16px 0; border:2px dashed #A5B4FC; border-radius:18px; background-color:#EEF2FF;"><tr><td width="30%" align="center" bgcolor="#4F46E5" style="background-color:#4F46E5; background-image:linear-gradient(135deg,#6366F1,#4F46E5); border-radius:16px 0 0 16px; padding:16px 6px; text-align:center; line-height:0;">${icon("gift", 26, "display:inline-block;")}<div style="margin-top:6px; font-size:11px; line-height:14px; font-weight:800; letter-spacing:1px; color:#FFFFFF;">COUPON</div></td><td align="center" style="padding:14px 12px; text-align:center;"><div style="font-size:12px; color:#64748B;">Payment के समय यह Code डालिए</div><div style="margin:4px 0; font-size:26px; line-height:32px; font-weight:800; letter-spacing:3px; color:#4338CA;">{{offer_code}}</div><div style="font-size:11.5px; color:#64748B;">{{expiry_date|सीमित समय}} तक valid</div></td></tr></table>` : "");
/** Live ticking timer picture (counts down to {{timer_end}}). */
const timer = (d: D) => (d.timer ? `<table ${T} style="margin:0 0 16px 0;"><tr><td bgcolor="#1E1B4B" style="background-color:#1E1B4B; background-image:linear-gradient(135deg,#312E81,#1D4ED8); border-radius:20px; padding:16px 10px 14px; text-align:center;"><div style="font-size:12px; font-weight:800; letter-spacing:1px; color:#FDE68A; margin:0 0 10px 0;">⏰ OFFER खत्म होने में</div><img src="/api/countdown/{{timer_end}}" width="318" height="98" alt="Timer: offer ends soon" style="display:block; margin:0 auto; border:0; max-width:100%; height:auto;"></td></tr></table>` : "");
/** Sub line, then the body paragraphs, then the timer and coupon when switched on. */
const sub = (d: D, size = "13", line = "20", max = "460", mb = "16") => {
  const paras = (d.body ?? "").split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const subLine = d.sub.trim() ? `<p class="ep-sub" style="margin:0 auto ${paras.length ? 12 : esc(mb)}px auto; max-width:${esc(max)}px; ${txt(d.look.sub, Number(size) || 13, "#475569", 400, "center", Number(line) || 20)}">${rich(d.sub)}</p>` : "";
  const body = paras.length ? `<div style="margin:0 auto ${esc(mb)}px auto; max-width:${esc(max)}px;">${paras.map((x) => `<p style="margin:0 0 10px 0; ${txt(d.look.body, 13.5, "#334155", 400, "center", 21)}">${rich(x)}</p>`).join("")}</div>` : "";
  return subLine + body + timer(d) + coupon(d);
};
const badge = (d: D) => (hidden(d, "badge") || !brandLine(d) ? "" : `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td style="background-color:#FFFFFF; border:1px solid #F0ABFC; border-radius:999px; padding:5px 14px; box-shadow:0 4px 12px -4px rgba(192,132,252,0.25);"><span style="display:inline-block; width:8px; height:8px; border-radius:999px; background-color:#F43F5E; vertical-align:middle; margin-right:7px;"></span><span style="font-size:11.5px; font-weight:700; color:#4338CA; vertical-align:middle;">${brandLine(d)}</span></td></tr></table>`);
const showLogo = (d: D) => !hidden(d, "logo") && !!d.logo.trim();
/** The header shows the business name next to the logo, so the badge then carries only the tag. */
const headName = (d: D) => !hidden(d, "logo") && !!d.brand.trim();
const brandLine = (d: D) => [headName(d) ? "" : d.brand, d.order].map((x) => x.trim()).filter(Boolean).map(esc).join(" &bull; ");
/** Header: logo, with the business name and tagline on its right, on one line. */
const logo = (d: D) => {
  if (hidden(d, "logo") || !(showLogo(d) || d.brand.trim())) return "";
  const a = d.headAlign && ALIGNS.includes(d.headAlign) ? d.headAlign : "left", tag = (d.tagline ?? "").trim();
  const img = showLogo(d) ? `<td valign="middle" style="padding-right:${d.brand.trim() || tag ? 12 : 0}px; line-height:0;"><img src="${logoSrc(d)}" alt="${esc(d.brand)}" height="46" style="display:block; height:46px; width:auto; max-width:160px; border:0;"></td>` : "";
  const words = d.brand.trim() || tag ? `<td valign="middle" style="text-align:left;">${d.brand.trim() ? `<div style="font-family:${FONT}; font-size:18px; line-height:23px; font-weight:800; color:#0F172A;">${esc(d.brand)}</div>` : ""}${tag ? `<div style="font-family:${FONT}; font-size:11.5px; line-height:16px; font-weight:600; color:#64748B; margin-top:1px;">${esc(tag)}</div>` : ""}</td>` : "";
  return `<table ${T} style="margin:0 0 16px 0;"><tr><td align="${a}" style="text-align:${a};"><table role="presentation" align="${a}" cellpadding="0" cellspacing="0" border="0"${a === "center" ? ` style="margin:0 auto;"` : ""}><tr>${img}${words}</tr></table></td></tr></table>`;
};
const STEP = [["#3B82F6", "#2563EB"], ["#8B5CF6", "#6D28D9"], ["#22C55E", "#16A34A"]];
const stepList = (d: D) => (hidden(d, "steps") ? [] : d.steps.filter(([a, b]) => a.trim() || b.trim()));
const steps = (d: D) => { const s = stepList(d); return s.length ? `<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:20px; margin-bottom:16px;"><tr><td style="padding:16px 8px 6px 8px;">${fluid(s.map(([a, b], i) => `<div style="width:34px; height:34px; line-height:34px; border-radius:999px; background-color:${STEP[i % 3][1]}; background-image:linear-gradient(135deg,${STEP[i % 3][0]},${STEP[i % 3][1]}); color:#FFFFFF; font-size:13px; font-weight:800; margin:0 auto 6px auto; text-align:center;">${i + 1}</div><div style="font-size:12.5px; font-weight:800; color:#0F172A; margin-bottom:2px;">${esc(a)}</div><div style="font-size:11px; color:#64748B;">${esc(b)}</div>`), (d.inner - 16) / s.length, 10, "center")}</td></tr></table>` : ""; };

// ---------------------------------------------------------------- layout code: HTML with [[tokens]]
/** Tokens a layout's code may use. [[if name]] … [[end name]] keeps the part only when the condition holds. */
export const TOKEN_HELP: [string, string][] = [
  ["[[logo]]", "Logo (business logo या upload)"], ["[[logo_small]]", "Header के लिए छोटा logo (या लाल dot)"], ["[[badge]]", "Brand • Tag वाला badge"], ["[[brand_line]]", "Brand • Tag (सिर्फ text)"],
  ["[[alert]]", "रंगीन alert badge (Payment Failed…)"], ["[[heading 26 34]]", "Heading (font size, line height)"], ["[[heading_bar]]", "Heading के नीचे रंगीन पट्टी"],
  ["[[sub 13 20 460 16]]", "Message + body + timer + coupon (size, line, max width, नीचे margin)"], ["[[pay_button]]", "Pay button"], ["[[buttons]]", "Pay + second button"],
  ["[[second_link]]", "Second button छोटे link जैसा"], ["[[second_button]]", "Second button पूरी चौड़ाई"], ["[[pay_note 16]]", "UPI • QR वाले pills (नीचे margin)"],
  ["[[tiles]]", "Tiles panel + motivation bar"], ["[[tiles_plain]]", "सिर्फ tiles"], ["[[tiles_motivation]]", "Tiles + motivation, बिना panel"], ["[[motivation]]", "सिर्फ motivation bar"],
  ["[[steps]]", "3 steps"], ["[[helplines]]", "Helpline cards + footer"], ["[[helplines_compact]]", "Helpline pills + footer"], ["[[cross_box]]", "बड़ा ❌ box (alert न हो तो)"],
  ["[[grad_icon]]", "Logo न हो तो graduation icon box"], ["[[ribbon]]", "Layout 6 की ऊपर वाली पट्टी का text"], ["[[icon shield 16]]", "कोई भी icon (नाम, px)"],
  ["[[batch_title]] [[batch_exams]] [[price]] [[mrp]] [[off]] [[offer_label]] [[refund_title]] [[refund_sub]] [[cta]] [[pay_link]] [[brand]] [[order]]", "Fields"],
  ["[[if batch]] [[if nobatch]] [[if price]] [[if mrp]] [[if off]] [[if offer_label]] [[if order]] [[if logo]] [[if nologo]] [[if secondary]] [[if refund]] [[if alert]] [[if noalert]] … [[end name]]", "Conditions"],
];
export const CARD_BG = "background-color:#FFFFFF; background-image:radial-gradient(circle at 4% 6%, rgba(186,230,253,0.62) 0%, rgba(219,234,254,0.22) 28%, rgba(255,255,255,0) 52%), radial-gradient(circle at 96% 92%, rgba(245,208,254,0.52) 0%, rgba(252,231,243,0.32) 26%, rgba(255,255,255,0) 54%), linear-gradient(to right, rgba(99,102,241,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.04) 1px, transparent 1px); background-size:100% 100%, 100% 100%, 26px 26px, 26px 26px;";
const card = (w: number, radius: number, inner: string) => `<table role="presentation" width="${w}" align="center" cellpadding="0" cellspacing="0" border="0" class="ep-card" style="width:100%; max-width:${w}px; margin:0 auto; ${CARD_BG} border:1px solid #E2E8F0; border-radius:${radius}px; overflow:hidden; box-shadow:0 22px 52px -14px rgba(79,70,229,0.13);">
${inner}
</table>`;
const pad = (inner: string, p = "24px 24px 20px 24px", center = true) => `<tr><td ${center ? `align="center" ` : ""}class="ep-pad" style="padding:${p};${center ? " text-align:center;" : ""}">
${inner}
</td></tr>`;
const MRP = (size = "13px", ml = "8px") => `[[if mrp]]<span style="font-size:${size}; color:#94A3B8; text-decoration:line-through; margin-left:${ml}; vertical-align:middle;">[[mrp]]</span>[[end mrp]]`;
const OFF = (size = "11px", padding = "3px 10px", ml = "8px") => `[[if off]]<span style="display:inline-block; background-color:#ECFDF5; border:1px solid #A7F3D0; color:#059669; font-size:${size}; font-weight:700; padding:${padding}; border-radius:999px; margin-left:${ml}; vertical-align:middle;">[[off]]</span>[[end off]]`;
const PRICE = (size: string, extra = "") => `[[if price]]<span style="font-size:${size}; font-weight:800; color:#0F172A; vertical-align:middle;${extra}">[[price]]</span>[[end price]]`;

/** Card width of each layout (the card() calls below). */
const CARD_W = [600, 600, 560, 580, 600, 580, 600, 580, 540, 600];
/** The built-in code of the 10 layouts (Admin → Email layouts starts from these). */
export const LAYOUT_CODE: string[] = [
  // 1. Classic Centered
  card(600, 26, pad(`[[logo]][[badge]][[alert]][[heading 26 34]][[heading_bar]][[sub 13.5 21 470 16]]
[[if batch]]<table ${T} style="background-color:#F5F9FF; background-image:linear-gradient(135deg, #FFFFFF 0%, #F0F7FF 100%); border:1px solid #DBEAFE; border-radius:18px; margin-bottom:16px;"><tr><td align="center" style="padding:15px 16px; text-align:center;"><div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:3px;">[[batch_title]]</div><div style="font-size:12px; color:#64748B;">[[batch_exams]]</div>[[if price]]<div style="border-top:1px dashed #CBD5E1; padding-top:10px; margin-top:10px;">${PRICE("25px")}${MRP()}${OFF()}</div>[[end price]]</td></tr></table>[[end batch]]
[[buttons]][[pay_note 16]][[tiles]][[helplines]]`, "26px 24px 20px 24px")),
  // 2. Split Ticket
  card(600, 26, `<tr><td style="padding:16px 24px; border-bottom:1px solid #E2E8F0; background-color:rgba(255,255,255,0.75);"><table ${T}><tr><td align="left" valign="middle">[[logo_small]]<span style="font-size:12.5px; font-weight:800; color:#4338CA; vertical-align:middle; text-transform:uppercase;">[[brand]]</span></td>[[if order]]<td align="right" valign="middle"><span style="display:inline-block; background-color:#FFFFFF; border:1px solid #E9D5FF; border-radius:999px; padding:4px 12px; font-size:11px; font-weight:700; color:#6D28D9;">[[order]]</span></td>[[end order]]</tr></table></td></tr>
` + pad(`[[alert]][[heading 24 32]][[sub 13 20 460 18]]
[[if batch]]<table ${T} style="background-color:#FFFFFF; border:1px solid #BFDBFE; border-radius:20px; margin-bottom:16px; box-shadow:0 10px 26px -12px rgba(37,99,235,0.16);"><tr><td style="padding:16px 18px;"><table ${T}><tr>
<td valign="middle" class="ep-stack ep-center" style="padding-right:10px; text-align:left;"><div style="font-size:16.5px; font-weight:800; color:#0F172A; margin-bottom:3px;">[[batch_title]]</div><div style="font-size:11.5px; color:#64748B;">[[batch_exams]]</div></td>
[[if price]]<td width="36%" valign="middle" align="right" class="ep-stack ep-last ep-center ep-split" style="padding-left:10px; border-left:1px dashed #CBD5E1;">[[if mrp]]<div style="font-size:12px; color:#94A3B8; text-decoration:line-through; font-weight:600;">[[mrp]]</div>[[end mrp]]<div style="font-size:26px; line-height:30px; font-weight:800; color:#0F172A; margin:2px 0;">[[price]]</div>${OFF("10.5px", "2px 9px", "0")}</td>[[end price]]</tr></table></td></tr></table>[[end batch]]
[[pay_button]][[second_link]][[tiles]][[helplines]]`, "24px 24px 20px 24px", false)),
  // 3. Ultra Compact
  card(560, 24, pad(`[[logo]][[badge]][[alert]][[heading 23 30]][[sub 12.5 19 440 14]]
[[if batch]]<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:18px; margin-bottom:14px; box-shadow:0 8px 20px -10px rgba(37,99,235,0.16);"><tr><td align="center" style="padding:14px 16px;"><div style="font-size:15px; font-weight:800; color:#0F172A;">[[batch_title]]</div><div style="font-size:11.5px; color:#64748B; margin:2px 0 10px 0;">[[batch_exams]]</div>[[if price]]<div style="margin-bottom:12px;">${PRICE("26px")}${MRP("13px", "6px")}${OFF("10.5px", "3px 9px", "6px")}</div>[[end price]][[pay_button]][[pay_note 0]]</td></tr></table>[[end batch]]
[[if nobatch]][[pay_button]][[pay_note 14]][[end nobatch]]
[[tiles_plain]][[helplines_compact]]`, "22px 22px 18px 22px")),
  // 4. Offer Coupon
  card(580, 26, pad(`[[logo]][[badge]][[alert]][[heading 25 33]][[sub 13 20 450 0]]`, "24px 24px 16px 24px") + `
<tr><td style="padding:0;"><table ${T}><tr><td width="14" style="width:14px; height:24px; background-color:#F6F7FB; border-radius:0 999px 999px 0; font-size:0; line-height:0;">&nbsp;</td><td style="padding:0 10px;"><div style="border-top:2px dashed #C7D2FE; height:1px; font-size:0; line-height:0;">&nbsp;</div></td><td width="14" style="width:14px; height:24px; background-color:#F6F7FB; border-radius:999px 0 0 999px; font-size:0; line-height:0;">&nbsp;</td></tr></table></td></tr>
` + pad(`[[if batch]]<table ${T} style="background-color:#F5F9FF; border-radius:18px; margin-bottom:16px;"><tr><td align="center" style="padding:14px 16px; text-align:center;">[[if offer_label]]<div style="font-size:11px; font-weight:700; color:#4F46E5; letter-spacing:0.6px; text-transform:uppercase; margin-bottom:3px;">[[offer_label]]</div>[[end offer_label]]<div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:2px;">[[batch_title]]</div><div style="font-size:11.5px; color:#64748B;">[[batch_exams]]</div>[[if price]]<div style="margin-top:8px;">${PRICE("28px")}${MRP("13.5px")}${OFF()}</div>[[end price]]</td></tr></table>[[end batch]]
[[tiles_motivation]][[buttons]][[pay_note 14]][[helplines_compact]]`, "16px 24px 20px 24px")),
  // 5. 3-Step Flow
  card(600, 26, pad(`[[logo]][[badge]][[alert]][[heading 25 33]][[sub 13 20 460 18]][[steps]]
[[if batch]]<table ${T} style="background-color:#F0F7FF; border:1px solid #BFDBFE; border-radius:16px; margin-bottom:16px;"><tr><td align="center" style="padding:12px 16px; text-align:center;"><span style="font-size:14.5px; font-weight:800; color:#0F172A;">[[batch_title]]</span>[[if price]]<span style="color:#94A3B8; margin:0 6px;">&bull;</span><span style="font-size:18px; font-weight:800; color:#2563EB;">[[price]]</span>${MRP("12px", "4px")}[[end price]]</td></tr></table>[[end batch]]
[[buttons]][[pay_note 14]][[tiles]][[helplines]]`, "26px 24px 20px 24px")),
  // 6. Urgency Strip
  card(580, 26, `<tr><td align="center" bgcolor="#4F46E5" style="background-color:#4F46E5; background-image:linear-gradient(90deg, #2563EB 0%, #7C3AED 55%, #DB2777 100%); padding:9px 16px; font-size:11.5px; font-weight:700; color:#FFFFFF; text-align:center;">[[ribbon]]</td></tr>
` + pad(`[[logo]][[cross_box]][[alert]][[heading 24 32]][[sub 13 20 450 16]]
[[if batch]]<table ${T} style="background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:20px; margin-bottom:16px; box-shadow:0 10px 24px -10px rgba(15,23,42,0.08);"><tr><td align="center" style="padding:16px;"><div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:2px;">[[batch_title]]</div><div style="font-size:11.5px; color:#64748B; margin-bottom:10px;">[[batch_exams]]</div>[[if price]]<div style="margin-bottom:12px;">${PRICE("28px")}${MRP("13.5px", "6px")}${OFF("11px", "3px 10px", "6px")}</div>[[end price]][[pay_button]][[pay_note 0]]</td></tr></table>[[end batch]]
[[if nobatch]][[pay_button]][[pay_note 14]][[end nobatch]]
[[tiles]][[helplines_compact]]`)),
  // 7. Feature Grid
  card(600, 26, pad(`[[logo]][[badge]][[alert]][[heading 24 32]][[sub 13 20 460 16]][[tiles_plain]]
<table ${T} bgcolor="#1E1B4B" style="background-color:#1E1B4B; background-image:linear-gradient(135deg, #312E81 0%, #1D4ED8 100%); border-radius:20px; margin-bottom:18px; box-shadow:0 14px 30px -10px rgba(37,99,235,0.45);"><tr><td align="center" style="padding:18px 18px; text-align:center;">[[if batch]]<div style="font-size:13px; font-weight:700; color:#E0E7FF; margin-bottom:4px;">[[batch_title]][[if off]] ([[off]])[[end off]]</div>[[if price]]<div style="margin-bottom:14px;"><span style="font-size:28px; font-weight:800; color:#FFFFFF; vertical-align:middle;">[[price]]</span>[[if mrp]]<span style="font-size:13.5px; color:#93C5FD; text-decoration:line-through; margin-left:8px; vertical-align:middle;">[[mrp]]</span>[[end mrp]]</div>[[end price]][[end batch]]<table ${T}><tr><td align="center" bgcolor="#FFFFFF" style="border-radius:999px; background-color:#FFFFFF;"><a href="[[pay_link]]" target="_blank" class="ep-btn" style="display:block; padding:12px 18px; font-size:14px; font-weight:800; color:#1D4ED8; text-decoration:none; border-radius:999px; text-align:center;">[[cta]] &rarr;</a></td></tr></table></td></tr></table>
[[second_link]][[motivation]][[helplines]]`)),
  // 8. Order Receipt
  card(580, 26, pad(`[[logo]][[badge]][[alert]][[heading 24 32]][[sub 13 20 450 16]]
[[if batch]]<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:18px; margin-bottom:16px; overflow:hidden;">
<tr><td style="padding:12px 16px; border-bottom:1px solid #F1F5F9;"><table ${T}><tr><td align="left" style="font-size:12px; color:#64748B; font-weight:600;">Batch Name</td><td align="right" style="font-size:12.5px; color:#0F172A; font-weight:800;">[[batch_title]]</td></tr></table></td></tr>
[[if mrp]]<tr><td style="padding:12px 16px; border-bottom:1px solid #F1F5F9;"><table ${T}><tr><td align="left" style="font-size:12px; color:#64748B; font-weight:600;">Regular Price</td><td align="right" style="font-size:12.5px; color:#94A3B8; text-decoration:line-through; font-weight:600;">[[mrp]]</td></tr></table></td></tr>[[end mrp]]
[[if off]]<tr><td style="padding:12px 16px; border-bottom:1px dashed #CBD5E1;"><table ${T}><tr><td align="left" style="font-size:12px; color:#059669; font-weight:700;">Special Offer</td><td align="right" style="font-size:12px; color:#059669; font-weight:800;">[[off]]</td></tr></table></td></tr>[[end off]]
[[if price]]<tr><td style="padding:13px 16px; background-color:#F8FAFF;"><table ${T}><tr><td align="left" style="font-size:13.5px; color:#0F172A; font-weight:800;">Total Payable</td><td align="right" style="font-size:20px; color:#2563EB; font-weight:800;">[[price]]</td></tr></table></td></tr>[[end price]]
</table>[[end batch]]
[[buttons]][[pay_note 14]][[tiles]][[helplines_compact]]`)),
  // 9. App Sheet
  card(540, 28, pad(`[[logo]][[grad_icon]]<div style="font-size:11.5px; font-weight:800; color:#4338CA; letter-spacing:0.5px; margin-bottom:6px; text-transform:uppercase;">[[brand_line]]</div>[[alert]][[heading 23 30]][[sub 12.5 19 420 14]]
[[if batch]]<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px auto; background-color:#FFFFFF; border:1px solid #BFDBFE; border-radius:999px; box-shadow:0 8px 20px -8px rgba(37,99,235,0.2);"><tr><td style="padding:8px 20px;"><span style="font-size:13px; font-weight:700; color:#0F172A; vertical-align:middle;">[[batch_title]]</span>[[if price]]<span style="font-size:20px; font-weight:800; color:#2563EB; margin-left:6px; vertical-align:middle;">[[price]]</span>${MRP("12px", "4px")}[[end price]]</td></tr></table>[[end batch]]
[[pay_button]][[second_button]][[pay_note 14]][[tiles]][[helplines_compact]]`, "24px 22px 20px 22px")),
  // 10. Pastel Bento
  card(600, 26, pad(`[[logo]][[badge]][[alert]][[heading 25 33]][[sub 13 20 460 16]]
[[if batch]]<table ${T} style="margin-bottom:14px;"><tr>
<td valign="top" class="ep-stack" style="padding-right:6px;"><table ${T} style="background-color:#F0F7FF; border:1px solid #BFDBFE; border-radius:18px;"><tr><td style="padding:15px 16px; text-align:left;">[[if off]]<span style="display:inline-block; background-color:#ECFDF5; border:1px solid #A7F3D0; color:#059669; font-size:10px; font-weight:800; padding:2px 8px; border-radius:999px; margin-bottom:6px;">[[off]]</span>[[end off]]<div style="font-size:15px; font-weight:800; color:#0F172A;">[[batch_title]]</div><div style="font-size:11px; color:#64748B; margin-bottom:8px;">[[batch_exams]]</div>[[if price]]<div><span style="font-size:24px; font-weight:800; color:#1D4ED8;">[[price]]</span>[[if mrp]]<span style="font-size:12px; color:#94A3B8; text-decoration:line-through; margin-left:6px;">[[mrp]]</span>[[end mrp]]</div>[[end price]]</td></tr></table></td>
[[if refund]]<td width="44%" valign="top" class="ep-stack ep-last" style="padding-left:6px;"><table ${T} style="background-color:#ECFDF5; border:1px solid #A7F3D0; border-radius:18px;"><tr><td style="padding:15px 14px; text-align:left;"><table role="presentation" width="32" height="32" cellpadding="0" cellspacing="0" border="0" bgcolor="#0D9488" style="width:32px; height:32px; border-radius:999px; background-color:#0D9488; background-image:linear-gradient(135deg,#14B8A6,#0D9488); margin-bottom:8px;"><tr><td align="center" valign="middle" style="line-height:0;">[[icon shield 16]]</td></tr></table><div style="font-size:13px; font-weight:800; color:#065F46; margin-bottom:3px;">[[refund_title]]</div><div style="font-size:11px; line-height:16px; color:#047857;">[[refund_sub]]</div></td></tr></table></td>[[end refund]]</tr></table>[[end batch]]
[[buttons]][[pay_note 14]][[tiles]][[helplines]]`)),
];

export const DEFAULT_CSS = `@supports (-webkit-background-clip:text) { .ep-grad { background:linear-gradient(90deg,#2563EB 0%,#7C3AED 52%,#DB2777 100%); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; } }
@media only screen and (max-width:520px) {
  .ep-outer { padding:6px 4px !important; }
  .ep-card { width:100% !important; max-width:100% !important; border-radius:22px !important; }
  .ep-pad { padding:16px 10px 14px 10px !important; }
  .ep-panel { padding:6px !important; }
  .ep-h1 { font-size:22px !important; line-height:30px !important; }
  .ep-sub { font-size:13px !important; line-height:20px !important; }
  .ep-fl { max-width:100% !important; }
  .ep-stack { display:block !important; width:100% !important; max-width:100% !important; padding:0 0 10px 0 !important; box-sizing:border-box !important; }
  .ep-last { padding-bottom:0 !important; }
  .ep-split { border-left:0 !important; border-top:1px dashed #CBD5E1 !important; padding-top:12px !important; margin-top:4px !important; }
  .ep-center { text-align:center !important; }
  .ep-btn { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:center !important; }
}`;

/** Fills one layout's code with these fields. Unknown tokens print nothing. */
export function renderLayout(code: string, d: D): string {
  const showPrice = !hidden(d, "price");
  const cond: Record<string, boolean> = {
    batch: showPrice && !!(d.batchTitle.trim() || d.price.trim()), price: showPrice && !!d.price.trim(), mrp: !!d.mrp.trim(), off: !!d.off.trim(), offer_label: !!d.offerLabel.trim(),
    order: !!d.order.trim(), logo: showLogo(d), secondary: secondaryOn(d), refund: !!(d.refundTitle.trim() || d.refundSub.trim()), alert: !hidden(d, "alert") && !!d.alert.trim(),
  };
  cond.nobatch = !cond.batch; cond.nologo = !cond.logo; cond.noalert = !cond.alert;
  let out = code;
  for (let i = 0; i < 20 && /\[\[if \w+\]\]/.test(out); i++) out = out.replace(/\[\[if (\w+)\]\]([\s\S]*?)\[\[end \1\]\]/g, (_m, k: string, inner: string) => (cond[k] ? inner : ""));
  const T_: Record<string, (a: string[]) => string> = {
    logo: () => logo(d), logo_small: () => (cond.logo ? `<img src="${logoSrc(d)}" alt="" height="28" style="height:28px; width:auto; max-width:120px; vertical-align:middle; margin-right:8px; border:0;">` : `<span style="display:inline-block; width:8px; height:8px; border-radius:999px; background-color:#F43F5E; vertical-align:middle; margin-right:6px;"></span>`),
    badge: () => badge(d), brand_line: () => brandLine(d), alert: () => alertPill(d), heading: (a) => heading(d, a[0], a[1]),
    heading_bar: () => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:-2px auto 12px auto;"><tr><td style="width:130px; height:4px; border-radius:999px; background-color:#7C3AED; background-image:linear-gradient(90deg, #2563EB, #7C3AED, #DB2777); font-size:0; line-height:0;">&nbsp;</td></tr></table>`,
    sub: (a) => sub(d, a[0], a[1], a[2], a[3]), pay_button: () => primary(d), buttons: () => dual(d), pay_note: (a) => micro(d, a[0] ?? "16"),
    second_link: () => (secondaryOn(d) ? `<div style="text-align:center; margin-bottom:16px;"><a href="${href(d.appLink)}" target="_blank" style="font-size:12.5px; font-weight:700; color:#4F46E5; text-decoration:none;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></div>` : ""),
    second_button: () => (secondaryOn(d) ? `<table ${T} style="margin-bottom:16px;"><tr><td align="center" style="border-radius:999px; background-color:#FFFFFF; border:1px solid #CBD5E1;"><a href="${href(d.appLink)}" target="_blank" class="ep-btn" style="display:block; padding:11px 16px; font-size:13px; font-weight:700; color:#0F172A; text-decoration:none; border-radius:999px; text-align:center;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></td></tr></table>` : ""),
    tiles: () => tiles(d), tiles_plain: () => tiles(d, false, false), tiles_motivation: () => tiles(d, false, true), motivation: () => (motivationBar(d) ? `<div style="margin-bottom:16px;">${motivationBar(d)}</div>` : ""),
    steps: () => steps(d), helplines: () => helplines(d), helplines_compact: () => helplines(d, true),
    cross_box: () => (cond.alert ? "" : `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td align="center" valign="middle" width="52" height="52" style="width:52px; height:52px; background-color:#FFFFFF; border-radius:18px; border:1px solid #FECDD3; box-shadow:0 8px 20px -6px rgba(244,63,94,0.28); padding:6px;"><table role="presentation" width="40" height="40" cellpadding="0" cellspacing="0" border="0" bgcolor="#F43F5E" style="width:40px; height:40px; border-radius:12px; background-color:#F43F5E; background-image:linear-gradient(135deg,#FB7185,#E11D48);"><tr><td align="center" valign="middle" style="line-height:0;">${icon("x", 22, "display:inline-block;")}</td></tr></table></td></tr></table>`),
    grad_icon: () => (cond.logo ? "" : `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td align="center" valign="middle" width="52" height="52" bgcolor="#4F46E5" style="width:52px; height:52px; border-radius:18px; background-color:#4F46E5; background-image:linear-gradient(135deg,#4F46E5,#2563EB); box-shadow:0 10px 22px -6px rgba(37,99,235,0.45); line-height:0;">${icon("grad", 22, "display:inline-block;")}</td></tr></table>`),
    ribbon: () => [esc(d.brand), d.off.trim() ? `${esc(d.off)} Offer Locked` : "", d.order.trim() ? `(${esc(d.order)})` : ""].filter(Boolean).join(" &bull; "),
    icon: (a) => icon(a[0] ?? "check", Number(a[1]) || 16, "display:inline-block;"),
    batch_title: () => esc(d.batchTitle), batch_exams: () => esc(d.batchExams), price: () => esc(d.price), mrp: () => esc(d.mrp), off: () => esc(d.off), offer_label: () => esc(d.offerLabel),
    refund_title: () => esc(d.refundTitle), refund_sub: () => esc(d.refundSub), cta: () => esc(d.ctaPrimary), pay_link: () => pay(d), brand: () => esc(d.brand), order: () => esc(d.order),
  };
  return out.replace(/\[\[([a-z_]+)((?: [^\]\s]+)*)\]\]/g, (_m, k: string, args: string) => (T_[k] ? T_[k](args.trim() ? args.trim().split(/\s+/) : []) : ""));
}

/** The email body for these fields: hidden preheader, the chosen layout on the pastel card, and the saved fields. */
export function pastelHtml(design: Design, over: LayoutOverrides = {}): string {
  const d = { ...pastelDefaults(), ...design } as D;
  d.body ??= ""; d.alertTone ??= "red"; d.hide = Array.isArray(d.hide) ? d.hide : []; d.ctaLink ??= "";
  d.look = d.look && typeof d.look === "object" ? d.look : {};
  const n = Math.min(LAYOUT_CODE.length, Math.max(1, Math.round(Number(design.layout) || 1)));
  const padPx = num(d.look.pad, 8, 48);
  d.inner = CARD_W[n - 1] - 2 * (padPx ?? 24) - 6; // room inside the card (less its border and some slack), for boxes that sit side by side
  let code = over.layouts?.[String(n)]?.trim() || LAYOUT_CODE[n - 1];
  if (padPx !== undefined) code = code.replace(/class="ep-pad" style="padding:[^;"]*;/g, `class="ep-pad" style="padding:${padPx}px ${padPx}px ${Math.max(8, padPx - 4)}px ${padPx}px;`);
  const css = (over.css?.trim() || DEFAULT_CSS).replace(/<\/?style[^>]*>/gi, "");
  const pre = `<div style="display:none; font-size:1px; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">${esc(d.sub)}${d.batchTitle.trim() ? ` — ${esc(d.batchTitle)}${d.price.trim() ? ` (${esc(d.price)})` : ""}` : ""}</div>`;
  const saved = `<div class="ep-design" title="${b64(JSON.stringify({ ...design, layout: n }))}" style="display:none; max-height:0; overflow:hidden;"></div>`;
  return `<style>\n${css}\n</style>${saved}${pre}<table ${T} style="width:100%; background-color:#F6F7FB; font-family:${FONT}; color:#0F172A;"><tr><td align="center" class="ep-outer" style="padding:18px 10px;">${renderLayout(code, d)}</td></tr></table>`;
}
