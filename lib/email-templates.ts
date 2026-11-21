// Ready-made email designs. Plain HTML with inline CSS and tables, so they look the same in Gmail, Outlook and phones.
// Merge fields ({{purchase_link}} is the payment link of the student's own batch/course) are filled per student at send time.

/** Fields a template may use. The send step knows all of them; an unknown one would print as an empty gap. */
export const MERGE_FIELDS = ["first_name", "name", "email", "institute", "course", "batch", "offer", "offer_code", "event_date", "test_title", "marks", "total_marks", "score_percent", "amount", "expiry_date", "purchase_link", "exam_link"];

export const p = (t: string, extra = "") => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;${extra}">${t}</p>`;
export const small = (t: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#6b7280">${t}</p>`;
export const hero = (c: string, icon: string, title: string, sub: string) =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td bgcolor="${c}" style="background-color:${c};border-radius:14px;padding:26px 22px;text-align:center"><div style="font-size:36px;line-height:1">${icon}</div><h1 style="margin:10px 0 6px;font-size:24px;line-height:1.25;color:#ffffff">${title}</h1><p style="margin:0;font-size:14.5px;color:#eef2ff">${sub}</p></td></tr></table>`;
export const button = (c: string, label: string, href = "{{purchase_link}}") =>
  `<p style="text-align:center;margin:26px 0"><a href="${href}" style="background-color:${c};color:#ffffff;padding:15px 34px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:16px;display:inline-block">${label}</a></p>`;
export const points = (rows: [string, string, string][]) =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 10px">${rows.map(([i, t, d]) => `<tr><td width="38" valign="top" style="font-size:21px;padding:7px 0">${i}</td><td valign="top" style="padding:7px 0;font-size:15px;color:#1f2937"><b>${t}</b><br><span style="color:#6b7280;font-size:13.5px">${d}</span></td></tr>`).join("")}</table>`;
const batch = (c: string, label: string, note: string) =>
  `<table width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="border:2px solid ${c};border-radius:12px;padding:14px 16px;text-align:center"><div style="font-size:12px;letter-spacing:.04em;color:#6b7280">${label}</div><div style="font-size:19px;font-weight:bold;color:${c};margin:4px 0">{{course|your batch}}</div><div style="font-size:13px;color:#6b7280">${note}</div></td></tr></table>`;
export const callout = (c: string, html: string) => `<div style="background-color:${c}14;border:1px solid ${c}40;border-radius:10px;padding:14px 16px;margin:16px 0;font-size:14.5px;line-height:1.6;color:#1f2937">${html}</div>`;
export const sign = p("Team {{institute}}", "margin-top:18px");

export type Pre = { name: string; subject: string; html: string };

/** The recovery and follow-up emails for automations (3 for a failed payment, 1 for a test, 1 for a demo). */
export function emails(c = "#4f46e5") {
  return {
    recovery1: { subject: "{{first_name|Hi}}, your seat in {{course|the batch}} is on hold", html:
      hero(c, "⏳", "Your seat is on hold", "Complete your payment in one minute") +
      p("Hi {{first_name|there}},") + p("We noticed your payment for <b>{{course|this batch}}</b> did not go through. This happens often with UPI or bank timeouts, and <b>your money is safe</b>.") +
      batch(c, "YOUR BATCH", "Same batch, same price. Your seat is reserved for now.") +
      points([["✅", "Pay again in under a minute", "Choose UPI, card or EMI on the same page."], ["📚", "Start learning today", "Live classes, recorded lectures, notes and tests in the app."], ["🔒", "Safe payment", "You pay on the official app checkout."]]) +
      button(c, "Complete my payment") + small("Stuck at payment? Reply to this email with your phone number and our team will call you.") + sign },
    recovery2: { subject: "Still thinking about {{course|your batch}}, {{first_name|there}}?", html:
      hero(c, "🔥", "Seats are filling fast", "Do not miss the batch you picked") +
      p("Hi {{first_name|there}},") + p("Students are joining <b>{{course|this batch}}</b> every day, and your seat is still waiting. Many students tell us the best decision was to start early instead of waiting for the next batch.") +
      callout(c, "<b>Why students join now:</b> daily live classes, doubt support and tests that show exactly where to improve.") +
      button(c, "Secure my seat now") + small("Payment problem? Try UPI or another card. Or reply to this email and we will help you personally.") + sign },
    recovery3: { subject: "Last reminder: {{course|your batch}}", html:
      hero(c, "⏰", "This is your last reminder", "We would love to see you in the batch") +
      p("Hi {{first_name|there}},") + p("This is our last note about <b>{{course|the batch}}</b>. If you still want to join, the button below takes you straight to the payment page for this batch.") +
      button(c, "Join {{course|the batch}}") + p("If you have already joined, or have decided not to, you can ignore this email. Thank you for considering us.", "color:#6b7280;font-size:13.5px") + sign },
    test: { subject: "You scored {{marks}} out of {{total_marks}} in {{test_title|your test}}: your next step", html:
      hero(c, "🎯", "You scored {{marks}} / {{total_marks}}", "{{test_title|Your test}}") +
      p("Hi {{first_name|there}},") + p("Well done for attempting the test. The students who improve fastest are the ones who see their mistakes and practise them with a teacher. Here is how <b>{{course|our full batch}}</b> helps:") +
      points([["📈", "Know exactly where you lost marks", "Topic-wise analysis and detailed solutions."], ["👨‍🏫", "Learn from experienced teachers", "Live classes and daily doubt sessions."], ["🧪", "Practise every week", "Full-length mock tests in the real exam pattern."]]) +
      button(c, "Join {{course|the batch}} now") + small("Questions about the batch? Reply to this email and we will call you.") + sign },
    demo: { subject: "Your demo of {{course|our course}}: ready to join?", html:
      hero(c, "🎓", "Liked the demo class?", "Your next step takes one minute") +
      p("Hi {{first_name|there}},") + p("Thank you for attending the demo of <b>{{course|our course}}</b>. If it felt right, you can join the full batch now:") +
      points([["📺", "Daily live classes", "With recordings if you miss one."], ["📝", "Notes and tests", "Everything in one app."], ["🤝", "Doubt support", "Ask any time and get answers fast."]]) +
      button(c, "Join the full batch") + small("Have a question first? Just reply to this email.") + sign },
  };
}

/** The ready-made template library shown under Campaigns > Templates. */
export function templateLibrary(c = "#4f46e5"): Pre[] {
  const e = emails(c);
  return [
    { name: "Payment failed: seat on hold", subject: e.recovery1.subject, html: e.recovery1.html },
    { name: "Payment failed: seats filling", subject: e.recovery2.subject, html: e.recovery2.html },
    { name: "Payment failed: last reminder", subject: e.recovery3.subject, html: e.recovery3.html },
    { name: "Test taken: score and next step", subject: e.test.subject, html: e.test.html },
    { name: "Demo class follow-up", subject: e.demo.subject, html: e.demo.html },
    { name: "New batch launch", subject: "New batch: {{course|our new course}} is open for admission", html:
      hero(c, "🚀", "A new batch is starting", "{{course|Our new course}}") + p("Hi {{first_name|there}},") + p("Admissions are open for <b>{{course|our new batch}}</b>. Seats are limited so that every student gets personal attention.") +
      points([["✅", "Live classes by top faculty", "Morning and evening options."], ["✅", "Daily practice and weekly tests", "Track your rank every week."], ["✅", "Doubt support", "Ask in the app and get a reply fast."], ["✅", "Recorded lectures", "Revise any class, any time."]]) +
      callout(c, "⏰ <b>Limited seats.</b> Enrol early to get the best batch timing.") + button(c, "Enrol in {{course|this batch}}") + sign },
    { name: "Offer with coupon code", subject: "{{first_name|Hi}}, your discount on {{course|your batch}} ends soon", html:
      hero(c, "🎁", "A special price, just for you", "Use your code before the offer ends") + p("Hi {{first_name|there}},") + p("Join <b>{{course|your batch}}</b> this week and save with your personal code:") +
      `<div style="border:2px dashed ${c};border-radius:12px;padding:16px;margin:18px 0;text-align:center"><p style="margin:0 0 4px;font-size:13px;color:#6b7280">Use code</p><p style="margin:0;font-size:26px;font-weight:bold;letter-spacing:.08em;color:${c}">{{offer_code|SAVE}}</p><p style="margin:6px 0 0;font-size:13px;color:#6b7280">{{offer|Special offer}} · valid till {{event_date|this week}}</p></div>` +
      button(c, "Claim my discount") + sign },
    { name: "Course access ending: renew", subject: "{{first_name|Hi}}, your access to {{course|your course}} ends on {{expiry_date|soon}}", html:
      hero(c, "🔔", "Your access is ending soon", "Renew now and do not lose your progress") + p("Hi {{first_name|there}},") + p("Your access to <b>{{course|your course}}</b> ends on <b>{{expiry_date|soon}}</b>. Renew before then to keep your lectures, notes and test history without a break.") +
      button(c, "Renew my access") + small("Need help? Reply to this email.") + sign },
    { name: "Welcome after purchase", subject: "Welcome to {{course|your batch}}, {{first_name|there}}!", html:
      hero(c, "🎉", "Welcome aboard!", "You are now part of {{course|the batch}}") + p("Hi {{first_name|there}},") + p("Thank you for joining <b>{{institute}}</b>. Here is how to start well:") +
      points([["1️⃣", "Open the app and log in", "Your batch is already unlocked."], ["2️⃣", "Check the class schedule", "Add the live class timings to your calendar."], ["3️⃣", "Take the first test", "It shows your starting point."]]) + p("If you need any help, just reply to this email.") + sign },
    { name: "Still deciding? Answers to common questions", subject: "Questions about {{course|the course}}? Here are the answers", html:
      hero(c, "💬", "Still deciding?", "Quick answers before you join") + p("Hi {{first_name|there}},") + p("Most students ask us the same things about <b>{{course|our batches}}</b>:") +
      points([["📅", "When do classes run?", "Daily live classes, with recordings."], ["💳", "Can I pay by UPI or EMI?", "Yes, at checkout in the app."], ["🙋", "What if I have doubts?", "Ask in the app or reply here."]]) + button(c, "See the batch and join") + sign },
    { name: "Choose your exam (tags the student's course)", subject: "{{first_name|Hi}}, which exam are you preparing for?", html:
      hero(c, "🎯", "Which exam are you preparing for?", "One tap, so we send only what helps you") + p("Hi {{first_name|there}},") + p("Tell us your exam and we will show the right batch, test series and study plan for you. It takes five seconds.") +
      points([["🪖", "Army, Navy, Airforce, Police", "Pick your exam and your batch."], ["📚", "Only relevant messages", "No more emails about exams you are not giving."], ["🎁", "Go straight to your batch", "Your batch page opens right after you choose."]]) +
      button(c, "Choose my exam", "{{exam_link}}") + small("Not preparing now? Just ignore this email.") + sign },
    { name: "Last day: seats closing", subject: "Last day: admissions for {{course|the batch}} close tonight", html:
      hero(c, "⏳", "Admissions close tonight", "{{course|Our batch}}") + p("Hi {{first_name|there}},") + p("Today is the last day to join <b>{{course|this batch}}</b> at the current price. After tonight the seats go to the waiting list.") + button(c, "Join before it closes") + sign },
  ];
}
