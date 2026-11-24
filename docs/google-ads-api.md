# Google Ads: free live connection ("Continue with Google")

The panel reads Google Ads with the **Google Ads API**, which is free, and can pause, start and change budgets.
You set it up **once as the platform owner**; every business then connects with one button.

Panel address used below: `https://YOUR-PANEL-ADDRESS`.

## 1. Google Cloud project (5 min)

1. Open <https://console.cloud.google.com/projectcreate> and create a project (any name).
2. **APIs & Services → Library** → search **Google Ads API** → **Enable**.
3. **APIs & Services → OAuth consent screen**
   - User type **External**, app name and logo of your product, support email.
   - App domain: `YOUR-PANEL-ADDRESS`, Privacy policy `https://YOUR-PANEL-ADDRESS/privacy`.
   - **Scopes → Add** `https://www.googleapis.com/auth/adwords`.
   - While the app is in **Testing**, only the 100 test users you list can connect and their login lasts 7 days. Press **Publish app** and complete Google's (free) verification so any business can connect.
4. **Credentials → Create credentials → OAuth client ID → Web application**
   - **Authorized redirect URI**: `https://YOUR-PANEL-ADDRESS/api/integrations/google/callback`
   - Copy the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret**.

## 2. Developer token (free, usually a few days)

1. Create a Google Ads **manager account** (free): <https://ads.google.com/home/tools/manager-accounts/>.
2. In it open **Admin → API Center**, accept the terms and apply for **Basic access**.
   A *test* token only works on test accounts. Basic access allows 15,000 operations a day, which is plenty.

## 3. Put them in the panel

Super Admin → **Site settings → Google login for Google Ads**: Client ID, Client secret, Developer token.

- **Manager ID**: only if your businesses link their accounts under your manager account.
- **API version**: leave empty (default `v22`). Google retires old versions about once a year; when Google Ads says a version is retired, enter the newest one, for example `v23`.

Or use environment variables: `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `GOOGLE_ADS_API_VERSION`.

## 4. What a business does (3 min)

Integrations → **Google Ads** → **Continue with Google** → allow access → choose the ad account → **Connect**.
Accounts under a manager account are listed too. The report refreshes every 30 minutes and on **Refresh now**.

## What it gives

Campaigns, ad groups, ads, keywords with quality score, search terms, images/videos/text assets, locations, networks, devices and conversion actions
(same pages as the script connection), spend into Ads ROI, and **Pause / Start / Budget** on campaigns, ad groups and ads.

## Troubleshooting

| Message | Meaning |
|---|---|
| `DEVELOPER_TOKEN_NOT_APPROVED` | The token still has test access. Wait for Basic access, or connect a test account. |
| `USER_PERMISSION_DENIED` | The Google login has no access to that ad account (or only read access for a pause/budget change). |
| `invalid_grant` | The login expired (7 days in Testing mode) or access was removed. Press **Log in again**. |
| `The requested API version is retired` | Set a newer **API version** in Site settings. |
| `Google did not return a long-lived login` | Remove the app at <https://myaccount.google.com/permissions> and connect again. |

The script connection (read-only, hourly) keeps working next to this; a business can use either.
