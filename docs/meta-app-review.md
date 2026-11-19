# Meta App Review kit: "Continue with Facebook" for every institute

Goal: any institute using the panel can press **Continue with Facebook** on its Ads page, pick its own ad account and Pixel, and see what its ads really sold. Until Meta approves the app, only people added to the app as **Testers** can connect.

Panel address used below: `https://marketing.armystudy.in` (change it if the panel moves).

---

## 1. Before you submit (one time)

| Where in Meta | What to set |
|---|---|
| Business Settings → Security Center | **Start verification** for your company (GST or company registration, business address, phone). Takes a few working days. |
| App → App settings → Basic | **App domains**: `marketing.armystudy.in` |
| | **Privacy Policy URL**: `https://marketing.armystudy.in/privacy` |
| | **Data deletion instructions URL**: `https://marketing.armystudy.in/data-deletion` |
| | **Category**: Business and pages. **App icon**: 1024×1024 logo. **Contact email**: your support email. |
| App → Facebook Login for Business → Settings | **Valid OAuth Redirect URIs**: `https://marketing.armystudy.in/api/integrations/meta/callback`. Turn on **Client OAuth login**, **Web OAuth login**, **Enforce HTTPS**. |
| App → Facebook Login for Business → Configurations → Create | Name: `Ads connect`. Login variation: **General**. Access token: **System-user access token** (never expires). Token expiry: **Never**. Assets: **Ad accounts**, **Pixels**. Permissions: `ads_read`, `ads_management`, `business_management`. Copy the **Configuration ID**. |
| App → Products | Add **Marketing API** (and Facebook Login for Business, done above). |
| Panel → Super Admin → Site settings → Facebook login for Meta Ads | Paste **App ID**, **App secret**, **Login configuration ID**, press Save. |

Check: open your workspace → **Ads: Meta & Google**. The blue **Continue with Facebook** button must show. Connect your own ad account once, so the app has real API calls before review.

### Until approval: let a client connect as a Tester
App → App roles → Roles → **Add People** → **Testers** → enter the client's Facebook name or ID. The client accepts at `developers.facebook.com/requests`, then presses Continue with Facebook in their workspace.

---

## 2. Request Advanced Access

App → App Review → **Permissions and Features**. Request **Advanced Access** for each item below. Paste the matching text into "How will your app use this permission?".

### `ads_read`
> Our platform is an admissions and marketing panel for coaching institutes in India. Each institute connects its own Meta ad account with Facebook Login for Business. We use ads_read to read campaign-level insights (spend, impressions, clicks, leads, purchases and purchase value, by day) from the ad accounts the institute selects. The panel shows these next to the course purchases recorded in the institute's own app, so the institute sees its real cost per sale and return on ad spend for each campaign. We only read data from ad accounts the institute chose during login, refresh it every 6 hours, and never show one institute's data to another.

### `ads_management`
> We use ads_management for two things the institute switches on itself: (1) sending purchase and lead events from the institute's own app to the institute's own Pixel through the Conversions API, with email and phone hashed using SHA-256, so Meta can measure and optimise its campaigns; and (2) creating and updating Custom Audiences in the institute's own ad account (for example "signed up but not bought") so the institute can retarget or exclude students. We never create, edit, pause or delete campaigns, ad sets, ads or budgets.

### `business_management`
> After an institute logs in with Facebook Login for Business, we use business_management to list the ad accounts and Pixels that belong to the institute's business, so the institute can pick which ad account and Pixel to connect from a list, instead of copying IDs by hand. We do not change any business settings, users or assets.

### Marketing API access tier (Ads Management Standard Access)
If the dashboard asks for this feature, request it with:
> Institutes connect their own ad accounts to our panel to measure what their ads sell. We read insights, send Conversions API events to their Pixel and keep their Custom Audiences up to date, as described for ads_read and ads_management.

If the dashboard shows a minimum number of API calls first, keep your own account connected: the panel calls the API every 6 hours, and you can press **Sync now** on the Ads page to add calls.

---

## 3. Screen recording (one video, 2–3 minutes, English captions or voice)

Record at 1280×720 or larger. Use a real ad account (your own). Show the browser address bar.

1. **Start on the public site** `marketing.armystudy.in`. Say: "This is a marketing panel for coaching institutes."
2. **Sign in** as an institute owner and open **Ads: Meta & Google**.
3. **Press Continue with Facebook.** Show the Facebook login and the permission screen, with your app name and the requested permissions. Press **Continue**.
4. **Back in the panel**, show the green "Logged in with Facebook" message. Open the **Ad account** list and the **Pixel** list (this is `business_management`). Pick them and press **Connect**.
5. **Show the result**: "Connected to …, imported N days of campaign spend". Scroll to **What your ads really sold**: point at Spend, Clicks, **Meta says** and **App recorded** (this is `ads_read`).
6. **Open Analytics → Ads & ROI** and show the return on ad spend.
7. **Show "Boost Meta results"**: switch on **Send purchases and leads to Meta** and one **Custom Audience**, press Save, then **Sync audiences now**. Open Meta Events Manager to show a server event arriving, and Ads Manager → Audiences to show the audience (this is `ads_management`).
8. **Show Disconnect** on the Meta card, and the `/data-deletion` page.

Say once in the video: "We never create or change campaigns or budgets."

---

## 4. Reviewer notes (paste in "Additional notes / test instructions")

> 1. Go to https://marketing.armystudy.in/login and sign in with the test account below.
> 2. Open "Ads: Meta & Google" in the left menu and press "Continue with Facebook".
> 3. Log in with a Facebook test user that has an ad account, approve, then pick the ad account and Pixel and press Connect.
> 4. Campaign results appear in "What your ads really sold". Conversions API and Custom Audiences are under "Boost Meta results".
> Test login: [email] / [password] (a demo workspace with sample data).

Create a separate **demo workspace and login for the reviewer**. Do not give your real owner login. Type the email and password into Meta's form yourself; do not save them in this file.

---

## 5. After approval

- Switch the app to **Live** (top of the App Dashboard).
- Every institute can now press Continue with Facebook. No Tester invite needed.
- If Meta rejects a permission, read the reason, fix the video or text for that one permission, and resubmit only that one.
