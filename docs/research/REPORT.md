# ArmyStudy panel + Appx webhooks: research report

- **Kab dekha:** 16 Dec 2026, raat ~10:00 se 10:25 (IST)
- **Kya dekha:** https://armystudy.multiple.pe/ (admin login) aur https://cms.appx.co.in/integrations/page/webhook
- **Kaise:** sirf dekha gaya. Koi form submit, save, send, enable/disable ya delete nahi kiya.
- **Masking:** naam, phone, email = `XXXX`. Webhook token/secret kahin nahi likhe.
- **Numbers live hain:** data har minute aa raha tha, isliye do pages par totals thode alag dikh sakte hain.

## 1. Sabse zaroori baatein

1. **Panel naya hai.** Saara data aaj ka hai. 0 rules, 0 templates, 0 messages, Test Mode ON, aur kisi course par Pitch ON nahi. Isliye messaging wale pages ka sirf empty state dikha; unke bhare hue table ke columns nahi dekhe ja sake.
2. **Getting started ab nahi khulta.** Sidebar mein link nahi hai aur `/getting-started` Overview par redirect karta hai.
3. **Video Report band hai.** `/video-report` par likha hai "Video Report is not enabled for this panel".
4. **Rule Studio sidebar mein nahi hai.** Rules page ke "Create your own rule" card se khulta hai (`/rule-studio`).
5. **Appx mein webhook delivery log nahi hai.** Wahan recent events ya raw payload nahi dikhte. Isliye section 4 ke samples raw payload nahi hain; wo Appx mapping aur Live Monitor ki values se banaye gaye hain.
6. **Panel jo keys maangta hai, unme se 4 Appx deta hi nahi:** Demo Leads ka `time`, Cancelled Payment ka `amount` aur `time`, Website Contact ka `message`.
7. **AdmitFlow Payment Refund mein mapping galat lagti hai:** key `userName` par field `User Phone` laga hai. Is event mein naam ka field hota hi nahi.

## 2. Panel ka common layout

- **Left sidebar (fixed):** logo + "Admin · ArmyStudy", phir groups:
  - **Home:** Overview, Live Monitor
  - **Students:** Students, Hot Leads, Audience
  - **Messaging:** Rules, Templates, Messages, Test Sender, Template Activity
  - **Insights:** Analytics, Smart Analytics, Sales (VE)
  - **Setup:** Courses, Settings, Team, Integrations, History Import, Setup, Health
- **Top bar:** breadcrumb (group / page); right mein 3 icon buttons: naam/number/email chhupao, theme (light/dark), logout.
- **Page header:** title + ek line ka subtitle; right mein page ke main actions.
- **Pattern:** KPI cards (aam taur par 4 ek row mein) → filter bar ya pills → white cards / tables. Empty state = icon + heading + agla kadam batane wali line.
- **"VE" / Virtual Employee** = automatic WhatsApp message bhejne wala system.
- **Intent score:** video 2, demo 5, cancelled payment 15 points; score har 7 din mein aadha. 10+ = hot.

## 3. Page by page

### 3.1 Overview (`/`)
![Overview](armystudy/overview.png)

- **Layout:** header → KPI row → "Today" card → "Recent Activity" timeline → "Top Categories (30 days)". Header mein 2 badges: `TEST MODE`, `Worker: running`.
- **KPI:** Total Students (valid WhatsApp numbers), Total Revenue (paid students), Unpaid Students (VE target pool), Conversion Rate.
- **Today:** Signups, Purchases (+ ₹), Videos Watched, Demo Leads.
- **Recent Activity:** naam (profile link), event, kitni der pehle, course • video/test.
- **Table:** nahi. **Filter/form:** nahi. **Button:** All students →
- **Empty state:** "No categorized activity in the last 30 days".

### 3.2 Getting started (`/getting-started`)
Overview par redirect hota hai, isliye alag layout ya screenshot nahi hai. Wajah panel par nahi likhi; shayad setup poora hone ke baad chhup jaata hai (andaza).

### 3.3 Live Monitor (`/monitor`)
![Live Monitor](armystudy/live-monitor.png)

- **Layout:** header + `LIVE` badge ("Raw webhook feed · auto-refresh 15s") → 5 tabs, har ek par aaj ka count → ek table (zyada se zyada 50 rows dikhi).
- **KPI cards:** nahi; tab ka count hi KPI hai.

| Tab | Columns |
|---|---|
| Signups | #ID, Name, Number, Email, District, State, Signup Time, Received At |
| Purchases | #ID, Name, Mobile, Item, Amount, Mode, Coupon, Purchase Time, Received At |
| Video Watches | #ID, Name, Number, Course, Video, Demo?, Watch Time, Received At |
| Demo Leads | #ID, Name, Number, Item, Email, Received At |
| Other Events | #ID, Event, Name, Number, Detail, Amount, Time |

- **Filter/form:** nahi. **Empty state:** nahi dikha (har tab mein data tha).

### 3.4 Students (`/students`)
![Students](armystudy/students.png)

- **Layout:** header → KPI row → search/filter bar → table → pagination (25 per page).
- **KPI:** Total Students, Paid (+ revenue), Unpaid, Conversion.
- **Columns:** Student (avatar, naam, number), Status, State, Email, Purchases, Last activity, Revenue.
- **Filters:** search (number, name, email), Status (All / Paid / Unpaid), State.
- **Buttons:** Hot Leads — hottest students, Search, Clear filters (filter lagne par), Previous, Next.
- **Empty state:** nahi dikha.

### 3.5 Student profile (`/student`)
![Student profile](armystudy/student-profile.png)

- **Layout:** Back to Students → header card (avatar, naam, Paid/Unpaid, number, email, signup) → 3 columns.
- **KPI strip:** Total Revenue (purchases), Activities (videos · demos), Last Active, First Paid, VE spend (messages).
- **Left:** Course Interest (har course ka score bar, "purchased" tag, pitch on/off), Interests, Details (Student ID, Purchases, Marketing spend, All messages spend, Messages sent).
- **Beech:** Activity timeline, din ke hisaab se. Tabs sirf unhi events ke jo hue hain (All, Videos, Demo Leads, Purchases).
- **Right:** Buying intent (score ring, Low…, top course), WhatsApp (valid, opted out, last reply).
- **Table/form:** nahi. **Empty state:** "No categorized activities yet".

### 3.6 Hot Leads (`/hot-leads`)
![Hot Leads](armystudy/hot-leads.png)

- **Layout:** header + score legend (20+ very hot, 10–19 warm, below 10) → KPI row → filter bar → left mein list, right mein detail panel → neeche statuses ki explanation.
- **KPI:** Hot students (score ≥ 10), Call now, Ready for the Virtual Employee, Calls today.
- **Filters:** Course, Min score, Student (Unpaid / Paid another course / All), Active in (Any / Today / 1, 3, 7, 30 days), Call (All / Call now / Called today), Pitch status (All / Ready / Blocked), Sort (Score / Active now / Most activity), toggle "Pitch ON courses only". List ke upar course-wise chips.
- **Columns:** Student (naam, status, last active, number, Call/WhatsApp links), Top course, Score (ring), What they did, Virtual Employee, Call.
- **Buttons:** Download CSV, Apply, Detail, Previous, Next.
- **Empty state (right panel):** "Choose a student".

**Detail panel**
![Hot Leads detail](armystudy/hot-leads-detail.png)

- Score ring, naam, status, last active, "Very hot · course"; buttons **Call now**, **WhatsApp**.
- **Why hot:** score, events ka summary, time ke saath event list.
- **WhatsApp (Virtual Employee):** "No message sent yet", "Never replied".
- **Calls:** "No call yet", note field, aur 4 result buttons:
  - Interested: 7 din automatic message nahi
  - No answer: WhatsApp offer phir bhi ja sakta hai
  - Not interested / Bought: ye course dobara offer nahi hoga

### 3.7 Audience (`/audience`)
![Audience](armystudy/audience.png)

- **Layout:** bada filter form → KPI row → "Make a rule from this list" → student table (50 per page).
- **KPI:** Students, Unpaid, Paid, No offer yet.
- **Filters:** Course; **Did what** aur **But did NOT** (dono mein: demo, video, checkout cancelled, test, website contact, purchased); When (Today, 3, 7, 14, 30, 90 days, Custom); Student; At least (1× se 10×); Offer for this course; Signed up; Replied in range; "Include students who own the course".
- **Make a rule:** in filters ka rule JSON textarea mein, buttons **Open in Rules**, **Copy JSON**.
- **Columns:** Student, Number (Call/WhatsApp), Course, What they did, Times, Last, Offer / reply, Detail.
- **Buttons:** Download CSV, Show, Detail, Next. **Empty state:** nahi dikha.

### 3.8 Rules (`/rules`)
![Rules](armystudy/rules.png)

- **Layout:** header → 3 cards (Create your own rule, Ready templates, Create from JSON) → rules list.
- **KPI/table:** nahi (0 rules).
- **Empty state:** "No rules yet · Create the first one with “Create your own rule” above".
- **Buttons:** Help me create my rule, Stop all rules.
- **Page mein chhupe forms (khole nahi, markup se padhe):**
  - **Help me:** apne shabdon mein rule ki request; team rule banakar OFF save karti hai.
  - **Stop all rules:** `STOP` type karke confirm; queue ke messages bhi cancel.
  - **Ready templates (5):** Signup welcome; Course offer (unpaid only); Course offer (paid + unpaid); Demo opened (instant); Checkout cancelled (instant). Har ek mein template, zaroorat par course aur days, phir Create (OFF banta hai).
  - **Rule Builder (purana):** type (Template / Smart Pitch), name, trigger, template, variables, once ya cooldown, min score, follow-up steps, daily limit, monthly budget, conditions, course action conditions; Preview, Save Rule.
  - **Paste JSON:** textarea, Preview.

### 3.9 Rule Studio (`/rule-studio`)
![Rule Studio](armystudy/rule-studio.png)

- **Layout:** upar "Start from a ready rule" → left mein number wale steps → right mein step 13 "Preview and lock". Har step ke neeche uska matlab seedhi bhasha mein (neela box).
- **Steps:**

| Step | Kya bharna hai |
|---|---|
| Name | Rule ka naam |
| For whom | Paid and unpaid / Only unpaid / Only paid |
| What happened | Event (Demo lead, Demo video, dono, Any video, Checkout cancelled, Test submitted, New signup, Purchase, Bought these courses), kitni baar, kitne din mein, kitne minute baad wapas aaya, extra conditions (AND/OR), kitne minute baad bhejna |
| Signup age | Any time / within last … / more than … ago (days, hours) |
| Buffer after signup | Minutes |
| Courses | Ticked / Pitch ON / All, search ke saath |
| More conditions | Optional, AND/OR |
| Messages | Reminder 1, 2…: template, kitne din baad, kab bhejna (always / not read / did or did not open course) |
| How often | Har course par ek / student par ek / N din baad repeat |
| After the student buys | Doosre courses jaari / N din ruko / kabhi nahi |
| How many a day | Optional |
| Students who already match | Pehli baar Enable par kitnon ko bhejna |
| No WhatsApp balance | Bharna nahi; 120 min baad phir koshish |
| Limits | Ek student: 3/din, 8/hafta; gap aur lifetime cap override ke checkbox |
| Preview and lock | Preview button |

- **Ready rules:** welcome, thank you, checkout cancelled (turant / 24 ghante baad dobara), demo opened, 2 demo leads reminder, 10 min baad wapas aaya, naya student demo dekha par nahi kharida, 3 demo + cancelled checkout, paid student ne course khola.
- **KPI/table:** nahi. **Warning:** "No template is registered yet — register one on the Templates page first."

### 3.10 Templates (`/templates`)
![Templates](armystudy/templates.png)

- **Layout:** Register Template form → Registered Templates list. **KPI:** nahi.
- **Form:** Template name*, Category* (Marketing / Utility), Language*, AIDM campaign name, Blanks* (0 se 8); button **Register**. (* = Required)
- **Empty state:** "No templates yet · Create a template at your provider, then register it above".

### 3.11 Messages (`/messages`)
![Messages](armystudy/messages.png)

- **Layout:** Test Mode banner → KPI row → pills → ledger.
- **KPI:** Sent Today (daily cap 200), Spent This Month (budget ₹3,000), Waiting in Queue, Skipped.
- **Filters:** All, Sent, Test, Failed, Skipped, Test Sender. **Form:** nahi.
- **Columns:** data nahi tha, isliye nahi dikhe.
- **Empty state:** "No messages yet · Once rules are enabled, every message attempt is recorded here".

### 3.12 Test Sender (`/test-sender`)
![Test Sender](armystudy/test-sender.png)

- **Layout:** laal warning → Send a Template form → How to test the flow (3 steps) → Recent Test Sends. **KPI:** nahi.
- **Dhyan:** yahan se message **asli** jaata hai, Test Mode ON ho tab bhi.
- **Form:** Template (registered ya Custom), Mobile number, Exact template name, Language code, Number of variables, Variable {{1}}…; button **Send Real Message**.
- **Empty state:** "No test sends yet."

### 3.13 Template Activity (`/template-activity`)
![Template Activity](armystudy/template-activity.png)

- **Layout:** date pills + All/Real/Test → KPI row → 4 cards.
- **KPI:** Sends (unique students), Delivered / Read, Replies / Button Clicks, Cost (period) · Today.
- **Filters:** Today, Yesterday, 7 Days, 30 Days, Custom; All, Real, Test.
- **Cards aur empty states:** Per-Template Breakdown ("No templates were sent in this period."), Category Breakdown ("No sends in this period."), Virtual Employee Sales ("No sales credited…"), Recent Activity ("No activity in this period."). Columns nahi dikhe.

### 3.14 Analytics (`/analytics`)
![Analytics](armystudy/analytics.png)

- **Layout:** date pills + filters → 8 KPI (2 rows) → daily bar chart → course table → Demand → baaki reports.
- **KPI:** Revenue · Sales, Today, AI (Virtual Employee) Sales, Spend → ROI, Leads contacted, Leads converted (72h), Conversion rate, Chat · Organic.
- **Filters:** Today, Yesterday, 7 Days, 30 Days, Custom; course; rule; student (number/name).
- **Chart:** Signups, Purchases, AI sales (daily).
- **Course-wise Sales & Demand columns:** Course, Sales, Revenue, Interested, Signals, View→Buy, Pitched, AI direct, Assisted, AI revenue, Hot now.
- **Aur sections:** Demand (top 10), Premium courses by revenue, High-intent students, Funnel (Interested → Pitched by AI → Replied → Purchased, top 5), Follow-up performance, Pending leads, Rule / campaign performance.
- **Empty states:** "No data in this period", "No high-intent students right now", "No scheduled Smart Pitch rule is enabled.", "No rules."

### 3.15 Smart Analytics (`/smart-analytics`)
![Smart Analytics](armystudy/smart-analytics.png)

- **Layout:** period switch → 4 KPI → Top 5/10 switch → 2×2 tables → paid/unpaid split.
- **KPI:** Revenue, Average price, Students who bought, Paid students (% ring).
- **Filters:** Last 7 days, Last 30 days, All time; Top 5, Top 10.

| Table | Columns |
|---|---|
| Top courses by revenue | #, Course, Sales, Revenue, Avg price, bar |
| Top courses by sales | #, Course, Sales, Revenue, Avg price, bar |
| Most demo leads | #, Course, Students who opened the demo, bar |
| Many look, few buy | Course, Opened the demo, Bought it, Rate (kam se kam 20 demo students) |

- **Form:** nahi. **Empty state:** nahi dikha.

### 3.16 Sales (VE) (`/sales`)
![Sales](armystudy/sales.png)

- **Layout:** date pills + do date fields → 3 KPI → filter card → sales list → legend.
- **KPI:** Total sales (Virtual Employee), Bought another course, WhatsApp spend → ROI.
- **Filters:** Today, Yesterday, 7 Days, 30 Days, Custom dates; Rule; Sale source (message / chat / both); Type (All / Same course / Other course).
- **Buttons:** Download CSV, Custom, Apply. **Columns:** data nahi tha.
- **Niyam:** message ke 72 ghante ke andar kharida to sale ginti hai.
- **Empty state:** "No sales in this period · Try a longer period (30 Days) or remove a filter…".

### 3.17 Video Report (`/video-report`)
![Video Report](armystudy/video-report.png)

Sirf ek card: "Video Report is not enabled for this panel · Ask your platform admin to switch it on." Team page ke mutabik is page mein video report card ka preview, send aur history hota hai.

### 3.18 Courses (`/courses`)
![Courses](armystudy/courses.png)

- **Layout:** 4 KPI → pills + search → manual add / access detection → course list (expand hone wali rows).
- **KPI:** Courses discovered, Pitch ON, Premium, Hot students (≥10).
- **Filters:** All, Pitch ON, Premium, Discovered only; search (course / alias).
- **Row mein:** checkbox, naam, price/link ki kami, aliases, last seen, pitch on/off, signals, 🔥 hot, 🛒 sales, 🔒 access, ▾.
- **Row ka form (▾):** Course name, Pitch ON, Premium, Active, "Demo" naming, Price, Link, 3 templates (pitch, reminder, offer), Next course, Priority, Group, Aliases; buttons Save, Merge, Rebuild, Delete.
- **Aur buttons:** Add, Recompute access (all courses), Pitch ON selected, Pitch OFF selected.
- **Empty state:** nahi dikha.

### 3.19 Settings (`/settings`)
![Settings](armystudy/settings.png)

**KPI/table:** nahi. Cards, har ek ka apna Save button:

| Card | Fields |
|---|---|
| Marketing Budget & Limits | Spend ratio 18%, Max budget/student ₹10, Lifetime cap 3, Daily cap 200, Monthly budget ₹3,000, Marketing cost ₹0.90, Utility cost ₹0.12, Attribution 72h, Support hours |
| Messaging | Test Mode (ON), Active chat window 24h, Base budget/student ₹2, Marketing send hours, Messages ke beech gap (seconds) |
| Intent Scoring | Video, Demo, Test, Cancelled payment, Website contact, Next-course boost, Half-life, Marketing gap (days), Access detection videos, Demo keywords, Ignore names |
| Sign-in Security | WhatsApp number, 2-step OTP |
| Change Password | Current, New, Repeat |

### 3.20 Team (`/team`)
![Team](armystudy/team.png)

- **Layout:** New team member form → Access checkboxes → Team members → Sign-in session. **KPI/table:** nahi.
- **Form:** Name, Email, Password, Mobile, Allow WhatsApp OTP, Active. Button **Create member**.
- **Access presets:** Leads only, Lead caller, All, None.
- **Permissions:** Dashboard (Overview); Live Monitor (Signups, Demo Leads, Video Watches, Purchases, Other Events); Reports (Analytics, Students, Hot Leads, Audience, Video Report); WhatsApp (Template Activity, Messages, Test Sender); Setup (Rules, Courses, Templates, Categories, Health). Team, Setup aur Settings hamesha sirf owner ke liye.
- **Session:** login kitne din chalega (365 = 1 saal).
- **Empty state:** "No members yet. Use the form above to add one."

### 3.21 Integrations (`/integrations`)
![Integrations](armystudy/integrations.png)

- **Layout:** Appx setup ke 4 steps → 9 event cards. Upar "Connected so far: 6 / 9". **KPI/filter:** nahi.
- **Har card:** naam, kis kaam ka, last received badge, Select Event, Payload Type (Key-Value Based), Webhook URL + Copy.
- **Columns:** Key (type exactly) + Copy, Field in AppX + Required/optional.
- **Empty state:** "Not received yet" badge.
- Panel ki maangi keys section 4.3 mein hain.

### 3.22 History Import (`/import`)
![History Import](armystudy/history-import.png)

- **Layout:** ek card: instructions → file picker. **KPI/table/filter:** nahi.
- **Form:** .xlsx/.csv (10 files tak, 30 MB tak). Kram: Purchases → Users → Demo leads (optional).
- **Flow:** Upload & read → Dry run → Apply. 7 din tak rollback. Duplicate rows skip.
- **Buttons:** Upload & read, Skip history import.

### 3.23 Setup (`/setup`)
![Setup](armystudy/setup.png)

- **Layout:** Checklist → Webhook URLs. **KPI/table/filter:** nahi.
- **Checklist (dot + last time):** 7 Appx events, WhatsApp events (aidm), Background worker, Test mode. Website contact aur WhatsApp events "not received yet".
- **URLs (Copy button ke saath):** user_signup, purchase, video_watch, demo_lead, cancelled_payment, test_submitted, website_contact, new_course, test_uploaded, WhatsApp (aidm), Health check.
- URL ka format: `/hooks/apex?event=<event>&token=XXXX`

### 3.24 Health (`/health`)
![Health](armystudy/health.png)

- **Layout:** upar summary banner ("2 warnings · 0 down · 28 ok") → 2 column status cards, auto-refresh 60s. **Table/filter/form:** nahi.

| Card | Kya dikhata hai |
|---|---|
| AppX Webhooks | Har event ka 24h count, last time, 7 din ka average |
| WhatsApp Outgoing | Test Mode, sent/failed, last real send, delivered/read, spend, queue |
| WhatsApp Incoming | Replies, delivery/read events, failed, opt-outs |
| Purchases | Aaj, 24h, attribution |
| Worker, Rules & Limits | Heartbeat, rules, daily cap, monthly budget, scoring, courses |
| System | Database, logs, students, WhatsApp connection |

- **Alert niyam:** event 3h+ na aaye = DOWN (tests 6h, cancelled 24h); 24h volume 7 din ke average ke 40% se kam = WARN; WhatsApp fail 3%+ WARN, 10%+ DOWN; worker 5+ min chup = DOWN.

## 4. Appx webhooks

![Webhook list](appx/webhook-list.png)

### 4.1 Page
- **List columns:** #, Webhook Name, Webhook URL, Event, Created On, Actions (Edit, Enabled toggle, Delete).
- **Upar:** search, `+` (Add Webhook). **Kul:** 18 webhooks, sab enabled, sab **Key-Value Based**.
- **Form:** Webhook Name, Select Event*, Item Type, Item, Webhook URL*, Payload Type* (`Key-Value Based` ya `Custom Payload (JSON)`), Add Key (key + field), Custom JSON Payload, Custom Headers.
- **2 systems ko data jaata hai:** `Multiple - …` (9 webhooks → armystudy.multiple.pe) aur `AdmitFlow - …` (9 webhooks → marketing.growthsupport.in). AdmitFlow webhooks mein custom header bhi hai; iski value ek secret hai, isliye yahan nahi likhi.

![Edit form, URL chhupa hua](appx/webhook-edit-form.png)

### 4.2 Har event ki keys

Dono webhooks ka Payload Type: **Key-Value Based**. Format: `key` → Appx field.

#### User Signup
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Name | `name` | `name` |
| Number | `number` | `phone` |
| Email | `email` | `email` |
| District | `district` | `district` |
| State | `state` | `state` |
| Datetime | `time` | `datetime` |
| Username | `username` | — |
| Info 1 se Info 5 | `info1` … `info5` | `info1` … `info5` |

#### Successful Purchase
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Name | `name` | `name` |
| Number | `number` | `phone` |
| E-mail | `email` | `email` |
| State | `state` | `state` |
| Item Name | `item` | `itemName` |
| Item Image | `itemimage` | — |
| Transaction ID | `transactionid` | `transactionId` |
| Payment Amount | `amount` | `paymentAmount` |
| Currency | `currency` | `currency` |
| Payment Mode | `mode` | `paymentMode` |
| Purchase Date | `time` | `purchaseDate` |
| Expiry Date | `expirydate` | `expiryDate` |
| Invoice Number | `invoicenumber` | `invoiceNumber` |
| Coupon Code | `coupon` | `couponCode` |
| Order Details (In case of book) | `orderdetails` | — |
| Product Type | `producttype` | `productType` |

#### Cancelled Payment
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Name | `name` | `name` |
| Number | `number` | `phone` |
| E-mail | `email` | `email` |
| Item Name | `coursename` | `itemName` |
| Item Image | `itemimage` | — |
| Status | `status` | `status` |
| Purchase Link | `purchaselink` | `purchaseLink` |

#### Demo Leads
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Name | `name` | `name` |
| Number | `number` | `phone` |
| E-mail | `email` | `email` |
| Item Name | `item` | `itemName` |
| Item Image | `itemimage` | — |
| Purchase Link | `purchaselink` | `purchaseLink` |

#### Video Watched
AdmitFlow mein ye event laga hi nahi hai.

| Appx field | Multiple key |
|---|---|
| Student Name | `name` |
| Student Phone | `number` |
| Student Email | `email` |
| Course Name | `coursename` |
| Video Title | `title` |
| Timestamp | `time` |

#### Test Submitted By Student
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Student Name | `name` | `userName` |
| Student Email | `email` | `userEmail` |
| Student Phone | `number` | `userPhone` |
| Test Title | `testname` | `testTitle` |
| Marks Obtained | `marksobtained` | `marksObtained` |
| Total Marks | `totalmarks` | `totalMarks` |
| Submitted At | `time` | `submittedAt` |

#### Website Contact Submission
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Name | `name` | `name` |
| Number | `number` | `phone` |
| Email | `email` | `email` |
| Datetime | `time` | `datetime` |

#### New Course Published
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Course ID | `courseid` | `courseId` |
| Course Title | `coursename` | `title` |
| Thumbnail URL | `thumbnail` | `thumbnail` |
| Price | `price` | `price` |
| MRP | `mrp` | `mrp` |
| Validity | `validity` | `validity` |
| Category | `category` | `category` |
| Published At | `time` | `publishedAt` |

#### Test Uploaded
| Appx field | Multiple key | AdmitFlow key |
|---|---|---|
| Test Title | `title` | `testTitle` |
| Test Series Name | `coursename` | `testSeriesName` |
| Test Type (ONLINE_TEST/SUBJECTIVE_TEST/PDF_TEST) | `testtype` | `type` |
| Uploaded By | `uploadedby` | `uploadedBy` |
| Total Questions | `totalquestions` | `totalQuestions` |
| Total Marks | `totalmarks` | `totalMarks` |
| Duration (minutes) | `duration` | `duration` |
| Scheduled At | `scheduledat` | `scheduledAt` |
| Published At | `time` | `publishedAt` |

#### Payment Refund
Sirf AdmitFlow mein laga hai.

| Appx field | AdmitFlow key |
|---|---|
| Transaction ID | `transactionId` |
| Amount | `paymentAmount` |
| User Phone | `userName` ⚠️ naam galat lagta hai |
| User Email | `userEmail` |

#### Jo events Appx deta hai par kisi webhook mein nahi lage
Live Class Created, Recorded Class Created, Live Class Deleted, Recorded Class Deleted. Chaaron ke fields: Title, Course name, category, Subject, Datetime.

### 4.3 ArmyStudy panel kaunsi keys maangta hai

**Bold** = Required.

| Event | Keys | Appx mein jo nahi milta | Aaya? |
|---|---|---|---|
| User Signup | name, **number**, email, district, state, time | — | Haan |
| Successful Purchase | name, **number**, **item**, **amount**, time, email, mode, coupon | — | Haan |
| Video Watched | name, **number**, **coursename**, title, time | — | Haan |
| Demo Leads | name, **number**, **item**, email, time | `time` | Haan |
| Cancelled Payment | name, **number**, email, **coursename**, amount, time | `amount`, `time` | Haan |
| Test Submitted | name, **number**, email, testname, time | — | Haan |
| Website Contact | name, **number**, email, message, time | `message` | Nahi |
| New Course Published | **coursename**, time | — | Nahi |
| Test Uploaded | title, coursename, time | — | Nahi |

Panel ke mutabik extra keys (jaise `info1`, `transactionid`) use nahi hoti. `time` na ho to Live Monitor mein "Received At" hi asli time hai.

### 4.4 Sample payloads

> **Ye raw payload nahi hain.** Appx aur panel dono raw body nahi dikhate. Keys Appx mapping se hain. Jo values Live Monitor mein dikhi wo asli hain (16 Dec 2026); baaki `"<not shown>"` hain. Appx ka asli date format, number ka type aur content-type **verify nahi hua**.

**User Signup**
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "district": "Jamui",
  "state": "Bihar",
  "time": "16 Dec 2026, 10:11 PM",
  "username": "<not shown>",
  "info1": "<not shown>",
  "info2": "<not shown>",
  "info3": "<not shown>",
  "info4": "<not shown>",
  "info5": "<not shown>"
}
```

**Successful Purchase**
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "item": "Army GD/TDN/WMP मिशन फौजी बैच- 2027",
  "amount": "699",
  "mode": "Online",
  "coupon": "",
  "time": "16 Dec 2026, 10:09 PM",
  "state": "<not shown>",
  "itemimage": "<not shown>",
  "transactionid": "<not shown>",
  "currency": "<not shown>",
  "expirydate": "<not shown>",
  "invoicenumber": "<not shown>",
  "orderdetails": "<not shown>",
  "producttype": "<not shown>"
}
```
₹0 wale purchase bhi aate hain (jaise "Navy SSR-01/2027-02/2027 Stage-II समुद्र बैच"), aur panel unhe sale ginta hai.

**Video Watched**
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "coursename": "Army GD/TDN/WMP मिशन फौजी बैच- 2027*",
  "title": "औसत पार्ट-03",
  "time": "16 Dec 2026, 10:12 PM"
}
```
Course ke naam ke aakhir mein `*` aata hai, jo purchase/demo mein nahi hai. Match karte waqt ise hatana padega.

**Demo Leads**
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "item": "Army Nursing मिशन फौजी बैच- 2027",
  "itemimage": "<not shown>",
  "purchaselink": "<not shown>"
}
```

**Test Submitted By Student**
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "testname": "10 Army GD TDN WMP Ranking Test",
  "time": "16 Dec 2026, 10:12 PM",
  "marksobtained": "<not shown>",
  "totalmarks": "<not shown>"
}
```

**Cancelled Payment** (24h mein 43 aaye, par iski row record nahi hui; values nahi hain)
```json
{
  "name": "XXXX",
  "number": "XXXX",
  "email": "XXXX",
  "coursename": "<not shown>",
  "itemimage": "<not shown>",
  "status": "<not shown>",
  "purchaselink": "<not shown>"
}
```

**Website Contact, New Course Published, Test Uploaded:** panel par ab tak ek bhi nahi aaya. **Payment Refund:** AdmitFlow par jaata hai, jo is research mein nahi dekha. Inke sample nahi hain.

## 5. Jo dhyan dene layak laga

- **Hot students ke 3 alag number:** Hot Leads 54, Courses 44, aur Analytics "No high-intent students right now". Filter alag ho sakte hain, par user ko uljhan hogi.
- **Conversion 1.1% bharosemand nahi:** history import nahi hui, isliye purane buyers bhi "Unpaid" ginte hain.
- **Smart Analytics "Last 30 days" mein sabhi students ko "new signups" batata hai** (2,642), jabki asli signup events ~97 the. Wajah shayad ye hai ki panel mein pehli baar dikhne ko signup maan liya.
- **Test Sender Test Mode ko nahi maanta.** Naye panel mein yahan confirm step rakhna achha rahega.

## 6. Kya nahi dekha ja saka

- Getting started aur Video Report ka asli content.
- Messages, Sales, Templates, Rules, Template Activity ke bhare hue tables ke columns.
- Raw webhook body.
- Screenshot page ke upar ka hissa dikhate hain; neeche ke sections text mein likhe hain.
