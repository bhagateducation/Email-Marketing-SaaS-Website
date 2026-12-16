import { adminCtx } from "@/lib/auth";
import { Settings as SettingsIcon } from "lucide-react";
import { getSetting } from "@/lib/db";
import { Area, Badge, Card, Field, ImagePick, PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { saveBrand, saveGoogleApp, saveMetaApp, saveSite } from "@/app/actions/admin";
import { CopyButton } from "@/components/client";
import { metaRedirect } from "@/lib/meta-oauth";
import { googleRedirect } from "@/lib/google-api";
import { APP_URL } from "@/lib/billing";
import { PRODUCT } from "@/components/ui";

export const metadata = { title: "Site settings" };

export default async function SiteSettings() {
  await adminCtx("site.manage");
  const seo = await getSetting("seo", { title: "", description: "", ogImage: "" });
  const grace = await getSetting("grace_days", 5);
  const metaApp = await getSetting<{ id?: string; secret?: string; config?: string }>("meta_app", {});
  const gApp = await getSetting<{ clientId?: string; clientSecret?: string; developerToken?: string; loginCustomerId?: string; version?: string }>("google_ads_app", {});
  const brand = await getSetting("brand", { name: "", logo: "", icon: "", company: "", email: "", phone: "", address: "", website: "", profiles: "" });
  return (
    <>
      <PageHeader icon={<SettingsIcon />} tone="gray" title="Site settings" desc="Search and social sharing for the public website, and billing policy." />
      <div className="grid items-start gap-3 lg:grid-cols-2">
      <Card title="Platform brand" info={<p>Your product&apos;s name, logo and icon in the owner panel and on the public website, plus the company details shown in the site footer.</p>}>
        <ActionForm action={saveBrand} className="grid gap-3 sm:grid-cols-2">
          <Field label="Product name" name="name" defaultValue={brand.name || PRODUCT} maxLength={60} wrap="sm:col-span-2" />
          <ImagePick label="Logo" name="logo" value={brand.logo} hint="Square PNG, JPG or WebP, up to 500 KB." />
          <ImagePick label="Browser tab icon" name="icon" value={brand.icon} />
          <Field label="Company name" name="company" defaultValue={brand.company} maxLength={120} wrap="sm:col-span-2" />
          <Field label="Support email" name="email" type="email" defaultValue={brand.email} />
          <Field label="Phone" name="phone" defaultValue={brand.phone} maxLength={30} />
          <Field label="Website" name="website" type="url" defaultValue={brand.website} placeholder="https://" wrap="sm:col-span-2" />
          <Area label="Address" name="address" defaultValue={brand.address} rows={2} maxLength={300} wrap="sm:col-span-2" />
          <Area label="Social and directory profiles" name="profiles" defaultValue={brand.profiles} rows={3} maxLength={1200} placeholder={"https://www.facebook.com/yourpage\nhttps://www.instagram.com/yourpage"} hint="One https:// link per line (Facebook, Instagram, YouTube, LinkedIn, Google Business). Search engines and AI assistants use them to confirm who you are." wrap="sm:col-span-2" />
          <div className="sm:col-span-2"><Submit>Save brand</Submit></div>
        </ActionForm>
      </Card>
      <Card title="Search, sharing and billing">
        <ActionForm action={saveSite} className="space-y-3">
          <Field label="Search title" name="title" defaultValue={seo.title} maxLength={70} hint="Shown after the product name in browser tabs and search results." />
          <Area label="Search and social description" name="description" defaultValue={seo.description} rows={3} maxLength={200} />
          <Field label="Social share image" name="ogImage" type="url" defaultValue={seo.ogImage} placeholder="https://" hint="1200 × 630 image used when the site is shared." />
          <Field label="Payment grace period (days)" name="grace_days" type="number" min={0} max={30} defaultValue={grace} hint="After a failed renewal, full access continues this long before the workspace becomes read-only." />
          <Submit>Save</Submit>
        </ActionForm>
      </Card>
      <Card title="Facebook login for Meta Ads" actions={metaApp.id ? <Badge tone="green">on</Badge> : <Badge tone="gray">off</Badge>} className="lg:col-span-2"
        info={<p>Set this up once. Every institute then connects Meta Ads with one button, &ldquo;Continue with Facebook&rdquo;, and picks its ad account and Pixel from a list. No tokens to copy.</p>}>
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ol className="list-decimal space-y-1.5 pl-5 text-[12.5px]">
            <li>Open <a className="text-brand underline" href="https://developers.facebook.com/apps/creation/" target="_blank" rel="noreferrer">Meta for Developers → Create app</a>. Choose <b>Other</b>, then type <b>Business</b>, and connect your Business portfolio.</li>
            <li>In the app, add the products <b>Facebook Login for Business</b> and <b>Marketing API</b>. Under <b>Facebook Login for Business → Configurations</b>, create one and copy its ID into the form.</li>
            <li>Under <b>Facebook Login for Business → Settings</b>, paste this in <b>Valid OAuth Redirect URIs</b> and save:
              <div className="mt-1 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5"><code className="min-w-0 flex-1 break-words text-[11.5px]">{metaRedirect()}</code><CopyButton text={metaRedirect()} label="Copy" /></div></li>
            <li>Under <b>App settings → Basic</b>, set the App domain to <code className="break-all">{new URL(APP_URL()).hostname}</code>, the Privacy Policy URL to <code className="break-all">{APP_URL()}/privacy</code> and the Data deletion URL to <code className="break-all">{APP_URL()}/data-deletion</code>. Then copy the <b>App ID</b> and <b>App secret</b> into the form.</li>
            <li>Your own institute can connect straight away. For other institutes, switch the app to <b>Live</b> and request <b>Advanced access</b> for <b>ads_read</b>, <b>ads_management</b> and <b>business_management</b> in App Review.</li>
          </ol>
          <ActionForm action={saveMetaApp} className="space-y-3">
            <Field label="App ID" name="id" defaultValue={metaApp.id ?? ""} inputMode="numeric" placeholder="1234567890123456" />
            <Field label="App secret" name="secret" type="password" placeholder={metaApp.secret ? "Saved. Leave empty to keep it." : "32 letters and numbers"} autoComplete="off" />
            <Field label="Login configuration ID" name="config" defaultValue={metaApp.config ?? ""} inputMode="numeric" placeholder="Needed for Business-type apps"
              hint="Facebook Login for Business → Configurations → Create. Pick System-user access token (never expires), assets Ad accounts and Pixels, permissions ads_read, ads_management, business_management." />
            <div className="flex flex-wrap gap-2"><Submit>Save</Submit>{metaApp.id && <button name="clear" value="1" className="btn">Remove</button>}</div>
          </ActionForm>
        </div>
      </Card>
      <Card title="Google login for Google Ads (free API)" actions={gApp.clientId ? <Badge tone="green">on</Badge> : <Badge tone="gray">off</Badge>} className="lg:col-span-2"
        info={<p>Set this up once. Every business then connects Google Ads with &ldquo;Continue with Google&rdquo;, and gets a live report plus pause, start and budget control. The Google Ads API is free; you only need a Google Cloud OAuth client and a developer token.</p>}>
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ol className="list-decimal space-y-1.5 pl-5 text-[12.5px]">
            <li>Open <a className="text-brand underline" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud → New project</a>, then <b>APIs &amp; Services → Library</b> and enable <b>Google Ads API</b>.</li>
            <li><b>OAuth consent screen</b>: user type <b>External</b>, app name and logo of your product, Privacy Policy <code className="break-all">{APP_URL()}/privacy</code>, add the scope <code>https://www.googleapis.com/auth/adwords</code>. In <b>Testing</b> mode only 100 listed test users can connect and their login lasts 7 days, so press <b>Publish app</b> and complete Google&apos;s (free) verification for other businesses.</li>
            <li><b>Credentials → Create credentials → OAuth client ID → Web application</b>. Add this <b>Authorized redirect URI</b>, then copy the Client ID and secret into the form:
              <div className="mt-1 flex items-center gap-2 rounded-lg bg-gray-50 px-2 py-1.5"><code className="min-w-0 flex-1 break-words text-[11.5px]">{googleRedirect()}</code><CopyButton text={googleRedirect()} label="Copy" /></div></li>
            <li>In a <b>Google Ads manager account</b> (create one free at ads.google.com/home/tools/manager-accounts), open <b>Admin → API Center</b>, accept the terms and apply for a <b>developer token</b> with <b>Basic access</b> (free, usually approved in a few days). A test-level token only works on test accounts.</li>
            <li>Paste the three values. Leave <b>Manager ID</b> empty unless businesses link their accounts under your manager account. The API version changes about twice a year; if Google Ads says a version is retired, enter the newest one (for example v23).</li>
          </ol>
          <ActionForm action={saveGoogleApp} className="space-y-3">
            <Field label="Client ID" name="clientId" defaultValue={gApp.clientId ?? ""} placeholder="123456-abc.apps.googleusercontent.com" autoComplete="off" />
            <Field label="Client secret" name="clientSecret" type="password" placeholder={gApp.clientSecret ? "Saved. Leave empty to keep it." : "GOCSPX-..."} autoComplete="off" />
            <Field label="Developer token" name="developerToken" type="password" placeholder={gApp.developerToken ? "Saved. Leave empty to keep it." : "22 characters"} autoComplete="off" />
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Manager ID (optional)" name="loginCustomerId" defaultValue={gApp.loginCustomerId ?? ""} inputMode="numeric" placeholder="1234567890" /><Field label="API version" name="version" defaultValue={gApp.version ?? ""} placeholder="v22" /></div>
            <div className="flex flex-wrap gap-2"><Submit>Save</Submit>{gApp.clientId && <button name="clear" value="1" className="btn">Remove</button>}</div>
          </ActionForm>
        </div>
      </Card>
      </div>
    </>
  );
}
