import { cookies } from "next/headers";
import { one } from "@/lib/db";
import { smtpConfigured } from "@/lib/mail";

/** Demo mode only, and only while no mail server is configured: shows the link the email would have carried. */
export async function DevLink({ kind }: { kind: "verify" | "reset" }) {
  // Never in production: the cookie is client-controlled, so this would reveal anyone's reset link.
  if (process.env.DEMO_MODE !== "1" || process.env.NODE_ENV === "production" || smtpConfigured()) return null;
  const email = (await cookies()).get("pending_email")?.value;
  if (!email) return null;
  const m = await one("SELECT html FROM messages WHERE workspace_id IS NULL AND to_email=? AND html LIKE ? ORDER BY id DESC LIMIT 1", [email, `%/${kind}/%`]);
  const href = m?.html?.match(new RegExp(`href="([^"]*/${kind}/[^"]+)"`))?.[1];
  if (!href) return null;
  return (
    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-900">
      <b>Demo mode:</b> email sending is not configured, so the link is shown here instead of being emailed.{" "}
      <a href={href} className="font-semibold underline">Open the {kind === "verify" ? "confirmation" : "reset"} link</a>
    </div>
  );
}
