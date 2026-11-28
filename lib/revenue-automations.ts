// Revenue pack: ready-made automations that bring in sales (enquiries, app signups, demos, tests, abandoned payments, buyers, renewals).
// Plain data. Each is created as a DRAFT; nothing runs until the owner switches it on. Only fields the send step fills are used.
import type { Step } from "./domain.ts";
import { callout, points } from "./email-templates.ts";
import { pastelHtml } from "./pastel.ts";
import { fromParagraphs, kitForTrigger, toneOf } from "./pastel-kits.ts";

const C = "#4f46e5";
type Tpl = { key: string; name: string; category: string; trigger_type: string; trigger_config?: Record<string, unknown>; steps: Step[] };

/** One email: coloured banner, short paragraphs, optional big button (default: the student's own batch purchase link). */
/** One email. The text is kept here; the Soft Pastel design that fits the automation (its trigger and product type) is built below. */
type Draft = Step & { draft?: { head: string; sub: string; paras: string[]; cta?: [string, string?]; extra: string } };
const mail = (subject: string, _icon: string, head: string, sub: string, paras: string[], cta?: [string, string?], extra = ""): Step =>
  ({ type: "email", subject, html: "", draft: { head, sub, paras, cta, extra } }) as Draft;
const wait = (amount: number, unit: "minutes" | "hours" | "days" = "days"): Step => ({ type: "delay", mode: "for", amount, unit });
const before = (hours: number): Step => ({ type: "delay", mode: "before_event", hours });
const notBought: Step = { type: "condition", field: "enrolled", op: "is_not", value: "yes" };
const tag = (t: string): Step => ({ type: "tag", tag: t });
const has = (t: string): Step => ({ type: "condition", field: "tag", op: "is", value: t });

const B = "{{purchase_link}}", EX = "{{exam_link}}";

const RAW: Tpl[] = [
  // ---- New enquiries
  { key: "rev-enquiry-5", name: "Enquiry: 5-step conversion sequence", category: "revenue", trigger_type: "lead.created", steps: [
    mail("Thanks {{first_name|for asking}}: here is your next step", "👋", "Thanks for your interest", "Your batch is one tap away", ["Thank you for asking about <b>{{course|our batches}}</b>. Here is the fastest way to start."], ["See the batch and join", B]),
    wait(1), notBought,
    mail("How students like you cleared their exam", "🏆", "Real results, real students", "See what our batches deliver", ["Daily live classes, doubt support and weekly tests are why students stay with us. Open the batch to see the schedule and fee."], ["See the schedule and fee", B]),
    wait(2), notBought,
    mail("Fee, EMI and refund: your questions answered", "💳", "Your questions, answered", "Fee, payment options and support", ["Most students ask about fee and payment. You can pay by UPI, card or EMI at checkout, and our team helps if a payment fails. Reply if you want us to call you."], ["Join {{course|the batch}}", B]),
    wait(3), notBought,
    mail("Seats in {{course|the batch}} are filling", "🔥", "Seats are filling", "Join before the next price change", ["A few seats are still open in <b>{{course|this batch}}</b>. Starting early gives you more time to revise before the exam."], ["Secure my seat", B]),
    wait(5), notBought,
    mail("Last note from {{institute}}", "⏰", "A last reminder", "No pressure, the door stays open", ["This is our last email about this batch. If you want to join, the button below is the fastest way."], ["Join now", B]),
  ] },
  { key: "rev-enquiry-exam", name: "Enquiry: ask the exam, then show the right batch", category: "revenue", trigger_type: "lead.created", steps: [
    wait(30, "minutes"),
    mail("{{first_name|Hi}}, which exam are you preparing for?", "🎯", "Which exam are you preparing for?", "One tap and we show the right batch", ["Tell us your exam and we will show only the batch that fits you."], ["Choose my exam", EX]),
    wait(2), notBought,
    mail("Your batch is waiting", "📚", "Still looking for the right batch?", "Pick your exam in five seconds", ["You have not chosen your exam yet. It takes one tap."], ["Choose my exam", EX]),
  ] },
  { key: "rev-cold-lead", name: "Enquiry: win back cold leads (14, 30, 60 days)", category: "revenue", trigger_type: "lead.created", steps: [
    wait(14), notBought,
    mail("Still thinking about {{course|your exam}}?", "💭", "Still thinking?", "A new batch is open", ["It has been a while. New batches are open, and it is not too late to start."], ["See the open batches", B]),
    wait(16), notBought,
    mail("A free test to check where you stand", "📝", "Check where you stand", "Take a free test in the app", ["Our free tests show your level in minutes and point to the right batch."], ["Open the app", B]),
    wait(30), notBought,
    mail("We are still here, {{first_name|there}}", "🤝", "Ready when you are", "Your exam preparation can start today", ["If you still plan to give the exam, we would love to help you prepare."], ["Join {{course|a batch}}", B]),
  ] },
  { key: "rev-objections", name: "Enquiry: answer fee, trust and doubt questions", category: "revenue", trigger_type: "lead.created", steps: [
    wait(1), notBought,
    mail("Is the fee worth it? Here is what you get", "💰", "What your fee includes", "Classes, notes, tests and doubt support", ["Live classes, recorded lectures, notes, mock tests and personal doubt support, all in one app."], ["See what is included", B], points([["📺", "Live and recorded classes", "Never miss a topic."], ["📝", "Tests and analysis", "Know your weak areas."], ["🙋", "Doubt support", "Ask any time."]])),
    wait(2), notBought,
    mail("Can I trust this batch? Try it first", "🛡️", "Try before you decide", "Watch a free demo class", ["See how we teach with a free demo class in the app before you pay anything."], ["Watch the free demo", B]),
  ] },

  // ---- Demo
  { key: "rev-demo-prep", name: "Demo booked: prepare, remind, then convert", category: "revenue", trigger_type: "demo.booked", steps: [
    mail("You are in: your demo of {{course|our course}}", "✅", "Your demo is booked", "Here is how to get the most from it", ["Your demo is on <b>{{event_date|the scheduled date}}</b>. Keep a notebook ready and note your doubts. We answer them after the class."], undefined, callout(C, "<b>Tip:</b> students who attend live and ask a doubt are three times more likely to finish the course.")),
    before(2),
    mail("Your demo starts in 2 hours", "⏰", "Demo in 2 hours", "Join on time", ["Your demo of <b>{{course|our course}}</b> starts soon. Join a few minutes early."], undefined),
    wait(2), notBought,
    mail("Liked the demo? Join with your seat held", "🎓", "Liked the demo?", "Your seat can be held today", ["If the demo felt right, you can join the full batch now."], ["Join the full batch", B]),
    wait(3), notBought,
    mail("Last chance to join {{course|the batch}}", "🔥", "Seats are limited", "Do not miss this batch", ["A few seats are left in <b>{{course|this batch}}</b>. Join today and start with the next class."], ["Join now", B]),
  ] },
  { key: "rev-demo-nobuy", name: "Demo: second chance after 7 days", category: "revenue", trigger_type: "demo.booked", steps: [
    wait(7), notBought,
    mail("{{first_name|Hi}}, your demo was a week ago", "📅", "A week since your demo", "Is there anything stopping you?", ["Tell us what is stopping you: fee, timing or doubts. Reply to this email and we will help personally."], ["Join {{course|the batch}}", B]),
    wait(7), notBought,
    mail("A question about {{course|your batch}}", "💬", "Quick question", "Can we help you decide?", ["Would a short call with a counsellor help? Reply with a good time."], ["See the batch again", B]),
  ] },

  // ---- App signups
  { key: "rev-app-week1", name: "App signup: first-week activation (5 emails)", category: "revenue", trigger_type: "app.signup", steps: [
    mail("Welcome to {{institute}}, {{first_name|there}}", "🎉", "Welcome aboard", "Start with one free test", ["Thanks for installing our app. Start with a free test to see your level."], ["Choose my exam", EX]),
    wait(1), notBought,
    mail("Take your first free test today", "📝", "Your first test", "Know where you stand in 20 minutes", ["Students who take a test in the first two days improve fastest. Open the app and attempt one today."], ["Open the app", B]),
    wait(2), notBought,
    mail("See a free demo class", "📺", "Watch a demo class", "See how we teach", ["Watch a free demo class and decide if our style suits you."], ["Watch the demo", B]),
    wait(2), notBought,
    mail("Students are joining {{course|batches}} this week", "🔥", "Students are joining", "Do not start late", ["New students joined this week. Starting early gives you more revision time."], ["See open batches", B]),
    wait(3), notBought,
    mail("A last nudge from {{institute}}", "⏳", "Ready to start?", "Your batch is one tap away", ["When you are ready, the batch is here for you."], ["Join now", B]),
  ] },
  { key: "rev-app-test-push", name: "App signup: push the first test, then the batch", category: "revenue", trigger_type: "app.signup", steps: [
    wait(6, "hours"), notBought,
    mail("A 15-minute test to start your preparation", "⚡", "15 minutes, one test", "Find your weak topics", ["Attempt a short test now and get topic-wise analysis."], ["Take the test", B]),
    wait(4), notBought,
    mail("Your test series is ready", "📈", "Practise every week", "Full-length tests in the real pattern", ["Mock tests in the real exam pattern are the fastest way to improve. See the test series."], ["See test series", B]),
  ] },

  // ---- Abandoned payments
  { key: "rev-pay-long", name: "Payment cancelled: long follow-up (day 5, 10, 20)", category: "revenue", trigger_type: "payment.cancelled", steps: [
    wait(5), notBought,
    mail("Your seat in {{course|the batch}} is still open", "🪑", "Your seat is still open", "Same batch, same price", ["You were close to joining <b>{{course|this batch}}</b>. Your seat can still be yours."], ["Complete my payment", B]),
    wait(5), notBought,
    mail("Payment trouble? We will help you personally", "🤝", "Need help paying?", "UPI, card or EMI", ["If payment failed or the fee is the problem, reply to this email and our team will help you."], ["Try again", B]),
    wait(10), notBought,
    mail("A final reminder for {{course|your batch}}", "⏰", "Final reminder", "Seats are limited", ["This is our last reminder about <b>{{course|this batch}}</b>."], ["Join now", B]),
  ] },
  { key: "rev-pay-tag", name: "Payment cancelled: tag and ask for a call", category: "revenue", trigger_type: "payment.cancelled", steps: [
    tag("cancelled-payment"),
    wait(1, "hours"), notBought,
    mail("Need help finishing your payment?", "📞", "We can help right now", "Reply with your phone number", ["Reply to this email with your phone number and our team will call you to complete your admission."], ["Pay online instead", B]),
  ] },

  // ---- Test takers
  { key: "rev-test-mid", name: "Test score 40-60%: you are close", category: "revenue", trigger_type: "test.submitted", steps: [
    has("score:mid"), notBought,
    mail("{{score_percent}}% in {{test_title|your test}}: you are closer than you think", "📊", "You are close", "A few weeks of focus can lift your score", ["You scored {{marks}} out of {{total_marks}}. A structured batch with weekly tests is what turns this into a selection."], ["See {{course|the batch}}", B]),
  ] },
  { key: "rev-test-low-plan", name: "Test score under 40%: study plan, then batch", category: "revenue", trigger_type: "test.submitted", steps: [
    has("score:low"), notBought,
    mail("Your study plan after {{test_title|the test}}", "🗺️", "A plan to improve", "Do not worry about the score", ["Revise the questions you missed, practise a topic a day and re-attempt in a week."], ["See the batch", B]),
    wait(4), notBought,
    mail("Students who started like you improved fast", "📈", "You can improve", "Guided practice makes the difference", ["With live classes and daily doubt support, many students raise their score by 20 to 30 percent in a month."], ["Join {{course|the batch}}", B]),
  ] },
  { key: "rev-test-weekly", name: "Test taker: weekly practice habit then batch", category: "revenue", trigger_type: "test.submitted", steps: [
    wait(3), notBought,
    mail("Your next test is waiting", "📝", "Keep the habit going", "One test every few days", ["Students who test every week improve faster. Attempt your next test now."], ["Take the next test", B]),
    wait(7), notBought,
    mail("Ready for a full batch?", "🎓", "Take it to the next level", "Live classes plus tests", ["You have been practising. A full batch adds live teaching and doubt support."], ["See {{course|the batch}}", B]),
  ] },

  // ---- After purchase (retention, upsell, referral)
  { key: "rev-buyer-start", name: "New buyer: 7-day onboarding for retention", category: "revenue", trigger_type: "enrollment.created", steps: [
    mail("Welcome to {{course|your batch}}: start here", "🎉", "You are in!", "Here is your first week", ["Open the app, check the class schedule and attend your first live class. The first week sets the pace."], undefined, points([["1️⃣", "Open the app", "Your batch is unlocked."], ["2️⃣", "Add class timings", "To your phone calendar."], ["3️⃣", "Take the first test", "It shows your starting point."]])),
    wait(3),
    mail("How is your first week going?", "💬", "How is it going?", "Tell us if you need help", ["Reply with any problem in the app or classes. We fix it fast."], undefined),
    wait(4),
    mail("Make the most of your tests", "📝", "Use your tests", "They show what to revise", ["Attempt every test and read the analysis. It shows exactly what to revise."], undefined),
  ] },
  { key: "rev-buyer-upsell-tests", name: "Buyer: add the test series (day 10)", category: "revenue", trigger_type: "enrollment.created", steps: [
    wait(10),
    mail("Add the test series to {{course|your batch}}", "🧪", "Practise in the real pattern", "Mock tests for your exam", ["Students who add the test series score better in the final exam. See the series made for your batch."], ["See the test series", B]),
  ] },
  { key: "rev-buyer-referral", name: "Buyer: ask for a referral (day 30)", category: "revenue", trigger_type: "enrollment.created", steps: [
    wait(30),
    mail("Know someone preparing for the same exam?", "🎁", "Share with a friend", "Study together, grow together", ["If {{institute}} has helped you, share the app with a friend preparing for the exam. Reply with their name and number and we will take care of them."], undefined),
  ] },
  { key: "rev-buyer-review", name: "Buyer: ask for a review (day 21)", category: "revenue", trigger_type: "enrollment.created", steps: [
    wait(21),
    mail("Two minutes to help other students", "⭐", "How are we doing?", "Your feedback helps others decide", ["If you are happy with <b>{{course|the batch}}</b>, reply with a line about your experience. Your words help other students choose well."], undefined),
  ] },
  { key: "rev-buyer-next", name: "Buyer: next-level batch offer (day 60)", category: "revenue", trigger_type: "enrollment.created", steps: [
    wait(60),
    mail("What is next after {{course|your batch}}?", "🚀", "Plan your next step", "Advanced batch and revision", ["Students who continue to the revision and advanced batch have the best results. See what fits you next."], ["See the next batch", B]),
  ] },

  // ---- Renewals, refunds, launches, offers
  { key: "rev-renew-early", name: "Access ending: early renewal (30 and 14 days)", category: "revenue", trigger_type: "course.expiring", steps: [
    before(720),
    mail("Renew early: keep your progress in {{course|your batch}}", "🔔", "Renew early", "Access ends on {{expiry_date}}", ["Your access to <b>{{course|your course}}</b> ends on <b>{{expiry_date}}</b>. Renew early so your classes, notes and test history continue without a break."], ["Renew my access", B]),
    before(336),
    mail("14 days left in {{course|your batch}}", "⏳", "14 days left", "Renew before you lose access", ["Your access ends on <b>{{expiry_date}}</b>."], ["Renew now", B]),
  ] },
  { key: "rev-refund-switch", name: "Refund: offer another batch (day 7)", category: "revenue", trigger_type: "payment.refunded", steps: [
    wait(7),
    mail("Was it the wrong batch? Let us find the right one", "🔄", "Let us find the right fit", "Another batch may suit you better", ["We are sorry the earlier batch did not work. Tell us your exam and schedule and we will suggest a better fit."], ["Choose my exam", EX]),
  ] },
  { key: "rev-batch-countdown", name: "Batch launch: 3 days, 1 day and last-day countdown", category: "revenue", trigger_type: "batch.launch", trigger_config: { days_before: 7 }, steps: [
    before(72),
    mail("3 days to go: {{batch|your batch}} starts {{event_date}}", "📅", "3 days left", "Reserve your seat", ["<b>{{batch|The batch}}</b> starts on {{event_date}}. Seats are limited."], ["Reserve my seat", B]),
    before(24),
    mail("Tomorrow: {{batch|your batch}} begins", "🔥", "Starts tomorrow", "Last day to join easily", ["Join today so you do not miss the first class."], ["Join now", B]),
  ] },
  { key: "rev-offer-urgency", name: "Offer claimed: 3-step urgency before it ends", category: "revenue", trigger_type: "offer.expiring", steps: [
    mail("{{offer|Your offer}} ends soon", "🎁", "Your offer ends soon", "Use it before it expires", ["You claimed <b>{{offer|an offer}}</b>. It ends on {{event_date}}."], ["Use my offer", B]),
    before(12),
    mail("12 hours left on {{offer|your offer}}", "⏳", "12 hours left", "Do not lose the discount", ["Complete your enrollment before the offer ends."], ["Join with the offer", B]),
    before(2),
    mail("Final 2 hours: {{offer|your offer}}", "🚨", "Final 2 hours", "Last chance", ["Your offer ends in about two hours."], ["Join now", B]),
  ] },

  // ---- Test series (these run only when the course in the event is a test series)
  { key: "rev-ts-recovery", name: "Test series: payment cancelled recovery", category: "revenue", trigger_type: "payment.cancelled", trigger_config: { kind: "test" }, steps: [
    wait(20, "minutes"), notBought,
    mail("Your test series is waiting, {{first_name|there}}", "📝", "Your tests are waiting", "Finish your payment in a minute", ["You were about to join <b>{{course|the test series}}</b>. Full-length tests in the real pattern are the fastest way to find your weak topics."], ["Complete my payment", B]),
    wait(1), notBought,
    mail("Practise before the exam: {{course|your test series}}", "⏳", "Practise before the exam", "Do not start late", ["Students who take tests every week improve faster. Your test series is one tap away."], ["Join the test series", B]),
  ] },
  { key: "rev-ts-welcome", name: "Test series buyer: how to get the most", category: "revenue", trigger_type: "enrollment.created", trigger_config: { kind: "test" }, steps: [
    mail("Your test series is unlocked: start here", "🎯", "Your tests are unlocked", "Here is how to use them", ["Welcome to <b>{{course|your test series}}</b>."], undefined, points([["1️⃣", "Take the first test", "It shows your starting point."], ["2️⃣", "Read the analysis", "See topic-wise mistakes."], ["3️⃣", "Re-attempt in a week", "Track your improvement."]])),
    wait(3),
    mail("Have you taken your first full test?", "💬", "Take your first full test", "Do it in one sitting", ["Attempt a full test in one sitting, like the real exam. Then read the solutions."], undefined),
  ] },
  { key: "rev-ts-upsell", name: "Test series buyer: add the full batch (day 14)", category: "revenue", trigger_type: "enrollment.created", trigger_config: { kind: "test" }, steps: [
    wait(14),
    mail("Add live classes to your test series", "🎓", "Add live classes", "Tests plus teaching", ["Your tests show where you lose marks. Our live batch teaches those topics with daily doubt support."], ["See the batch", B]),
  ] },
  { key: "rev-ts-renew", name: "Test series: access ending soon", category: "revenue", trigger_type: "course.expiring", trigger_config: { kind: "test" }, steps: [
    before(168),
    mail("Your test series ends on {{expiry_date}}", "🔔", "Access ending soon", "Renew to keep your test history", ["Your access to <b>{{course|your test series}}</b> ends on <b>{{expiry_date}}</b>."], ["Renew my access", B]),
    before(24),
    mail("Last day of your test series", "⏰", "Last day", "Renew now", ["Your test series access ends tomorrow."], ["Renew now", B]),
  ] },

  // ---- Digital products (notes, PDFs, books)
  { key: "rev-dg-recovery", name: "Digital product: payment recovery", category: "revenue", trigger_type: "payment.cancelled", trigger_config: { kind: "digital" }, steps: [
    wait(20, "minutes"), notBought,
    mail("Your download is one step away", "📥", "Almost yours", "Finish your payment and download", ["You were about to get <b>{{course|this product}}</b>. It is available to download as soon as the payment is done."], ["Complete my payment", B]),
    wait(2), notBought,
    mail("Still want {{course|the notes}}?", "📚", "Still interested?", "Get it today", ["Thousands of students use these notes to revise faster. Get yours now."], ["Get it now", B]),
  ] },
  { key: "rev-dg-thanks", name: "Digital buyer: thank you and how to open it", category: "revenue", trigger_type: "enrollment.created", trigger_config: { kind: "digital" }, steps: [
    mail("Thanks! Here is how to open {{course|your purchase}}", "🙏", "Thank you", "Open it in the app", ["Your purchase <b>{{course|your product}}</b> is ready in the app."], undefined, points([["1️⃣", "Open the app", "Go to My Purchases."], ["2️⃣", "Open the product", "Download or read online."], ["3️⃣", "Need help?", "Reply to this email."]])),
  ] },
  { key: "rev-dg-cross", name: "Digital buyer: cross-sell the batch (day 7)", category: "revenue", trigger_type: "enrollment.created", trigger_config: { kind: "digital" }, steps: [
    wait(7),
    mail("Notes are good. Live classes are better", "🎓", "Take it further", "Add a live batch", ["Students who pair notes with live classes and tests score best. See the batch for your exam."], ["Choose my exam", EX]),
  ] },

  // ---- Other products
  { key: "rev-ot-recovery", name: "Other products: payment recovery", category: "revenue", trigger_type: "payment.cancelled", trigger_config: { kind: "other" }, steps: [
    wait(30, "minutes"), notBought,
    mail("Finish your order, {{first_name|there}}", "🛒", "Your order is waiting", "Complete your payment", ["You left <b>{{course|your order}}</b> before paying. It is still available."], ["Complete my payment", B]),
  ] },
];

/** Every email in the pack as a pastel design: the kit follows the trigger and product type (a test series recovery gets test series tiles). */
export const REVENUE_PACK: Tpl[] = RAW.map((t) => {
  const kit = kitForTrigger(t.trigger_type, String(t.trigger_config?.kind ?? ""));
  return { ...t, steps: t.steps.map((st) => {
    const m = (st as Draft).draft;
    if (!m || st.type !== "email") return st;
    const paras = `<p>Hi {{first_name|there}},</p>` + m.paras.map((x) => `<p>${x}</p>`).join("") + m.extra + (m.cta ? `<p><a href="${m.cta[1] ?? "{{purchase_link}}"}">${m.cta[0]}</a></p>` : "");
    const d = fromParagraphs(kit, m.head, paras, { sub: m.sub, alertTone: toneOf(kit) });
    return { type: "email", subject: st.subject, html: pastelHtml(d) } as Step;
  }) };
});

export const REVENUE_PACK_KEYS = REVENUE_PACK.map((t) => t.key);
