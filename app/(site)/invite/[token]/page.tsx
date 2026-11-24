import Link from "next/link";
import { AuthCard } from "@/components/site";
import { Field } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { acceptInvite } from "@/app/actions/auth";
import { one, pj } from "@/lib/db";
import { sha256 } from "@/lib/pure";
import { ROLES } from "@/lib/perm";

export const metadata = { title: "Join workspace" };
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await one("SELECT * FROM tokens WHERE token_hash=? AND kind='invite' AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()", [sha256(token)]);
  const data = pj<{ membershipId?: number; wsName?: string; role?: string }>(t?.data, {});
  const live = t && (await one("SELECT id FROM memberships WHERE id=? AND status='invited'", [data.membershipId]));
  if (!t || !live) {
    return (
      <AuthCard title="Invitation not available" desc="This invitation has expired, was already used or was withdrawn. Ask the person who invited you to send a new one." footer={<Link href="/login" className="font-semibold text-brand">Sign in</Link>}>
        <span />
      </AuthCard>
    );
  }
  const existing = await one("SELECT id FROM users WHERE email=? AND is_platform=0", [t.email]);
  return (
    <AuthCard title={`Join ${data.wsName}`} desc={`You were invited as ${ROLES[data.role ?? ""]?.label ?? "a member"} (${t.email}).`}>
      <ActionForm action={acceptInvite.bind(null, token)} className="space-y-3">
        {!existing && (
          <>
            <Field label="Your name" name="name" required autoComplete="name" />
            <Field label="Create a password" name="password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters with letters and numbers." />
          </>
        )}
        {existing && <p className="text-[13px]">You already have an account. Make sure you are <Link href="/login" className="font-semibold text-brand">signed in</Link> with this email, then accept.</p>}
        <Submit className="btn-primary btn-lg w-full">Accept invitation</Submit>
      </ActionForm>
    </AuthCard>
  );
}
