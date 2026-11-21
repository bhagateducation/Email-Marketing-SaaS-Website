import Link from "next/link";
import { platformBrand } from "@/lib/db";

export const metadata = { title: "Data deletion", description: "How to delete the data we received through Facebook login and Meta Ads." };

// Meta asks every app with Facebook login for a page like this (App settings → Basic → Data deletion instructions URL).
export default async function DataDeletion() {
  const b = await platformBrand();
  return (
    <article className="prose-lite mx-auto max-w-3xl px-4 py-12 text-[14.5px] leading-relaxed text-copy">
      <h1 className="mb-1 text-center text-[28px] font-bold text-ink">Data deletion instructions</h1>
      <p className="text-mute">For institutes that connected Meta (Facebook and Instagram) ads to {b.name}</p>

      <p>When you connect Meta, we store an encrypted access token and the campaign results we read from your ad accounts. You can delete them at any time in any of these ways.</p>

      <h2>1. From the panel (instant)</h2>
      <ol>
        <li>Sign in and open <b>Ads: Meta &amp; Google</b>.</li>
        <li>Press <b>Disconnect</b> on the Meta card. The access token is deleted straight away and we stop reading your ad accounts.</li>
        <li>To also remove the campaign results already imported, delete the entries in <b>Analytics → Ads &amp; ROI</b>, or ask us to delete them (option 3).</li>
      </ol>

      <h2>2. From Facebook</h2>
      <ol>
        <li>Open Facebook → <b>Settings and privacy</b> → <b>Settings</b> → <b>Business integrations</b> (or <b>Apps and websites</b>).</li>
        <li>Find {b.name}, select it and press <b>Remove</b>. Our access ends immediately; the stored token stops working.</li>
      </ol>

      <h2>3. Ask us</h2>
      <p>Email {b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : "our support email"} with the subject &ldquo;Delete my Meta data&rdquo; and your institute name. We delete the token and all imported Meta campaign data within 30 days and reply to confirm.</p>

      <p>Custom Audiences you created in your own Meta ad account stay in your account; you can delete them in Meta Ads Manager → Audiences. Read our <Link href="/privacy">privacy policy</Link> for everything else.</p>
    </article>
  );
}
