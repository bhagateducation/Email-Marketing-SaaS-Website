import Link from "next/link";
import { platformBrand } from "@/lib/db";

export const metadata = { title: "Privacy policy", description: "What data we collect, why, who we share it with, and how to delete it." };

// Plain-language policy that matches what the product actually does. The owner should review it with their own adviser.
export default async function Privacy() {
  const b = await platformBrand();
  const who = b.company || b.name;
  const contact = b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : "the support email on our website";
  return (
    <article className="prose-lite mx-auto max-w-3xl px-4 py-12 text-[14.5px] leading-relaxed text-copy">
      <h1 className="mb-1 text-center text-[28px] font-bold text-ink">Privacy policy</h1>
      <p className="text-center text-mute">Last updated 19 November 2026</p>

      <p>{who} (&ldquo;we&rdquo;) runs {b.name}, an admissions and email marketing panel for coaching institutes. This policy explains what we collect, why, and the choices you have. For student data, the institute that uses {b.name} decides what is collected and why; we process it on the institute&apos;s behalf.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account details</b>: name, email, a scrambled (hashed) password and two-step sign-in settings for people who sign in to the panel.</li>
        <li><b>Institute details</b>: institute name, logo, contact details, plan and billing records.</li>
        <li><b>Student data the institute sends us</b>: name, email, phone, courses, purchases, payments, test results and app activity, received from the institute&apos;s app (for example Appx) through webhooks, from imports, or from our landing-page forms (including the advert link a student came from).</li>
        <li><b>Email activity</b>: whether an email was delivered, opened or clicked, and unsubscribes.</li>
        <li><b>Advertising data, only when an institute connects it</b>: from Meta (Facebook and Instagram) and Google Ads we read campaign names, spend, clicks, leads and purchases reported by the ad platform.</li>
        <li><b>Technical data</b>: IP address and browser for security, sign-in and abuse prevention.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the panel: show reports, send the emails the institute sets up, and track results.</li>
        <li>To show the institute what its ads really return, by comparing ad spend with the purchases recorded in its app.</li>
        <li>To keep accounts secure and to bill institutes for their plan.</li>
      </ul>
      <p>We do not sell personal data and we do not use student data for our own advertising.</p>

      <h2>Meta (Facebook and Instagram)</h2>
      <p>When an institute presses &ldquo;Continue with Facebook&rdquo; and approves, we receive an access token for the ad accounts and Pixels the institute chooses. We use it to:</p>
      <ul>
        <li>read campaign results (spend, clicks, leads, purchases) from the institute&apos;s own ad accounts (permission <code>ads_read</code>);</li>
        <li>send purchase and lead events from the institute&apos;s app to the institute&apos;s own Pixel through the Conversions API, and keep the institute&apos;s own Custom Audiences up to date, only if the institute switches these on (permission <code>ads_management</code>);</li>
        <li>list the ad accounts and Pixels the institute&apos;s business owns so it can pick them (permission <code>business_management</code>).</li>
      </ul>
      <p>Emails and phone numbers sent to Meta are hashed (SHA-256) first. We never create, change or pause campaigns, budgets or ads. The token is stored encrypted and is used only for the institute that connected it. Our use of information received from Meta follows the <a href="https://developers.facebook.com/terms/" target="_blank" rel="noreferrer">Meta Platform Terms</a>.</p>

      <h2>Who we share data with</h2>
      <ul>
        <li><b>Hosting and email</b>: our servers and outgoing mail are provided by Hostinger.</li>
        <li><b>Payments</b>: plan payments are handled by our payment provider; we do not store card numbers.</li>
        <li><b>Meta and Google</b>: only for institutes that connect them, as described above.</li>
        <li>Authorities, when the law requires it.</li>
      </ul>

      <h2>Cookies</h2>
      <p>We use only the cookies the panel needs: your sign-in session and your menu preferences (for example, keeping the sidebar open). We do not use advertising cookies on this website.</p>

      <h2>How long we keep data</h2>
      <p>Account and institute data is kept while the institute uses {b.name}. When an institute closes its account, its data is deleted within 30 days, except billing records we must keep by law. Disconnecting Meta or Google deletes the stored token straight away.</p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Students can unsubscribe from any email with the link at the bottom, and can ask their institute, or us, to see, correct or delete their data.</li>
        <li>Institutes can export or delete student records from the panel at any time.</li>
        <li>To delete data received through Facebook, see <Link href="/data-deletion">data deletion instructions</Link>.</li>
      </ul>

      <h2>Security</h2>
      <p>Connections are encrypted (HTTPS), passwords are hashed, ad-platform tokens are encrypted, and staff access to an institute&apos;s data needs two-step sign-in and is logged.</p>

      <h2>Contact</h2>
      <p>Questions or requests: {contact}{b.address ? <>, {who}, {b.address}</> : null}.</p>
    </article>
  );
}
