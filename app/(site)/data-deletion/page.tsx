import Link from "next/link";
import { platformBrand } from "@/lib/db";

export const metadata = { title: "Data deletion", description: "How to request deletion of stored data." };


export default async function DataDeletion() {
  const b = await platformBrand();
  return (
    <article className="prose-lite mx-auto max-w-3xl px-4 py-12 text-[14.5px] leading-relaxed text-copy">
      <h1 className="mb-1 text-center text-[28px] font-bold text-ink">Data deletion instructions</h1>
      <p>To request deletion of data held by {b.name}, contact {b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : "our support team"} from your registered email address. Include your business name and identify the records you want removed.</p>
      <p>For former advertising connections, you can request deletion of stored credentials and imported campaign data. We delete these within 30 days and reply to confirm. You can also revoke access in the provider’s account settings.</p>
      <p>Read our <Link href="/privacy">privacy policy</Link> for more details.</p>
    </article>
  );
}
