import { one } from "@/lib/db";
import { unsubscribe } from "@/lib/domain";
import { AuthCard } from "@/components/site";
import { ActionForm, Submit } from "@/components/client";

export const metadata = { title: "Unsubscribe", robots: { index: false } };

export default async function Unsub({ params }: { params: Promise<{ track: string }> }) {
  const { track } = await params;
  const m = await one("SELECT m.to_email, w.name FROM messages m JOIN workspaces w ON w.id = m.workspace_id WHERE m.track=?", [track]);
  // The page only confirms; the change happens on the button press, so link scanners cannot unsubscribe anyone.
  async function confirm() {
    "use server";
    const row = await one("SELECT workspace_id, lead_id, to_email FROM messages WHERE track=? AND workspace_id IS NOT NULL", [track]);
    if (!row) return { error: "This link is no longer valid." };
    await unsubscribe(row.workspace_id, row.to_email, row.lead_id);
    return { ok: "You are unsubscribed. You will not receive further marketing email from this institute." };
  }
  return (
    <div className="min-h-screen">
      <AuthCard title={m ? "Unsubscribe from emails" : "Link not valid"} desc={m ? `Stop marketing emails from ${m.name} to ${m.to_email}?` : "This unsubscribe link is not valid any more."}>
        {m ? <ActionForm action={confirm}><Submit className="btn-primary btn-lg mb-3 w-full">Yes, unsubscribe me</Submit></ActionForm> : <span />}
      </AuthCard>
    </div>
  );
}
