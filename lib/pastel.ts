// Soft Pastel email designs: 10 layouts built from one set of fields (text, price, tiles, helplines, logo).
// Output is a body fragment for the normal send pipeline: tables + inline CSS, one <style> block (kept in <head> at send time),
// icons as hosted PNGs (Gmail does not show inline SVG). {{short_codes}} stay in the text and are filled per student when sent.
// The fields are saved inside the email (hidden div, base64 JSON), so the designer can open a saved email again.

export type Tile = { icon: string; color: string; title: string; sub: string };
export type Design = {
  layout: number; logo: string; brand: string; order: string; alert: string; h1Plain: string; h1Grad: string; sub: string;
  batchTitle: string; batchExams: string; price: string; mrp: string; off: string; offerLabel: string;
  ctaPrimary: string; ctaSecondary: string; appLink: string; playIcon: boolean; micro: string;
  tiles: Tile[]; motivation: string; steps: [string, string][]; refundTitle: string; refundSub: string;
  helpLabel: string; phones: string[]; footerMeta: string;
};

export const LAYOUTS = ["Classic Centered", "Split Ticket", "Ultra Compact", "Offer Coupon", "3-Step Flow", "Urgency Strip", "Feature Grid", "Order Receipt", "App Sheet", "Pastel Bento"];
export const TILE_ICONS = ["x", "video", "check", "chat", "zap", "grad", "shield", "book", "trophy", "clock", "star", "users", "gift", "target", "award", "file", "pdf", "percent", "headset", "calendar", "rupee", "mobile", "rocket", "live", "phone"];
/** name: [solid, light end of the gradient, glow] */
export const TILE_COLORS: Record<string, [string, string, string]> = {
  blue: ["#2563EB", "#3B82F6", "rgba(37,99,235,0.40)"], green: ["#16A34A", "#22C55E", "rgba(22,163,74,0.40)"], purple: ["#6D28D9", "#8B5CF6", "rgba(109,40,217,0.40)"],
  orange: ["#EA580C", "#F97316", "rgba(234,88,12,0.40)"], pink: ["#DB2777", "#EC4899", "rgba(219,39,119,0.40)"], teal: ["#0D9488", "#14B8A6", "rgba(13,148,136,0.40)"],
  red: ["#E11D48", "#FB7185", "rgba(225,29,72,0.40)"], indigo: ["#4F46E5", "#6366F1", "rgba(79,70,229,0.40)"], amber: ["#D97706", "#F59E0B", "rgba(217,119,6,0.40)"],
};

/** Short codes the designer offers. Each is filled for every student at send time; text after | shows when the value is missing. */
export const SHORT_CODES: [string, string][] = [
  ["{{first_name|दोस्त}}", "Student का पहला नाम"], ["{{name}}", "पूरा नाम"], ["{{email}}", "Student का Email"], ["{{course|आपका Batch}}", "Batch / Course का नाम"],
  ["{{institute}}", "आपके Institute का नाम"], ["{{amount}}", "Payment की राशि"], ["{{offer}}", "Offer का नाम"], ["{{offer_code}}", "Coupon Code"],
  ["{{expiry_date|जल्द}}", "Offer / Access की Last Date"], ["{{event_date}}", "Class / Event की Date"], ["{{purchase_link}}", "Payment link (Pay button में अपने-आप)"],
];

export function pastelDefaults(b: { name?: string; logo?: string; phone?: string; website?: string } = {}): Design {
  const site = b.website ? (/^https?:\/\//i.test(b.website) ? b.website : `https://${b.website}`) : "";
  return {
    layout: 1, logo: b.logo ?? "", brand: "{{institute}}", order: "", alert: "Payment Failed", h1Plain: "पेमेंट पूरा", h1Grad: "नहीं हो पाया!",
    sub: "नमस्ते {{first_name|दोस्त}}, चिंता न करें — अगर पैसे कट गए हैं, तो 24–48 घंटे में आपके अकाउंट में Refund हो जाएंगे।",
    batchTitle: "{{course|आपका Batch}}", batchExams: "Army GD • TDN • WMP • Nursing • Tech • Clerk", price: "₹699/-", mrp: "₹1099/-", off: "36% OFF", offerLabel: "LOCKED OFFER PRICE",
    ctaPrimary: "पेमेंट दोबारा पूरा करें — ₹699/-", ctaSecondary: "App Download करें", appLink: site, playIcon: true, micro: "UPI • PhonePe • GPay • Paytm • QR से तुरंत एक्टिवेट",
    tiles: [
      { icon: "video", color: "blue", title: "Live + Recorded", sub: "जीरो से क्लासेस" }, { icon: "check", color: "green", title: "Free Test & PDF", sub: "Ranking + Mock" },
      { icon: "chat", color: "purple", title: "24×7 Support", sub: "Doubt Group" }, { icon: "zap", color: "orange", title: "Instant Active", sub: "UPI & QR Payment" },
      { icon: "grad", color: "pink", title: "All Exams", sub: "GD, Tech, Clerk" }, { icon: "shield", color: "teal", title: "Safe Refund", sub: "24–48 घंटे में" },
    ],
    motivation: "अगर लक्ष्य Defence Exam में Selection का है, तो अपनी सीट अभी लॉक करें!",
    steps: [["नीचे क्लिक करें", "Retry लिंक खोलें"], ["UPI / QR से पे करें", "सिर्फ ₹699/- (36% OFF)"], ["तुरंत क्लासेस शुरू", "My Course में Add"]],
    refundTitle: "Safe Refund", refundSub: "24–48 घंटे में — 100% सुरक्षित रिफंड।",
    helpLabel: "मदद चाहिए? कॉल करें (9:00 AM – 6:00 PM)", phones: b.phone ? [b.phone] : [], footerMeta: `${b.name || "{{institute}}"}`,
  };
}

// ---------------------------------------------------------------- saving the fields inside the email
const b64 = (s: string) => { const u = new TextEncoder().encode(s); let x = ""; for (const c of u) x += String.fromCharCode(c); return btoa(x); };
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
export const isDesigned = (html: string) => html.includes("ep-design");
/** The designer fields saved in an email, or null when the email was not made with the designer. */
export function readDesign(html: string): Design | null {
  const tag = html.match(/<div[^>]*ep-design[^>]*>/)?.[0], t = tag?.match(/title="([A-Za-z0-9+/=]+)"/)?.[1];
  if (!t) return null;
  try { const d = JSON.parse(unb64(t)); return d && typeof d === "object" && Array.isArray(d.tiles) ? { ...pastelDefaults(), ...d } : null; } catch { return null; }
}

// ---------------------------------------------------------------- building blocks
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = `'Poppins','Noto Sans Devanagari',Arial,sans-serif`;
const icon = (name: string, px = 16, extra = "display:block;") => `<img src="/email-icons/tile-${TILE_ICONS.includes(name) ? name : "check"}.png" width="${px}" height="${px}" alt="" style="${extra}width:${px}px;height:${px}px;border:0">`;
const tone = (c: string) => TILE_COLORS[c] ?? TILE_COLORS.blue;
const telHref = (n: string) => { const d = String(n).replace(/[^0-9+]/g, ""); return `tel:${d.startsWith("+") ? d : "+91" + d.replace(/^0+/, "")}`; };
const site = (u: string) => (/^https?:\/\/[^\s"<>{}|]+$/i.test(u.trim()) ? u.trim() : "");
const href = (u: string) => esc(site(u));
/** The Pay button: the student's own payment link; when a student has none, the second button's link, so the button never goes nowhere. */
const pay = (d: D) => `{{purchase_link${site(d.appLink) ? `|${esc(site(d.appLink))}` : ""}}}`;
const T = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;
const CARD_BG = "background-color:#FFFFFF; background-image:radial-gradient(circle at 4% 6%, rgba(186,230,253,0.62) 0%, rgba(219,234,254,0.22) 28%, rgba(255,255,255,0) 52%), radial-gradient(circle at 96% 92%, rgba(245,208,254,0.52) 0%, rgba(252,231,243,0.32) 26%, rgba(255,255,255,0) 54%), linear-gradient(to right, rgba(99,102,241,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.04) 1px, transparent 1px); background-size:100% 100%, 100% 100%, 26px 26px, 26px 26px;";
type D = Record<Exclude<keyof Design, "layout" | "tiles" | "steps" | "phones" | "playIcon">, string> & { tiles: Tile[]; steps: [string, string][]; phones: string[]; playIcon: boolean };

function pillTile(t: Tile) {
  const [bg, light, glow] = tone(t.color);
  return `<table ${T} style="background-color:#FFFFFF; border:1px solid #D5DEEA; border-radius:999px; box-shadow:0 10px 22px -8px rgba(15,23,42,0.20), 0 2px 5px rgba(15,23,42,0.07);"><tr>
<td width="44" valign="middle" style="padding:7px 0 7px 7px;"><table role="presentation" width="34" height="34" cellpadding="0" cellspacing="0" border="0" bgcolor="${bg}" style="width:34px; height:34px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg,${light},${bg}); box-shadow:0 4px 10px -2px ${glow};"><tr><td align="center" valign="middle" style="line-height:0;">${icon(t.icon)}</td></tr></table></td>
<td valign="middle" style="padding:7px 12px 7px 8px; text-align:left;"><div style="font-family:${FONT}; font-size:12px; line-height:15px; font-weight:700; color:#0F172A;">${esc(t.title)}</div><div style="font-family:${FONT}; font-size:10.5px; line-height:14px; font-weight:500; color:#64748B;">${esc(t.sub)}</div></td></tr></table>`;
}

/** The tiles, two per row, with the mint motivation bar under them. */
function tiles(d: D, panel = true, motivation = true) {
  const rows: Tile[][] = [];
  for (let i = 0; i < d.tiles.length; i += 2) rows.push(d.tiles.slice(i, i + 2));
  const grid = rows.map((r, i) => `<table ${T} style="${i < rows.length - 1 || motivation ? "margin-bottom:10px;" : ""}"><tr>
<td width="50%" class="ep-stack${r[1] ? "" : " ep-last"}" style="padding-right:5px;">${pillTile(r[0])}</td><td width="50%" class="ep-stack ep-last" style="padding-left:5px;">${r[1] ? pillTile(r[1]) : ""}</td></tr></table>`).join("")
    + (motivation && d.motivation.trim() ? `<div style="background-color:#ECFDF5; border:1px solid #A7F3D0; border-radius:14px; padding:10px 14px; font-size:12px; line-height:17px; font-weight:700; color:#065F46; text-align:center;">${esc(d.motivation)}</div>` : "");
  if (!rows.length && !motivation) return "";
  if (!panel) return grid;
  return `<table ${T} style="background-color:rgba(255,255,255,0.92); border-radius:22px; margin-bottom:18px; box-shadow:0 12px 30px -10px rgba(79,70,229,0.08), 0 4px 14px rgba(37,99,235,0.04);"><tr><td style="padding:16px;">${grid}</td></tr></table>`;
}

const PHONE_TONES = ["green", "blue", "purple"];
const footLine = (d: D, size: string) => `<div style="font-family:${FONT}; font-size:${size}; line-height:18px; font-weight:500; color:#94A3B8; text-align:center;">${esc(d.footerMeta)} &nbsp;&bull;&nbsp; <a href="#unsubscribe" target="_blank" style="color:#64748B; text-decoration:underline;">Unsubscribe</a></div>`;
/** Helpline cards (or small pills when compact) and the footer line with the unsubscribe link. */
function helplines(d: D, compact = false) {
  const phones = d.phones.map((x) => x.trim()).filter(Boolean);
  const label = d.helpLabel.trim() && phones.length ? `<div style="font-family:${FONT}; font-size:${compact ? "11.5px" : "12px"}; line-height:18px; font-weight:600; color:#64748B; margin-bottom:${compact ? 9 : 12}px;">${esc(d.helpLabel)}</div>` : "";
  if (compact) {
    const pill = (n: string, i: number) => { const [bg, light] = tone(PHONE_TONES[i % 3]); return `<a href="${telHref(n)}" style="display:inline-block; background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:999px; padding:5px 12px 5px 6px; margin:0 3px 6px 3px; text-decoration:none; box-shadow:0 3px 8px -3px rgba(15,23,42,0.07); vertical-align:middle;"><span style="display:inline-block; width:22px; height:22px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg,${light},${bg}); text-align:center; line-height:22px; vertical-align:middle; margin-right:6px;">${icon("phone", 11, "display:inline-block;vertical-align:middle;margin-top:-2px;")}</span><span style="font-family:${FONT}; font-size:11.5px; line-height:16px; font-weight:700; color:#0F172A; vertical-align:middle;">${esc(n)}</span></a>`; };
    return `<table ${T} style="border-top:1px solid #E2E8F0;"><tr><td align="center" style="padding-top:14px; text-align:center;">${label}${phones.length ? `<div style="font-size:0; line-height:0; text-align:center; margin-bottom:10px;">${phones.map(pill).join("")}</div>` : ""}${footLine(d, "11px")}</td></tr></table>`;
  }
  const w = phones.length ? (100 / phones.length).toFixed(2) : "100";
  const card = (n: string, i: number) => { const [bg, light] = tone(PHONE_TONES[i % 3]); return `<td width="${w}%" valign="top" class="ep-stack${i === phones.length - 1 ? " ep-last" : ""}" style="padding-left:${i ? 3 : 0}px; padding-right:${i < phones.length - 1 ? 3 : 0}px;"><a href="${telHref(n)}" style="text-decoration:none; display:block;"><table ${T} style="background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:14px; box-shadow:0 4px 12px -4px rgba(15,23,42,0.07);"><tr>
<td width="38" valign="middle" style="padding:8px 0 8px 8px;"><table role="presentation" width="28" height="28" cellpadding="0" cellspacing="0" border="0" bgcolor="${bg}" style="width:28px; height:28px; border-radius:999px; background-color:${bg}; background-image:linear-gradient(135deg, ${light}, ${bg});"><tr><td align="center" valign="middle" style="line-height:0;">${icon("phone", 13)}</td></tr></table></td>
<td valign="middle" style="padding:8px 6px 8px 4px; text-align:left;"><div style="font-family:${FONT}; font-size:9px; line-height:12px; font-weight:700; color:#94A3B8; text-transform:uppercase;">HELPLINE${phones.length > 1 ? ` ${i + 1}` : ""}</div><div style="font-family:${FONT}; font-size:12px; line-height:16px; font-weight:800; color:#0F172A;">${esc(n)}</div></td></tr></table></a></td>`; };
  return `<table ${T} style="border-top:1px solid #E2E8F0;"><tr><td align="center" style="padding-top:18px; text-align:center;">${label}${phones.length ? `<table ${T} style="margin-bottom:14px;"><tr>${phones.map(card).join("")}</tr></table>` : ""}${footLine(d, "11.5px")}</td></tr></table>`;
}

const primary = (d: D) => `<table ${T} align="center" style="margin:0 auto 10px auto;"><tr><td align="center" bgcolor="#2563EB" style="border-radius:999px; background-color:#2563EB; background-image:linear-gradient(135deg, #4F46E5 0%, #2563EB 100%); box-shadow:0 10px 22px -6px rgba(37,99,235,0.42);"><a href="${pay(d)}" target="_blank" class="ep-btn" style="display:block; padding:13px 18px; font-family:${FONT}; font-size:14px; line-height:20px; font-weight:700; color:#FFFFFF; text-decoration:none; border-radius:999px; text-align:center;">${esc(d.ctaPrimary)} &nbsp;&rarr;</a></td></tr></table>`;
const play = (d: D) => (d.playIcon ? `<img src="/email-icons/play.png" width="16" height="16" alt="Google Play" style="display:inline-block; width:16px; height:16px; border:0; vertical-align:middle; margin:-3px 7px 0 0;">` : "");
const secondaryOn = (d: D) => !!d.ctaSecondary.trim() && !!site(d.appLink); // a second button with no link is left out
function dual(d: D) {
  if (!secondaryOn(d)) return primary(d);
  return `<table ${T} align="center" style="margin:0 auto 12px auto;"><tr>
<td width="58%" align="center" valign="middle" class="ep-stack" style="padding-right:6px;"><table ${T}><tr><td align="center" bgcolor="#2563EB" style="border-radius:999px; background-color:#2563EB; background-image:linear-gradient(135deg, #4F46E5 0%, #2563EB 100%); box-shadow:0 10px 22px -6px rgba(37,99,235,0.42);"><a href="${pay(d)}" target="_blank" class="ep-btn" style="display:block; padding:12px 16px; font-family:${FONT}; font-size:13.5px; line-height:19px; font-weight:700; color:#FFFFFF; text-decoration:none; border-radius:999px; text-align:center;">${esc(d.ctaPrimary)} &rarr;</a></td></tr></table></td>
<td width="42%" align="center" valign="middle" class="ep-stack ep-last" style="padding-left:6px;"><table ${T}><tr><td align="center" style="border-radius:999px; background-color:#FFFFFF; border:1px solid #CBD5E1; box-shadow:0 4px 12px -4px rgba(15,23,42,0.08);"><a href="${href(d.appLink)}" target="_blank" class="ep-btn" style="display:block; padding:11px 14px; font-family:${FONT}; font-size:13px; line-height:19px; font-weight:700; color:#0F172A; text-decoration:none; border-radius:999px; text-align:center;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></td></tr></table></td></tr></table>`;
}
/** Picks a small icon for one part of the payment note ("UPI", "QR से…", "Card"…). */
const payIcon = (t: string) => (/qr/i.test(t) ? "qr" : /upi/i.test(t) ? "upi" : /card|debit|credit|emi/i.test(t) ? "card" : /phonepe|pay|wallet/i.test(t) ? "wallet" : /तुरंत|instant|active/i.test(t) ? "zap" : "");
/** The payment note as small pills with icons: "UPI • PhonePe • QR" becomes three pills. */
const micro = (d: D, style: string) => {
  const parts = d.micro.split(/\s*[•|]\s*/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return "";
  return `<div style="${style} line-height:26px; text-align:center;">${parts.map((t) => { const i = payIcon(t); return `<span style="display:inline-block; white-space:nowrap; margin:2px 3px; padding:2px 9px 2px ${i ? 6 : 9}px; background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:999px; font-size:11px; line-height:18px; font-weight:600; color:#475569; vertical-align:middle;">${i ? `<img src="/email-icons/pay-${i}.png" width="12" height="12" alt="" style="display:inline-block; width:12px; height:12px; border:0; vertical-align:middle; margin:-2px 4px 0 0;">` : ""}${esc(t)}</span>`; }).join("")}</div>`;
};
const offPill = (d: D, size = "11px", pad = "3px 10px", ml = "8px") => (d.off.trim() ? `<span style="display:inline-block; background-color:#ECFDF5; border:1px solid #A7F3D0; color:#059669; font-size:${size}; font-weight:700; padding:${pad}; border-radius:999px; margin-left:${ml}; vertical-align:middle;">${esc(d.off)}</span>` : "");
const mrp = (d: D, size = "13px", ml = "8px") => (d.mrp.trim() ? `<span style="font-size:${size}; color:#94A3B8; text-decoration:line-through; margin-left:${ml}; vertical-align:middle;">${esc(d.mrp)}</span>` : "");
/** Red badge with a cross icon above the heading ("Payment Failed"), so the reason for the email is clear at a glance. */
const alertPill = (d: D) => (d.alert.trim() ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 10px auto;"><tr><td bgcolor="#FEF2F2" style="background-color:#FEF2F2; border:1px solid #FECACA; border-radius:999px; padding:4px 14px 4px 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="22" height="22" bgcolor="#DC2626" style="width:22px; height:22px; border-radius:999px; background-color:#DC2626; background-image:linear-gradient(135deg,#F87171,#DC2626); text-align:center; line-height:0;">${icon("x", 14, "display:inline-block; margin-top:4px;")}</td><td style="padding-left:7px; font-family:${FONT}; font-size:12px; line-height:16px; font-weight:800; color:#B91C1C; letter-spacing:0.2px;">${esc(d.alert)}</td></tr></table></td></tr></table>` : "");
const h1 = (d: D, size: string, line: string, extra = "") => alertPill(d) + `<h1 class="ep-h1" style="margin:0 auto 8px auto; font-family:${FONT}; font-size:${size}; line-height:${line}; font-weight:800; color:#0F172A; text-align:center;${extra}">${esc(d.h1Plain)} <span class="ep-grad" style="color:#4F46E5;">${esc(d.h1Grad)}</span></h1>`;
const subP = (d: D, size: string, line: string, max: number, mb = "16px") => `<p class="ep-sub" style="margin:0 auto ${mb} auto; max-width:${max}px; font-size:${size}; line-height:${line}; color:#475569; text-align:center;">${esc(d.sub)}</p>`;
const badge = (d: D) => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td style="background-color:#FFFFFF; border:1px solid #F0ABFC; border-radius:999px; padding:5px 14px; box-shadow:0 4px 12px -4px rgba(192,132,252,0.25);"><span style="display:inline-block; width:8px; height:8px; border-radius:999px; background-color:#F43F5E; vertical-align:middle; margin-right:7px;"></span><span style="font-size:11.5px; font-weight:700; color:#4338CA; vertical-align:middle;">${[d.brand, d.order].map((x) => x.trim()).filter(Boolean).map(esc).join(" &bull; ")}</span></td></tr></table>`;
const logo = (d: D) => (d.logo.trim() ? `<div style="text-align:center; margin:0 0 12px 0;"><img src="${esc(d.logo.trim())}" alt="${esc(d.brand)}" height="44" style="display:inline-block; height:44px; width:auto; max-width:200px; border:0;"></div>` : "");
const card = (w: number, radius: number, inner: string) => `<table role="presentation" width="${w}" align="center" cellpadding="0" cellspacing="0" border="0" class="ep-card" style="width:100%; max-width:${w}px; margin:0 auto; ${CARD_BG} border:1px solid #E2E8F0; border-radius:${radius}px; overflow:hidden; box-shadow:0 22px 52px -14px rgba(79,70,229,0.13);">${inner}</table>`;
const pad = (inner: string, p = "24px 24px 20px 24px", center = true) => `<tr><td ${center ? `align="center" ` : ""}class="ep-pad" style="padding:${p};${center ? " text-align:center;" : ""}">${inner}</td></tr>`;

const STYLE = `<style>
@supports (-webkit-background-clip:text) { .ep-grad { background:linear-gradient(90deg,#2563EB 0%,#7C3AED 52%,#DB2777 100%); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; } }
@media only screen and (max-width:520px) {
  .ep-outer { padding:10px 8px !important; }
  .ep-card { width:100% !important; max-width:100% !important; border-radius:22px !important; }
  .ep-pad { padding:20px 16px 18px 16px !important; }
  .ep-h1 { font-size:22px !important; line-height:30px !important; }
  .ep-sub { font-size:13px !important; line-height:20px !important; }
  .ep-stack { display:block !important; width:100% !important; max-width:100% !important; padding:0 0 10px 0 !important; box-sizing:border-box !important; }
  .ep-last { padding-bottom:0 !important; }
  .ep-split { border-left:0 !important; border-top:1px dashed #CBD5E1 !important; padding-top:12px !important; margin-top:4px !important; }
  .ep-center { text-align:center !important; }
  .ep-btn { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:center !important; }
}
</style>`;

/** The email body for these fields: hidden preheader, the chosen layout on the pastel card, and the saved fields. */
export function pastelHtml(design: Design): string {
  const d: D = { ...pastelDefaults(), ...design } as unknown as D;
  const n = Math.min(10, Math.max(1, Math.round(Number(design.layout) || 1)));
  const box = `background-color:#F5F9FF; background-image:linear-gradient(135deg, #FFFFFF 0%, #F0F7FF 100%); border:1px solid #DBEAFE; border-radius:18px;`;
  let body: string;
  switch (n) {
    case 2: body = card(600, 26,
      `<tr><td style="padding:16px 24px; border-bottom:1px solid #E2E8F0; background-color:rgba(255,255,255,0.75);"><table ${T}><tr><td align="left" valign="middle">${d.logo.trim() ? `<img src="${esc(d.logo.trim())}" alt="" height="28" style="height:28px; width:auto; max-width:120px; vertical-align:middle; margin-right:8px; border:0;">` : `<span style="display:inline-block; width:8px; height:8px; border-radius:999px; background-color:#F43F5E; vertical-align:middle; margin-right:6px;"></span>`}<span style="font-size:12.5px; font-weight:800; color:#4338CA; vertical-align:middle; text-transform:uppercase;">${esc(d.brand)}</span></td>${d.order.trim() ? `<td align="right" valign="middle"><span style="display:inline-block; background-color:#FFFFFF; border:1px solid #E9D5FF; border-radius:999px; padding:4px 12px; font-size:11px; font-weight:700; color:#6D28D9;">${esc(d.order)}</span></td>` : ""}</tr></table></td></tr>` +
      pad(h1(d, "24px", "32px") + subP(d, "13px", "20px", 460, "18px") +
        `<table ${T} style="background-color:#FFFFFF; border:1px solid #BFDBFE; border-radius:20px; margin-bottom:16px; box-shadow:0 10px 26px -12px rgba(37,99,235,0.16);"><tr><td style="padding:16px 18px;"><table ${T}><tr>
<td width="64%" valign="middle" class="ep-stack ep-center" style="padding-right:10px; text-align:left;"><div style="font-size:16.5px; font-weight:800; color:#0F172A; margin-bottom:3px;">${esc(d.batchTitle)}</div><div style="font-size:11.5px; color:#64748B;">${esc(d.batchExams)}</div></td>
<td width="36%" valign="middle" align="right" class="ep-stack ep-last ep-center ep-split" style="padding-left:10px; border-left:1px dashed #CBD5E1;">${d.mrp.trim() ? `<div style="font-size:12px; color:#94A3B8; text-decoration:line-through; font-weight:600;">${esc(d.mrp)}</div>` : ""}<div style="font-size:26px; line-height:30px; font-weight:800; color:#0F172A; margin:2px 0;">${esc(d.price)}</div>${offPill(d, "10.5px", "2px 9px", "0")}</td></tr></table></td></tr></table>` +
        primary(d) + (secondaryOn(d) ? `<div style="text-align:center; margin-bottom:16px;"><a href="${href(d.appLink)}" target="_blank" style="font-size:12.5px; font-weight:700; color:#4F46E5; text-decoration:none;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></div>` : "") +
        tiles(d) + helplines(d), "24px 24px 20px 24px", false));
      break;
    case 3: body = card(560, 24, pad(logo(d) + badge(d) + h1(d, "23px", "30px") + subP(d, "12.5px", "19px", 440, "14px") +
      `<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:18px; margin-bottom:14px; box-shadow:0 8px 20px -10px rgba(37,99,235,0.16);"><tr><td align="center" style="padding:14px 16px;"><div style="font-size:15px; font-weight:800; color:#0F172A;">${esc(d.batchTitle)}</div><div style="font-size:11.5px; color:#64748B; margin:2px 0 10px 0;">${esc(d.batchExams)}</div><div style="margin-bottom:12px;"><span style="font-size:26px; font-weight:800; color:#0F172A; vertical-align:middle;">${esc(d.price)}</span>${mrp(d, "13px", "6px")}${offPill(d, "10.5px", "3px 9px", "6px")}</div>${primary(d)}${micro(d, "margin:0; font-size:11px; color:#64748B;")}</td></tr></table>` +
      `<div style="margin-bottom:14px;">${tiles(d, false, false)}</div>` + helplines(d, true), "22px 22px 18px 22px"));
      break;
    case 4: body = card(580, 26, pad(logo(d) + badge(d) + h1(d, "25px", "33px") + subP(d, "13px", "20px", 450, "0"), "24px 24px 16px 24px") +
      `<tr><td style="padding:0;"><table ${T}><tr><td width="14" style="width:14px; height:24px; background-color:#F6F7FB; border-radius:0 999px 999px 0; font-size:0; line-height:0;">&nbsp;</td><td style="padding:0 10px;"><div style="border-top:2px dashed #C7D2FE; height:1px; font-size:0; line-height:0;">&nbsp;</div></td><td width="14" style="width:14px; height:24px; background-color:#F6F7FB; border-radius:999px 0 0 999px; font-size:0; line-height:0;">&nbsp;</td></tr></table></td></tr>` +
      pad(`<table ${T} style="background-color:#F5F9FF; border-radius:18px; margin-bottom:16px;"><tr><td align="center" style="padding:14px 16px; text-align:center;">${d.offerLabel.trim() ? `<div style="font-size:11px; font-weight:700; color:#4F46E5; letter-spacing:0.6px; text-transform:uppercase; margin-bottom:3px;">${esc(d.offerLabel)}</div>` : ""}<div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:2px;">${esc(d.batchTitle)}</div><div style="font-size:11.5px; color:#64748B; margin-bottom:8px;">${esc(d.batchExams)}</div><div><span style="font-size:28px; font-weight:800; color:#0F172A; vertical-align:middle;">${esc(d.price)}</span>${mrp(d, "13.5px")}${offPill(d)}</div></td></tr></table>` +
        `<div style="margin-bottom:16px;">${tiles(d, false, true)}</div>` + dual(d) + helplines(d, true), "16px 24px 20px 24px"));
      break;
    case 5: {
      const STEP = [["#3B82F6", "#2563EB"], ["#8B5CF6", "#6D28D9"], ["#22C55E", "#16A34A"]];
      const steps = d.steps.filter(([a, b]) => a.trim() || b.trim());
      body = card(600, 26, pad(logo(d) + badge(d) + h1(d, "25px", "33px") + subP(d, "13px", "20px", 460, "18px") +
        (steps.length ? `<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:20px; margin-bottom:16px;"><tr><td style="padding:16px 14px;"><table ${T}><tr>${steps.map(([a, b], i) => `<td width="${(100 / steps.length).toFixed(2)}%" align="center" valign="top" class="ep-stack${i === steps.length - 1 ? " ep-last" : ""}" style="padding:0 6px; text-align:center;"><div style="width:34px; height:34px; line-height:34px; border-radius:999px; background-color:${STEP[i % 3][1]}; background-image:linear-gradient(135deg,${STEP[i % 3][0]},${STEP[i % 3][1]}); color:#FFFFFF; font-size:13px; font-weight:800; margin:0 auto 6px auto;">${i + 1}</div><div style="font-size:12px; font-weight:800; color:#0F172A; margin-bottom:2px;">${esc(a)}</div><div style="font-size:10.5px; color:#64748B;">${esc(b)}</div></td>`).join("")}</tr></table></td></tr></table>` : "") +
        `<table ${T} style="background-color:#F0F7FF; border:1px solid #BFDBFE; border-radius:16px; margin-bottom:16px;"><tr><td align="center" style="padding:12px 16px; text-align:center;"><span style="font-size:14.5px; font-weight:800; color:#0F172A;">${esc(d.batchTitle)}</span><span style="color:#94A3B8; margin:0 6px;">&bull;</span><span style="font-size:18px; font-weight:800; color:#2563EB;">${esc(d.price)}</span>${mrp(d, "12px", "4px")}</td></tr></table>` +
        dual(d) + `<div style="margin-top:14px;">${tiles(d)}</div>` + helplines(d), "26px 24px 20px 24px"));
      break;
    }
    case 6: body = card(580, 26, `<tr><td align="center" bgcolor="#4F46E5" style="background-color:#4F46E5; background-image:linear-gradient(90deg, #2563EB 0%, #7C3AED 55%, #DB2777 100%); padding:9px 16px; font-size:11.5px; font-weight:700; color:#FFFFFF; text-align:center;">${[d.brand, d.off.trim() ? `${esc(d.off)} Offer Locked` : "", d.order.trim() ? `(${esc(d.order)})` : ""].filter(Boolean).map((x, i) => (i ? x : esc(x))).join(" &bull; ")}</td></tr>` +
      pad(logo(d) + (d.alert.trim() ? "" : `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td align="center" valign="middle" width="52" height="52" style="width:52px; height:52px; background-color:#FFFFFF; border-radius:18px; border:1px solid #FECDD3; box-shadow:0 8px 20px -6px rgba(244,63,94,0.28); padding:6px;"><table role="presentation" width="40" height="40" cellpadding="0" cellspacing="0" border="0" bgcolor="#F43F5E" style="width:40px; height:40px; border-radius:12px; background-color:#F43F5E; background-image:linear-gradient(135deg,#FB7185,#E11D48);"><tr><td align="center" valign="middle" style="line-height:0;">${icon("x", 22, "display:inline-block;")}</td></tr></table></td></tr></table>`) +
        h1(d, "24px", "32px") + subP(d, "13px", "20px", 450) +
        `<table ${T} style="background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:20px; margin-bottom:16px; box-shadow:0 10px 24px -10px rgba(15,23,42,0.08);"><tr><td align="center" style="padding:16px;"><div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:2px;">${esc(d.batchTitle)}</div><div style="font-size:11.5px; color:#64748B; margin-bottom:10px;">${esc(d.batchExams)}</div><div style="margin-bottom:12px;"><span style="font-size:28px; font-weight:800; color:#0F172A; vertical-align:middle;">${esc(d.price)}</span>${mrp(d, "13.5px", "6px")}${offPill(d, "11px", "3px 10px", "6px")}</div>${primary(d)}${micro(d, "margin:0; font-size:11px; color:#64748B;")}</td></tr></table>` +
        tiles(d) + helplines(d, true)));
      break;
    case 7: body = card(600, 26, pad(logo(d) + badge(d) + h1(d, "24px", "32px") + subP(d, "13px", "20px", 460) + `<div style="margin-bottom:16px;">${tiles(d, false, false)}</div>` +
      `<table ${T} bgcolor="#1E1B4B" style="background-color:#1E1B4B; background-image:linear-gradient(135deg, #312E81 0%, #1D4ED8 100%); border-radius:20px; margin-bottom:18px; box-shadow:0 14px 30px -10px rgba(37,99,235,0.45);"><tr><td align="center" style="padding:18px 18px; text-align:center;"><div style="font-size:13px; font-weight:700; color:#E0E7FF; margin-bottom:4px;">${esc(d.batchTitle)}${d.off.trim() ? ` (${esc(d.off)})` : ""}</div><div style="margin-bottom:14px;"><span style="font-size:28px; font-weight:800; color:#FFFFFF; vertical-align:middle;">${esc(d.price)}</span>${d.mrp.trim() ? `<span style="font-size:13.5px; color:#93C5FD; text-decoration:line-through; margin-left:8px; vertical-align:middle;">${esc(d.mrp)}</span>` : ""}</div><table ${T}><tr><td align="center" bgcolor="#FFFFFF" style="border-radius:999px; background-color:#FFFFFF;"><a href="${pay(d)}" target="_blank" class="ep-btn" style="display:block; padding:12px 18px; font-size:14px; font-weight:800; color:#1D4ED8; text-decoration:none; border-radius:999px; text-align:center;">${esc(d.ctaPrimary)} &rarr;</a></td></tr></table></td></tr></table>` +
      helplines(d)));
      break;
    case 8: {
      const row = (l: string, r: string, ls: string, rs: string, border: string, bg = "") => `<tr><td style="padding:12px 16px; border-bottom:${border};${bg}"><table ${T}><tr><td align="left" style="${ls}">${l}</td><td align="right" style="${rs}">${r}</td></tr></table></td></tr>`;
      body = card(580, 26, pad(logo(d) + badge(d) + h1(d, "24px", "32px") + subP(d, "13px", "20px", 450) +
        `<table ${T} style="background-color:#FFFFFF; border:1px solid #DBEAFE; border-radius:18px; margin-bottom:16px; overflow:hidden;">` +
        row("Batch Name", esc(d.batchTitle), "font-size:12px; color:#64748B; font-weight:600;", "font-size:12.5px; color:#0F172A; font-weight:800;", "1px solid #F1F5F9") +
        (d.mrp.trim() ? row("Regular Price", esc(d.mrp), "font-size:12px; color:#64748B; font-weight:600;", "font-size:12.5px; color:#94A3B8; text-decoration:line-through; font-weight:600;", "1px solid #F1F5F9") : "") +
        (d.off.trim() ? row("Special Offer", esc(d.off), "font-size:12px; color:#059669; font-weight:700;", "font-size:12px; color:#059669; font-weight:800;", "1px dashed #CBD5E1") : "") +
        row("Total Payable", esc(d.price), "font-size:13.5px; color:#0F172A; font-weight:800;", "font-size:20px; color:#2563EB; font-weight:800;", "0", " background-color:#F8FAFF;") + `</table>` +
        dual(d) + `<div style="margin-top:14px;">${tiles(d)}</div>` + helplines(d, true)));
      break;
    }
    case 9: body = card(540, 28, pad((d.logo.trim() ? logo(d) : `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td align="center" valign="middle" width="52" height="52" bgcolor="#4F46E5" style="width:52px; height:52px; border-radius:18px; background-color:#4F46E5; background-image:linear-gradient(135deg,#4F46E5,#2563EB); box-shadow:0 10px 22px -6px rgba(37,99,235,0.45); line-height:0;">${icon("grad", 22, "display:inline-block;")}</td></tr></table>`) +
      `<div style="font-size:11.5px; font-weight:800; color:#4338CA; letter-spacing:0.5px; margin-bottom:6px; text-transform:uppercase;">${[d.brand, d.order].map((x) => x.trim()).filter(Boolean).map(esc).join(" &bull; ")}</div>` + h1(d, "23px", "30px") + subP(d, "12.5px", "19px", 420, "14px") +
      `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px auto; background-color:#FFFFFF; border:1px solid #BFDBFE; border-radius:999px; box-shadow:0 8px 20px -8px rgba(37,99,235,0.2);"><tr><td style="padding:8px 20px;"><span style="font-size:13px; font-weight:700; color:#0F172A; vertical-align:middle;">${esc(d.batchTitle)}:</span><span style="font-size:20px; font-weight:800; color:#2563EB; margin-left:6px; vertical-align:middle;">${esc(d.price)}</span>${mrp(d, "12px", "4px")}</td></tr></table>` +
      primary(d) + (secondaryOn(d) ? `<table ${T} style="margin-bottom:16px;"><tr><td align="center" style="border-radius:999px; background-color:#FFFFFF; border:1px solid #CBD5E1;"><a href="${href(d.appLink)}" target="_blank" class="ep-btn" style="display:block; padding:11px 16px; font-size:13px; font-weight:700; color:#0F172A; text-decoration:none; border-radius:999px; text-align:center;">${play(d)}${esc(d.ctaSecondary)} &rarr;</a></td></tr></table>` : "") +
      tiles(d) + helplines(d, true), "24px 22px 20px 22px"));
      break;
    case 10: body = card(600, 26, pad(logo(d) + badge(d) + h1(d, "25px", "33px") + subP(d, "13px", "20px", 460) +
      `<table ${T} style="margin-bottom:14px;"><tr>
<td width="56%" valign="top" class="ep-stack" style="padding-right:6px;"><table ${T} style="background-color:#F0F7FF; border:1px solid #BFDBFE; border-radius:18px;"><tr><td style="padding:15px 16px; text-align:left;">${d.off.trim() ? `<span style="display:inline-block; background-color:#ECFDF5; border:1px solid #A7F3D0; color:#059669; font-size:10px; font-weight:800; padding:2px 8px; border-radius:999px; margin-bottom:6px;">${esc(d.off)}</span>` : ""}<div style="font-size:15px; font-weight:800; color:#0F172A;">${esc(d.batchTitle)}</div><div style="font-size:11px; color:#64748B; margin-bottom:8px;">${esc(d.batchExams)}</div><div><span style="font-size:24px; font-weight:800; color:#1D4ED8;">${esc(d.price)}</span>${d.mrp.trim() ? `<span style="font-size:12px; color:#94A3B8; text-decoration:line-through; margin-left:6px;">${esc(d.mrp)}</span>` : ""}</div></td></tr></table></td>
<td width="44%" valign="top" class="ep-stack ep-last" style="padding-left:6px;"><table ${T} style="background-color:#ECFDF5; border:1px solid #A7F3D0; border-radius:18px;"><tr><td style="padding:15px 14px; text-align:left;"><table role="presentation" width="32" height="32" cellpadding="0" cellspacing="0" border="0" bgcolor="#0D9488" style="width:32px; height:32px; border-radius:999px; background-color:#0D9488; background-image:linear-gradient(135deg,#14B8A6,#0D9488); margin-bottom:8px;"><tr><td align="center" valign="middle" style="line-height:0;">${icon("shield")}</td></tr></table><div style="font-size:13px; font-weight:800; color:#065F46; margin-bottom:3px;">${esc(d.refundTitle)}</div><div style="font-size:11px; line-height:16px; color:#047857;">${esc(d.refundSub)}</div></td></tr></table></td></tr></table>` +
      dual(d) + micro(d, "margin:0 0 14px 0; font-size:11px; color:#64748B; text-align:center;") + tiles(d) + helplines(d)));
      break;
    default: body = card(600, 26, pad(logo(d) + badge(d) + h1(d, "26px", "34px", " margin-bottom:4px;") +
      `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 12px auto;"><tr><td style="width:130px; height:4px; border-radius:999px; background-color:#7C3AED; background-image:linear-gradient(90deg, #2563EB, #7C3AED, #DB2777); font-size:0; line-height:0;">&nbsp;</td></tr></table>` +
      subP(d, "13.5px", "21px", 470) +
      `<table ${T} style="${box} margin-bottom:16px;"><tr><td align="center" style="padding:15px 16px; text-align:center;"><div style="font-size:16px; font-weight:800; color:#0F172A; margin-bottom:3px;">${esc(d.batchTitle)}</div><div style="font-size:12px; color:#64748B; margin-bottom:10px;">${esc(d.batchExams)}</div><div style="border-top:1px dashed #CBD5E1; padding-top:10px;"><span style="font-size:25px; font-weight:800; color:#0F172A; vertical-align:middle;">${esc(d.price)}</span>${mrp(d)}${offPill(d)}</div></td></tr></table>` +
      dual(d) + micro(d, "margin:0 0 16px 0; font-size:11.5px; color:#64748B; text-align:center;") + tiles(d) + helplines(d), "26px 24px 20px 24px"));
  }
  const pre = `<div style="display:none; font-size:1px; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">${esc(d.sub)}${d.batchTitle.trim() ? ` — ${esc(d.batchTitle)} (${esc(d.price)})` : ""}</div>`;
  const saved = `<div class="ep-design" title="${b64(JSON.stringify({ ...design, layout: n }))}" style="display:none; max-height:0; overflow:hidden;"></div>`;
  return `${STYLE}${saved}${pre}<table ${T} style="width:100%; background-color:#F6F7FB; font-family:${FONT}; color:#0F172A;"><tr><td align="center" class="ep-outer" style="padding:18px 10px;">${body}</td></tr></table>`;
}
