// Ready-made starting points ("kits") for the Soft Pastel designer, one per kind of email (payment failed for a course or a test series,
// demo, test result, welcome after purchase, renewal, offer…), and the helpers that turn the built-in templates and automation emails
// into pastel designs. Plain data and string work only: used by the designer in the browser and by the server.
import { BRAND_LOGO, PRODUCT_TILES, pastelDefaults, pastelHtml, type Design, type LayoutOverrides, type Tile, type Tone } from "./pastel.ts";

export type Kit = { label: string; group: string; d: Partial<Design> };
const copy = (k: keyof typeof PRODUCT_TILES) => PRODUCT_TILES[k].map((x) => ({ ...x }));
const NO_PRICE: Partial<Design> = { price: "", mrp: "", off: "" };
const STEPS_PAY: [string, string][] = [["नीचे क्लिक करें", "Retry लिंक खोलें"], ["UPI / QR से पे करें", "1 मिनट का काम"], ["तुरंत शुरू", "My Course में Add"]];

export const KITS: Record<string, Kit> = {
  course_failed: { label: "Payment failed: Course / Batch", group: "Payment failed", d: {} },
  test_failed: { label: "Payment failed: Test Series", group: "Payment failed", d: {
    h1Plain: "Test Series का Payment", h1Grad: "अधूरा रह गया!", batchTitle: "{{course|आपकी Test Series}}", batchExams: "Full Mock • Sectional • PYQ • All India Rank",
    price: "₹199/-", mrp: "₹499/-", off: "60% OFF", ctaPrimary: "Payment पूरा करें — Tests Unlock करें", tiles: copy("test"),
    motivation: "रोज़ एक Mock Test = Exam Day पर पूरा Confidence!", steps: [["नीचे क्लिक करें", "Retry लिंक खोलें"], ["UPI / QR से पे करें", "1 मिनट का काम"], ["Tests तुरंत Unlock", "आज ही पहला Mock दें"]],
    refundTitle: "Safe Refund", refundSub: "पैसे कटे तो 24–48 घंटे में वापस।", layout: 5 } },
  other_failed: { label: "Payment failed: Other product (common)", group: "Payment failed", d: {
    h1Plain: "आपका Payment", h1Grad: "पूरा नहीं हुआ!", batchTitle: "{{course|आपका Order}}", batchExams: "", price: "", mrp: "", off: "", ctaPrimary: "Payment दोबारा करें",
    tiles: copy("other"), motivation: "", steps: STEPS_PAY, layout: 8 } },
  enquiry: { label: "New enquiry / follow-up", group: "Leads", d: {
    alert: "Admission Open", alertTone: "blue", h1Plain: "आपकी तैयारी", h1Grad: "आज से शुरू!", sub: "नमस्ते {{first_name|दोस्त}}, आपने {{course|हमारे Batch}} के बारे में पूछा था। ये रहा अगला कदम।",
    ...NO_PRICE, batchTitle: "{{course|हमारे Batches}}", ctaPrimary: "Batch देखें और Join करें", motivation: "जल्दी शुरू करेंगे तो Revision के लिए ज़्यादा समय मिलेगा।", layout: 1 } },
  demo: { label: "Demo class booked / reminder", group: "Leads", d: {
    alert: "Demo Class Booked", alertTone: "green", h1Plain: "आपकी Demo Class", h1Grad: "Confirm है!", sub: "नमस्ते {{first_name|दोस्त}}, {{course|हमारे Course}} की Demo Class {{event_date|तय तारीख}} को है।",
    ...NO_PRICE, batchTitle: "{{course|Demo Class}}", batchExams: "{{event_date|जल्द}}", ctaPrimary: "Demo Class Join करें",
    steps: [["App खोलें", "Login करें"], ["Demo Class Join करें", "समय पर पहुँचें"], ["Doubt पूछें", "Class के बाद"]], layout: 5 } },
  app: { label: "App signup / welcome", group: "Leads", d: {
    alert: "Welcome", alertTone: "green", h1Plain: "App में आपका", h1Grad: "स्वागत है!", sub: "नमस्ते {{first_name|दोस्त}}, Free Tests और Demo Classes से शुरुआत कीजिए।",
    ...NO_PRICE, batchTitle: "", ctaPrimary: "App में Free Test दें", layout: 9 } },
  test_result: { label: "Test result / score", group: "Tests", d: {
    alert: "Test Result", alertTone: "blue", h1Plain: "आपका Score", h1Grad: "{{score_percent}}%", sub: "नमस्ते {{first_name|दोस्त}}, {{test_title|आपके Test}} में आपके {{marks}} / {{total_marks}} Marks आए।",
    ...NO_PRICE, batchTitle: "{{course|Full Course}}", batchExams: "Live Classes • Doubt Support • Weekly Tests", ctaPrimary: "Score सुधारने के लिए Join करें", tiles: copy("test"), layout: 7 } },
  welcome: { label: "Purchase done: welcome (Course)", group: "Buyers", d: {
    alert: "Payment Successful", alertTone: "green", h1Plain: "Batch में आपका", h1Grad: "स्वागत है!", sub: "नमस्ते {{first_name|दोस्त}}, आप {{course|अपने Batch}} में Enrol हो गए हैं। ऐसे शुरू कीजिए:",
    ...NO_PRICE, batchTitle: "{{course|आपका Batch}}", batchExams: "", ctaPrimary: "App खोलें और पढ़ाई शुरू करें", micro: "",
    steps: [["App खोलें", "Login करें"], ["My Course खोलें", "Batch पहले से Unlock"], ["पहली Class देखें", "आज ही"]], layout: 5 } },
  test_welcome: { label: "Purchase done: Test Series", group: "Buyers", d: {
    alert: "Tests Unlocked", alertTone: "green", h1Plain: "आपकी Test Series", h1Grad: "Unlock हो गई!", sub: "नमस्ते {{first_name|दोस्त}}, {{course|आपकी Test Series}} अब App में है।",
    ...NO_PRICE, batchTitle: "{{course|आपकी Test Series}}", batchExams: "Full Mock • Sectional • PYQ", ctaPrimary: "पहला Mock Test दें", micro: "", tiles: copy("test"),
    steps: [["App खोलें", "Login करें"], ["Test Series खोलें", "My Course में"], ["पहला Mock दें", "Rank देखें"]], layout: 5 } },
  other_welcome: { label: "Purchase done: Other product (common)", group: "Buyers", d: {
    alert: "Order Successful", alertTone: "green", h1Plain: "धन्यवाद,", h1Grad: "{{first_name|दोस्त}}!", sub: "आपका {{course|Order}} तैयार है। नीचे से खोलिए।",
    ...NO_PRICE, batchTitle: "{{course|आपका Order}}", batchExams: "", ctaPrimary: "अभी खोलें", micro: "", tiles: copy("digital"), layout: 9 } },
  upsell: { label: "Buyer follow-up / next offer", group: "Buyers", d: {
    alert: "Special for You", alertTone: "blue", h1Plain: "अगला कदम,", h1Grad: "Selection की ओर!", sub: "नमस्ते {{first_name|दोस्त}}, आपकी तैयारी को और मज़बूत करने के लिए:",
    ...NO_PRICE, ctaPrimary: "Offer देखें", layout: 10 } },
  renewal: { label: "Access ending: renew", group: "Buyers", d: {
    alert: "Access Ending Soon", alertTone: "amber", h1Plain: "आपका Access", h1Grad: "{{expiry_date|जल्द}} तक है", sub: "नमस्ते {{first_name|दोस्त}}, Renew कीजिए ताकि Classes, Notes और Tests चलते रहें।",
    ...NO_PRICE, batchTitle: "{{course|आपका Course}}", batchExams: "Access: {{expiry_date|जल्द}} तक", ctaPrimary: "Access Renew करें", layout: 6 } },
  refund: { label: "Refund processed", group: "Buyers", d: {
    alert: "Refund Processed", alertTone: "blue", h1Plain: "आपका Refund", h1Grad: "हो गया है", sub: "नमस्ते {{first_name|दोस्त}}, ₹{{amount}} का Refund process हो गया है।",
    ...NO_PRICE, batchTitle: "", ctaPrimary: "दूसरे Batches देखें", micro: "", hide: ["tiles"], layout: 3 } },
  launch: { label: "New batch launch", group: "Offers", d: {
    alert: "New Batch", alertTone: "blue", h1Plain: "नया Batch", h1Grad: "शुरू हो रहा है!", sub: "नमस्ते {{first_name|दोस्त}}, {{course|नया Batch}} {{event_date|जल्द}} से शुरू है।",
    batchTitle: "{{course|नया Batch}}", batchExams: "शुरू: {{event_date|जल्द}}", ctaPrimary: "अपनी Seat Book करें", layout: 1 } },
  offer: { label: "Offer / coupon / sale", group: "Offers", d: {
    alert: "Offer Ending Soon", alertTone: "amber", h1Plain: "Special Offer", h1Grad: "सिर्फ आपके लिए!", sub: "नमस्ते {{first_name|दोस्त}}, {{offer|यह Offer}} {{expiry_date|जल्द}} तक ही है।",
    coupon: true, timer: true, ctaPrimary: "Discount के साथ Join करें", layout: 4 } },
  test_offer: { label: "Test Series offer", group: "Offers", d: {
    alert: "Test Series Offer", alertTone: "amber", h1Plain: "Exam से पहले", h1Grad: "असली Practice!", sub: "नमस्ते {{first_name|दोस्त}}, {{course|Test Series}} अब Offer Price पर।",
    batchTitle: "{{course|Test Series}}", batchExams: "Full Mock • Sectional • PYQ • All India Rank", price: "₹699/-", mrp: "₹1,499/-", off: "53% OFF", ctaPrimary: "Test Series खरीदें",
    tiles: copy("test"), motivation: "रोज़ एक Mock Test = Exam Day पर पूरा Confidence!", layout: 7 } },
  common: { label: "Common (any product)", group: "Common", d: {
    alert: "", h1Plain: "नमस्ते", h1Grad: "{{first_name|दोस्त}}!", sub: "", body: "अपना संदेश यहाँ लिखिए।", ...NO_PRICE, batchTitle: "", ctaPrimary: "अभी देखें", micro: "", tiles: copy("other"), motivation: "", layout: 3 } },
};

/** Tiles that fit a product type: course, test, digital or other. */
export const tilesFor = (kind = "") => copy((["test", "digital", "other"].includes(kind) ? kind : "course") as keyof typeof PRODUCT_TILES);

/** The kit that fits an automation: its trigger, and the product type it is limited to (test series, digital, other). */
export function kitForTrigger(trigger: string, kind = ""): string {
  const prod = kind === "test" ? "test" : kind === "digital" || kind === "other" ? "other" : "course";
  switch (trigger) {
    case "payment.cancelled": return prod === "test" ? "test_failed" : prod === "other" ? "other_failed" : "course_failed";
    case "enrollment.created": return prod === "test" ? "test_welcome" : prod === "other" ? "other_welcome" : "welcome";
    case "lead.created": return "enquiry";
    case "demo.booked": return "demo";
    case "app.signup": return "app";
    case "test.submitted": return "test_result";
    case "course.expiring": return "renewal";
    case "payment.refunded": return "refund";
    case "batch.launch": return "launch";
    case "offer.expiring": return "offer";
    default: return "common";
  }
}

/** A kit's design with the business logo and the student-safe defaults for an email that code writes (no sample prices or phone numbers). */
export function kitDesign(kit: string, over: Partial<Design> = {}): Design {
  // Sample prices, sample exam names and sample motivation lines belong to the designer presets only: an email written by code shows none of them.
  return { ...pastelDefaults(), phones: [], appLink: "", footerMeta: "{{institute}}", logo: BRAND_LOGO, batchExams: "", motivation: "", ctaPrimary: "अभी Join करें", steps: STEPS_PAY,
    ...(KITS[kit] ?? KITS.common).d, ...NO_PRICE, kit, ...over };
}
export const kitHtml = (kit: string, over: Partial<Design> = {}, layouts?: LayoutOverrides) => pastelHtml(kitDesign(kit, over), layouts);

/** "Your demo is booked" → plain "Your demo is", coloured "booked". Short codes ({{course|our course}}) stay whole. */
export function splitTitle(title: string): [string, string] {
  const words = title.trim().match(/\{\{[^}]*\}\}\S*|\S+/g) ?? [];
  if (words.length < 2) return ["", words.join(" ")];
  const n = words.length > 4 ? 2 : 1;
  return [words.slice(0, -n).join(" "), words.slice(-n).join(" ")];
}

const EMOJI_ICON: [RegExp, string][] = [[/📺|🎥|▶/, "video"], [/📝|🧪|📄/, "file"], [/📊|📈|🏆|🥇/, "trophy"], [/🙋|💬|🤝/, "chat"], [/💡|🎯/, "target"], [/👨‍🏫|🎓/, "grad"],
  [/✅|✔|☑/, "check"], [/📅|🗓/, "calendar"], [/💳|💰|₹/, "rupee"], [/📚|📖/, "book"], [/📱/, "mobile"], [/🔔|⏰|⏳/, "clock"], [/🎁/, "gift"], [/⚡/, "zap"], [/🛡|🔒/, "shield"], [/[123]️⃣/, "star"]];
const COLORS = ["blue", "green", "purple", "orange", "pink", "teal"];
/** Turns [emoji, title, text] rows into tiles. */
export const rowsToTiles = (rows: [string, string, string][]): Tile[] =>
  rows.map(([e, a, b], i) => ({ icon: EMOJI_ICON.find(([r]) => r.test(e))?.[1] ?? "star", color: COLORS[i % COLORS.length], title: a.replace(/<[^>]+>/g, ""), sub: b.replace(/<[^>]+>/g, "") }));
const text = (h: string) => h.replace(/<br\s*\/?>/gi, " ").replace(/<(?!\/?b>)[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** An email written as HTML paragraphs (<p>…</p>, a link paragraph for the button, points tables, a callout) as a kit design. */
export function fromParagraphs(kit: string, title: string, html: string, over: Partial<Design> = {}): Design {
  let cta = "", link = "";
  const body: string[] = [];
  for (const m of html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const a = m[1].trim().match(/^<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>$/);
    if (a) { link = a[1]; cta = text(a[2]); } else body.push(text(m[1]));
  }
  // Buttons written as a table (button() / buyNow()): the last link with a style that looks like a button.
  const btn = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*style="[^"]*(?:background-color|padding)[^"]*"[^>]*>([\s\S]*?)<\/a>/g)].pop();
  if (btn && !cta) { link = btn[1]; cta = text(btn[2]).replace(/\s*&rarr;$/, ""); }
  const rows = [...html.matchAll(/<td width="52"[^>]*>([\s\S]*?)<\/td><td[^>]*><b>([\s\S]*?)<\/b><br><span[^>]*>([\s\S]*?)<\/span>/g)].map((m) => [m[1], m[2], m[3]] as [string, string, string]);
  const note = html.match(/<div style="background-color:#[0-9a-f]+14;border:1px solid[^>]*>([\s\S]*?)<\/div>/)?.[1];
  const [plain, grad] = splitTitle(title);
  const k = KITS[kit] ?? KITS.common;
  return kitDesign(kit, {
    h1Plain: plain, h1Grad: grad, sub: "", body: body.filter(Boolean).join("\n"),
    ...(cta ? { ctaPrimary: cta } : {}), ...(link && link !== "{{purchase_link}}" ? { ctaLink: link } : {}),
    ...(rows.length ? { tiles: rowsToTiles(rows) } : {}), ...(note ? { motivation: text(note).replace(/<\/?b>/g, "") } : k.d.motivation === undefined ? {} : {}),
    ...over,
  });
}

/** Tone for a kit's alert badge. */
export const toneOf = (kit: string): Tone => (KITS[kit]?.d.alertTone ?? "red") as Tone;

/** The kit that fits an email from its name and subject (for templates that are not tied to an automation). */
export function guessKit(text: string): string {
  const t = text.toLowerCase();
  const test = /test series|mock|टेस्ट सीरीज/.test(t);
  if (/payment|failed|cancel|seat|hold|retry|पेमेंट/.test(t)) return test ? "test_failed" : "course_failed";
  if (/score|result|marks|test taken/.test(t)) return "test_result";
  if (/demo/.test(t)) return "demo";
  if (/renew|expir|access ending/.test(t)) return "renewal";
  if (/refund/.test(t)) return "refund";
  if (/welcome|enrolled|after purchase|thank/.test(t)) return test ? "test_welcome" : "welcome";
  if (/offer|coupon|discount|sale|festival|early.?bird|price/.test(t)) return test ? "test_offer" : "offer";
  if (/launch|new batch|batch start|last day|seats/.test(t)) return "launch";
  if (/enquir|question|exam|deciding/.test(t)) return "enquiry";
  return "common";
}

/** Any older email as a pastel design: heading from its first big title (else the subject), paragraphs, button, points and callout. */
export function fromHtml(kit: string, subject: string, html: string): Design {
  const head = html.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/)?.[1];
  const title = head ? text(head).replace(/<\/?b>/g, "") : subject;
  return fromParagraphs(kit, title.slice(0, 80), html, { alertTone: toneOf(kit) });
}
