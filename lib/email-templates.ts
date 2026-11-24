// Ready-made email designs. Plain HTML with inline CSS and tables, so they look the same in Gmail, Outlook and phones.
// Merge fields ({{purchase_link}} is the payment link of the student's own batch/course) are filled per student at send time.
// Text is Hinglish: Hindi words in Devanagari, English words (Batch, Seat, Payment, Test...) in English.

/** Fields a template may use. The send step knows all of them; an unknown one would print as an empty gap. */
export const MERGE_FIELDS = ["first_name", "name", "email", "institute", "course", "batch", "offer", "offer_code", "event_date", "test_title", "marks", "total_marks", "score_percent", "amount", "expiry_date", "purchase_link", "exam_link"];

export const p = (t: string, extra = "") => `<p style="margin:0 0 14px;font-size:15.5px;line-height:1.7;color:#374151;${extra}">${t}</p>`;
export const small = (t: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#6b7280">${t}</p>`;
export const hero = (c: string, icon: string, title: string, sub: string) =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td bgcolor="${c}" style="background-color:${c};border-radius:18px;padding:30px 24px;text-align:center"><div style="display:inline-block;width:56px;height:56px;line-height:56px;border-radius:28px;background-color:#ffffff33;font-size:28px">${icon}</div><h1 style="margin:14px 0 6px;font-size:26px;line-height:1.25;color:#ffffff">${title}</h1><p style="margin:0;font-size:15px;line-height:1.5;color:#ffffffd9">${sub}</p></td></tr></table>`;
export const button = (c: string, label: string, href = "{{purchase_link}}") =>
  `<p style="text-align:center;margin:28px 0"><a href="${href}" style="background-color:${c};color:#ffffff;padding:16px 38px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:16px;display:inline-block">${label}</a></p>`;
export const points = (rows: [string, string, string][], c = "#4f46e5") =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 12px">${rows.map(([i, t, d]) => `<tr><td style="padding:5px 0"><table width="100%" cellpadding="0" cellspacing="0"><tr><td width="52" valign="middle" align="center" bgcolor="${c}14" style="background-color:${c}14;border-radius:14px 0 0 14px;font-size:22px;padding:12px 0">${i}</td><td valign="middle" bgcolor="#f8fafc" style="background-color:#f8fafc;border-radius:0 14px 14px 0;padding:11px 14px;font-size:15px;color:#111827"><b>${t}</b><br><span style="color:#6b7280;font-size:13.5px">${d}</span></td></tr></table></td></tr>`).join("")}</table>`;
const batch = (c: string, label: string, note: string) =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="border:2px solid ${c};border-radius:14px;padding:16px;text-align:center"><div style="font-size:12px;font-weight:bold;letter-spacing:.06em;color:#6b7280">${label}</div><div style="font-size:19px;font-weight:bold;color:#111827;margin:4px 0">{{course|आपका Batch}}</div><div style="font-size:13.5px;color:#6b7280">${note}</div></td></tr></table>`;
export const callout = (c: string, html: string) => `<div style="background-color:${c}14;border:1px solid ${c}40;border-radius:14px;padding:15px 18px;margin:18px 0;font-size:14.5px;line-height:1.65;color:#1f2937">${html}</div>`;
export const sign = p("धन्यवाद,<br><b>Team {{institute}}</b>", "margin-top:20px");

export type Pre = { name: string; subject: string; html: string };

// ---------------------------------------------------------------- one content, three designs
type V = { subject: string; title: string; sub: string; lead: string };
type Spec = { key: string; name: string; icon: string; label: string; v: [V, V, V]; body?: string[]; points?: [string, string, string][]; extra?: (c: string) => string; callout?: string; cta?: [string, string?]; small?: string };
/** Three layouts. A: colour banner. B: clean, headline first. C: dark spotlight band. */
const SKINS = ["Bold", "Clean", "Spotlight"] as const;
const chip = (c: string, text: string, solid = false) => `<span style="display:inline-block;background-color:${solid ? c : c + "1a"};color:${solid ? "#ffffff" : c};font-size:12px;font-weight:bold;letter-spacing:.06em;padding:6px 14px;border-radius:999px">${text}</span>`;

function head(i: number, c: string, s: Spec, v: V) {
  if (i === 0) return hero(c, s.icon, v.title, v.sub);
  if (i === 1) return `<div style="margin:0 0 22px">${chip(c, `${s.icon} ${s.label}`)}<h1 style="margin:14px 0 8px;font-size:29px;line-height:1.25;color:#111827">${v.title}</h1><p style="margin:0 0 16px;font-size:15.5px;line-height:1.5;color:#6b7280">${v.sub}</p><div style="width:56px;height:5px;background-color:${c};border-radius:5px"></div></div>`;
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td bgcolor="#0f172a" style="background-color:#0f172a;border-radius:18px;padding:30px 24px;text-align:center">${chip(c, `${s.icon} ${s.label}`, true)}<h1 style="margin:16px 0 8px;font-size:27px;line-height:1.25;color:#ffffff">${v.title}</h1><p style="margin:0;font-size:15px;line-height:1.5;color:#cbd5e1">${v.sub}</p></td></tr></table>`;
}
function cta(i: number, c: string, label: string, href?: string) {
  if (i === 1) return `<p style="margin:28px 0"><a href="${href ?? "{{purchase_link}}"}" style="background-color:${c};color:#ffffff;padding:17px 20px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:16px;display:block;text-align:center">${label}</a></p>`;
  return button(c, i === 2 ? `${label} &rarr;` : label, href);
}

function render(i: number, c: string, s: Spec, v: V) {
  return head(i, c, s, v) + p("नमस्ते {{first_name|दोस्त}},") + p(v.lead) + (s.body ?? []).map((x) => p(x)).join("") + (s.extra?.(c) ?? "") + (s.points ? points(s.points, c) : "") + (s.callout ? callout(c, s.callout) : "") + (s.cta ? cta(i, c, s.cta[0], s.cta[1]) : "") + (s.small ? small(s.small) : "") + sign;
}

const SPECS: Spec[] = [
  { key: "recovery1", name: "Payment failed: seat on hold", icon: "⏳", label: "SEAT HOLD पर है",
    v: [
      { subject: "{{first_name|दोस्त}}, आपकी {{course|Batch}} की Seat अभी Hold पर है", title: "आपकी Seat Hold पर है", sub: "सिर्फ 1 मिनट में Payment पूरा कीजिए", lead: "आपका <b>{{course|इस batch}}</b> का Payment पूरा नहीं हो पाया। UPI या Bank timeout में ऐसा अक्सर होता है, और <b>आपका पैसा पूरी तरह safe है</b>।" },
      { subject: "Payment अटक गया? {{course|Batch}} में आपकी Seat अभी भी आपके नाम है", title: "Payment अटका, Seat नहीं गई", sub: "बस एक बार फिर try कीजिए", lead: "लगता है <b>{{course|batch}}</b> का Payment बीच में रुक गया। चिंता मत कीजिए, आपकी Seat अभी भी reserve है।" },
      { subject: "{{first_name|दोस्त}}, बस एक Step बाकी है: {{course|Batch}}", title: "बस एक Step और!", sub: "Payment पूरा करो और आज से पढ़ाई शुरू", lead: "आपने <b>{{course|batch}}</b> चुना, बस Payment बाकी है। अभी पूरा करेंगे तो आज से ही Classes शुरू हो जाएँगी।" },
    ],
    extra: (c) => batch(c, "आपका BATCH", "वही Batch, वही Fee। आपकी Seat अभी reserved है।"),
    points: [["✅", "1 मिनट में दोबारा Pay कीजिए", "उसी Page पर UPI, Card या EMI चुनिए।"], ["📚", "आज से पढ़ाई शुरू", "Live Classes, Recorded Lectures, Notes और Tests सब App में।"], ["🔒", "Safe Payment", "Payment आधिकारिक App Checkout पर ही होता है।"]],
    cta: ["मेरा Payment पूरा करें"], small: "Payment में दिक्कत आ रही है? इस Email का Reply करके अपना Phone number भेजिए, हमारी Team आपको Call करेगी।" },
  { key: "recovery2", name: "Payment failed: seats filling", icon: "🔥", label: "SEATS भर रही हैं",
    v: [
      { subject: "अभी भी सोच रहे हैं, {{first_name|दोस्त}}? {{course|Batch}} की Seats भर रही हैं", title: "Seats तेज़ी से भर रही हैं", sub: "जो Batch आपने चुना, उसे miss मत कीजिए", lead: "हर दिन नए Students <b>{{course|इस batch}}</b> में join कर रहे हैं और आपकी Seat अभी भी wait कर रही है। ज़्यादातर Students कहते हैं कि सबसे अच्छा फ़ैसला जल्दी start करना था।" },
      { subject: "{{course|Batch}}: आपकी Seat कब तक रुकेगी, पता नहीं", title: "आपकी Seat कब तक?", sub: "Toppers ने देर नहीं की", lead: "हम हर Student पर personal attention देना चाहते हैं, इसलिए Seats limited हैं। <b>{{course|Batch}}</b> में आपकी जगह अभी बाकी है।" },
      { subject: "{{first_name|दोस्त}}, 1 Click में अपनी Seat Secure कीजिए", title: "Seat Secure कीजिए", sub: "आज ही join कीजिए, कल का इंतज़ार मत कीजिए", lead: "Preparation में एक-एक दिन कीमती है। <b>{{course|Batch}}</b> join कीजिए और आज से ही सही Direction में मेहनत शुरू कीजिए।" },
    ],
    callout: "<b>Students अभी क्यों join कर रहे हैं:</b> रोज़ Live Classes, Doubt Support और ऐसे Tests जो बताते हैं कि कहाँ सुधार करना है।",
    cta: ["अभी अपनी Seat Secure करें"], small: "Payment में problem है? UPI या दूसरा Card try कीजिए, या Reply करके हमें बताइए, हम personally help करेंगे।" },
  { key: "recovery3", name: "Payment failed: last reminder", icon: "⏰", label: "आख़िरी REMINDER",
    v: [
      { subject: "आख़िरी Reminder: {{course|आपका Batch}}", title: "यह आपका आख़िरी Reminder है", sub: "हम आपको Batch में देखना चाहेंगे", lead: "यह <b>{{course|batch}}</b> के बारे में हमारा आख़िरी Message है। अगर आप अब भी join करना चाहते हैं तो नीचे का Button सीधे Payment Page पर ले जाएगा।" },
      { subject: "{{first_name|दोस्त}}, क्या हमने आपको खो दिया? {{course|Batch}}", title: "हम आपका इंतज़ार कर रहे हैं", sub: "आख़िरी बार पूछ रहे हैं", lead: "आप <b>{{course|batch}}</b> के बहुत पास थे। अगर कोई सवाल या दिक्कत थी तो बस Reply कर दीजिए, हम सुलझा देंगे।" },
      { subject: "Last Call: {{course|Batch}} में आपकी Seat", title: "Last Call!", sub: "इसके बाद हम दोबारा Message नहीं करेंगे", lead: "<b>{{course|Batch}}</b> के लिए यह हमारी आख़िरी Mail है। Join करना है तो अभी सबसे सही समय है।" },
    ],
    body: ["अगर आप join कर चुके हैं या अब नहीं करना चाहते, तो इस Email को ignore कर दीजिए। हमें consider करने के लिए धन्यवाद।"],
    cta: ["{{course|Batch}} में Join करें"] },
  { key: "test", name: "Test taken: score and next step", icon: "🎯", label: "आपका TEST RESULT",
    v: [
      { subject: "{{test_title|Test}} में आपके {{marks}} / {{total_marks}} Marks: अगला Step क्या है?", title: "आपने {{marks}} / {{total_marks}} Score किया", sub: "{{test_title|आपका Test}}", lead: "Test देने के लिए शाबाश! जो Students सबसे तेज़ आगे बढ़ते हैं, वे अपनी गलतियाँ देखकर Teacher के साथ उन्हें practice करते हैं। <b>{{course|हमारा Full Batch}}</b> इसमें ऐसे मदद करता है:" },
      { subject: "{{first_name|दोस्त}}, Test हो गया! अब Rank कैसे बढ़ाएँ?", title: "Test हो गया, अब Rank बढ़ाइए", sub: "{{marks}} / {{total_marks}} Marks: यह तो बस शुरुआत है", lead: "आपका पहला Step हो गया। अब ज़रूरत है सही Strategy की ताकि अगले Test में Marks और बढ़ें। <b>{{course|हमारा Batch}}</b> यही करता है:" },
      { subject: "आपके {{marks}} Marks और आगे का Plan", title: "Result आ गया 🎉", sub: "{{marks}} / {{total_marks}} · {{test_title|आपका Test}}", lead: "Result देखकर सोचिए: कहाँ Marks कटे, किस Topic में मदद चाहिए? इसी का Solution है <b>{{course|हमारा Batch}}</b>।" },
    ],
    points: [["📈", "जानिए कहाँ Marks कटे", "Topic-wise Analysis और Detailed Solutions।"], ["👨‍🏫", "Experienced Teachers से सीखिए", "Live Classes और रोज़ Doubt Sessions।"], ["🧪", "हर हफ़्ते Practice", "Full-length Mock Tests और Rank।"]],
    cta: ["{{course|Batch}} अभी Join करें"], small: "Batch के बारे में सवाल है? इस Email का Reply कीजिए, हम Call करेंगे।" },
  { key: "demo", name: "Demo class follow-up", icon: "🎓", label: "DEMO के बाद",
    v: [
      { subject: "आपका {{course|Course}} का Demo कैसा लगा? Join करें", title: "Demo Class पसंद आई?", sub: "अगला Step सिर्फ 1 मिनट का है", lead: "<b>{{course|हमारे Course}}</b> का Demo attend करने के लिए धन्यवाद। अगर Teaching style पसंद आई तो Full Batch अभी join कर सकते हैं:" },
      { subject: "{{first_name|दोस्त}}, Demo तो Trailer था, Full Batch का मज़ा लीजिए", title: "Demo तो बस Trailer था!", sub: "पूरी Picture अभी बाकी है", lead: "जो Quality आपने Demo में देखी, वही हर Class में मिलती है। <b>{{course|Batch}}</b> में आपकी Seat तैयार है।" },
      { subject: "Demo के बाद सवाल हैं? जवाब यहाँ हैं", title: "कोई सवाल बाकी है?", sub: "Join करने से पहले सब clear कर लीजिए", lead: "Demo के बाद अक्सर Fee, Timing और Doubts के सवाल आते हैं। सबके जवाब हम देंगे, और तैयार हों तो एक Click में Join कीजिए।" },
    ],
    points: [["📺", "रोज़ Live Classes", "छूट जाए तो Recording मौजूद है।"], ["📝", "Notes और Tests", "सब कुछ एक ही App में।"], ["🤝", "Doubt Support", "कभी भी पूछिए, जल्दी जवाब पाइए।"]],
    cta: ["Full Batch Join करें"], small: "पहले कोई सवाल है? बस इस Email का Reply कीजिए।" },
  { key: "launch", name: "New batch launch", icon: "🚀", label: "नया BATCH",
    v: [
      { subject: "नया Batch: {{course|हमारे नए Course}} में Admission शुरू", title: "नया Batch शुरू हो रहा है", sub: "{{course|हमारा नया Course}}", lead: "<b>{{course|हमारे नए batch}}</b> में Admission खुल गए हैं। Seats limited रखी हैं ताकि हर Student पर personal ध्यान दिया जा सके।" },
      { subject: "{{first_name|दोस्त}}, {{course|नए Batch}} की Registration शुरू", title: "Registration खुल गई", sub: "{{course|नए Batch}} में सबसे पहले जगह पाइए", lead: "जो Students जल्दी join करते हैं उन्हें Batch की Timing चुनने का पूरा मौका मिलता है। आप भी अपनी Seat पक्की कीजिए।" },
      { subject: "Toppers का Batch आ गया: {{course|नया Course}}", title: "आपके Target का Batch", sub: "{{course|नया Course}} · सीमित Seats", lead: "Strong Foundation, रोज़ Practice और Regular Tests: <b>{{course|इस batch}}</b> में सब कुछ एक साथ मिलता है।" },
    ],
    points: [["✅", "Top Faculty की Live Classes", "Morning और Evening दोनों Options।"], ["✅", "रोज़ Practice और Weekly Tests", "हर हफ़्ते अपनी Rank देखिए।"], ["✅", "Doubt Support", "App में पूछिए, जल्दी जवाब पाइए।"], ["✅", "Recorded Lectures", "कभी भी, कहीं भी दोबारा देखिए।"]],
    callout: "⏰ <b>Seats limited हैं।</b> जल्दी Enrol करेंगे तो Batch की Timing आपकी पसंद की मिलेगी।", cta: ["{{course|Batch}} में Enrol करें"] },
  { key: "offer", name: "Offer with coupon code", icon: "🎁", label: "SPECIAL OFFER",
    v: [
      { subject: "{{first_name|दोस्त}}, {{course|Batch}} पर आपका Discount जल्द खत्म होगा", title: "सिर्फ आपके लिए Special Price", sub: "Offer खत्म होने से पहले Code use कीजिए", lead: "इस हफ़्ते <b>{{course|batch}}</b> join कीजिए और अपने Personal Code से पैसे बचाइए:" },
      { subject: "आपका Coupon {{offer_code}}: {{course|Batch}} पर Discount", title: "आपका Coupon तैयार है", sub: "{{expiry_date|कुछ दिन}} तक valid", lead: "आपके लिए <b>{{course|batch}}</b> पर Special Discount रखा है। Payment के समय नीचे वाला Code डालिए:" },
      { subject: "Offer खत्म होने वाला है, {{first_name|दोस्त}}", title: "Offer ख़त्म होने वाला है", sub: "{{offer|Special Discount}}", lead: "आपका Discount <b>{{expiry_date|जल्द}}</b> को ख़त्म हो रहा है। इसके बाद पूरी Fee लगेगी, इसलिए आज ही फ़ायदा उठाइए:" },
    ],
    extra: (c) => `<div style="border:2px dashed ${c};border-radius:16px;padding:18px;margin:18px 0;text-align:center;background-color:${c}0d"><p style="margin:0 0 4px;font-size:13px;color:#6b7280">अपना Code इस्तेमाल कीजिए</p><p style="margin:0;font-size:28px;font-weight:bold;letter-spacing:.1em;color:${c}">{{offer_code}}</p></div>`,
    cta: ["Discount Claim करें"] },
  { key: "renew", name: "Course access ending: renew", icon: "🔔", label: "ACCESS खत्म होने वाला है",
    v: [
      { subject: "{{first_name|दोस्त}}, {{course|Course}} का Access {{expiry_date|जल्द}} को खत्म हो रहा है", title: "आपका Access जल्द खत्म होगा", sub: "अभी Renew कीजिए, Progress मत खोइए", lead: "<b>{{course|आपके course}}</b> का Access <b>{{expiry_date|जल्द}}</b> को खत्म हो रहा है। उससे पहले Renew करने पर आपके Lectures, Notes और Test Scores सब सुरक्षित रहेंगे।" },
      { subject: "Lectures और Notes न खोएँ: {{course|Course}} Renew कीजिए", title: "पढ़ाई बीच में मत रोकिए", sub: "{{expiry_date|जल्द}} के बाद Access बंद हो जाएगा", lead: "आपने जो Progress बनाया है वह बहुत मेहनत से बना है। Renew करके उसे आगे बढ़ाइए।" },
      { subject: "{{expiry_date|कुछ दिन}} बाकी: {{course|Course}} का Access", title: "Countdown शुरू", sub: "Renew करके Preparation जारी रखिए", lead: "Exam पास आ रहा है, ऐसे में Access बंद होना सबसे बड़ा नुकसान है। एक Click में Renew कीजिए।" },
    ],
    cta: ["Access Renew करें"], small: "मदद चाहिए? इस Email का Reply कीजिए।" },
  { key: "welcome", name: "Welcome after purchase", icon: "🎉", label: "WELCOME",
    v: [
      { subject: "{{course|Batch}} में स्वागत है, {{first_name|दोस्त}}!", title: "स्वागत है, आप Batch में आ गए!", sub: "अब आप {{course|Batch}} का हिस्सा हैं", lead: "<b>{{institute}}</b> में join करने के लिए धन्यवाद। अच्छी शुरुआत के लिए ये 3 काम कीजिए:" },
      { subject: "Welcome {{first_name|दोस्त}}! 3 आसान Steps में आज ही शुरू कीजिए", title: "बहुत बढ़िया फ़ैसला!", sub: "Preparation की शुरुआत यहाँ से", lead: "आपका Batch Unlock हो चुका है। नीचे के 3 Steps फ़ॉलो कीजिए और पहले ही दिन से Track पर आ जाइए:" },
      { subject: "आपकी Journey शुरू: {{course|Batch}}", title: "आपकी Journey शुरू होती है", sub: "{{institute}} आपके साथ है", lead: "आज से आपकी मेहनत और हमारी Team साथ चलेंगे। बस ये तीन Steps कर लीजिए:" },
    ],
    points: [["1️⃣", "App खोलिए और Login कीजिए", "आपका Batch पहले से Unlock है।"], ["2️⃣", "Class Schedule देखिए", "Live Class की Timing अपने Calendar में डालिए।"], ["3️⃣", "पहला Test दीजिए", "इससे आपका Starting Level पता चलेगा।"]],
    body: ["कोई भी दिक्कत हो तो इस Email का Reply कीजिए, हम मदद करेंगे।"] },
  { key: "faq", name: "Still deciding? Answers to common questions", icon: "💬", label: "आपके सवाल",
    v: [
      { subject: "{{course|Course}} के बारे में सवाल? जवाब यहाँ हैं", title: "अभी भी सोच रहे हैं?", sub: "Join करने से पहले ये जवाब पढ़ लीजिए", lead: "ज़्यादातर Students <b>{{course|हमारे batches}}</b> के बारे में यही सवाल पूछते हैं:" },
      { subject: "{{first_name|दोस्त}}, Fee, Timing, Doubts: सब Clear कर लीजिए", title: "सारे सवालों के जवाब", sub: "5 मिनट में सब समझिए", lead: "Admission से पहले सवाल होना अच्छी बात है। ये रहे सबसे common सवाल और उनके सीधे जवाब:" },
      { subject: "Join करने से पहले ये 3 बातें ज़रूर जानिए", title: "3 ज़रूरी बातें", sub: "फ़ैसला आपका, जानकारी हमारी", lead: "<b>{{course|Batch}}</b> के बारे में Students सबसे ज़्यादा यही पूछते हैं:" },
    ],
    points: [["📅", "Classes कब होती हैं?", "रोज़ Live Classes, और Recording भी मिलती है।"], ["💳", "UPI या EMI से Pay कर सकते हैं?", "हाँ, App के Checkout पर दोनों Options हैं।"], ["🙋", "Doubt हो तो क्या करें?", "App में पूछिए या इस Email का Reply कीजिए।"]],
    cta: ["Batch देखें और Join करें"] },
  { key: "exam", name: "Choose your exam (tags the student's course)", icon: "🎯", label: "अपना EXAM चुनिए",
    v: [
      { subject: "{{first_name|दोस्त}}, आप किस Exam की तैयारी कर रहे हैं?", title: "कौन सा Exam देना है?", sub: "बस 1 Tap, ताकि हम सही चीज़ें भेजें", lead: "अपना Exam बताइए, हम आपको सही Batch, Test Series और Study Plan दिखाएँगे। सिर्फ 5 सेकंड लगेंगे।" },
      { subject: "{{first_name|दोस्त}}, आपका Target कौन सा Exam है? एक Tap में चुनिए", title: "अपना Target चुनिए", sub: "सिर्फ़ काम की Updates पाइए", lead: "हर Student का Exam अलग होता है, इसलिए हम सबको एक जैसी Emails नहीं भेजना चाहते।" },
      { subject: "5 सेकंड का काम: अपना Exam बताइए", title: "5 सेकंड का काम", sub: "फिर सिर्फ आपके Exam की बातें", lead: "नीचे Button दबाकर अपना Exam चुनिए, और बाकी Emails आपके Exam के हिसाब से आएँगी।" },
    ],
    points: [["🎯", "अपना Exam और Batch चुनिए", "आपकी तैयारी के हिसाब से सही Course दिखेगा।"], ["📚", "सिर्फ़ ज़रूरी Messages", "जिस Exam की तैयारी नहीं, उसकी Emails नहीं।"], ["🎁", "सीधे अपने Batch तक", "चुनते ही आपके Batch का Page खुलेगा।"]],
    cta: ["अपना Exam चुनें", "{{exam_link}}"], small: "अभी तैयारी नहीं कर रहे? इस Email को ignore कर दीजिए।" },
  { key: "lastday", name: "Last day: seats closing", icon: "⏳", label: "आज आख़िरी दिन",
    v: [
      { subject: "आज आख़िरी दिन: {{course|Batch}} का Admission आज रात बंद हो रहा है", title: "आज रात Admission बंद", sub: "{{course|हमारा Batch}}", lead: "आज <b>{{course|इस batch}}</b> को मौजूदा Price पर join करने का आख़िरी दिन है। आज रात के बाद Seats Waiting List में चली जाएँगी।" },
      { subject: "{{first_name|दोस्त}}, घड़ी चल रही है: {{course|Batch}}", title: "सिर्फ़ आज का मौका", sub: "कल से Price और Seat दोनों बदल जाएँगे", lead: "बहुत से Students आज ही join कर रहे हैं। आपकी Seat अभी भी available है, पर कब तक, यह कहना मुश्किल है।" },
      { subject: "Last Chance: {{course|Batch}} आज रात बंद", title: "Last Chance!", sub: "आज के बाद नहीं मिलेगा", lead: "अगर आप सच में <b>{{course|इस batch}}</b> में पढ़ना चाहते हैं तो आज ही Admission लीजिए। कल शायद Seat न मिले।" },
    ],
    cta: ["अभी Join करें"] },
];

/** The recovery and follow-up emails for automations (3 for a failed payment, 1 for a test, 1 for a demo): the first variant of each, bold design. */
export function emails(c = "#4f46e5") {
  const pick = (key: string) => { const s = SPECS.find((x) => x.key === key)!; return { subject: s.v[0].subject, html: render(0, c, s, s.v[0]) }; };
  return { recovery1: pick("recovery1"), recovery2: pick("recovery2"), recovery3: pick("recovery3"), test: pick("test"), demo: pick("demo") };
}

/** The ready-made template library shown under Campaigns > Templates: every content in three designs and three openings, so the better one can be kept. */
export function templateLibrary(c = "#4f46e5"): Pre[] {
  return SPECS.flatMap((s) => s.v.map((v, i) => ({ name: `${s.name}: ${"ABC"[i]} (${SKINS[i]})`, subject: v.subject, html: render(i, c, s, v) })));
}
