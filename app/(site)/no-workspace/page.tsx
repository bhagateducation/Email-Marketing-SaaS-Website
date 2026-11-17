import Link from "next/link";
import { AuthCard } from "@/components/site";
import { logout } from "@/app/actions/auth";

export const metadata = { title: "No workspace" };
export default function NoWorkspace() {
  return (
    <AuthCard title="You are not part of a workspace" desc="Your access may have been removed, or your invitation has not been accepted yet. Ask your institute admin for a new invitation, or create your own workspace.">
      <div className="grid gap-2">
        <Link href="/signup" className="btn-primary">Create a workspace</Link>
        <form action={logout}><button className="btn w-full">Sign out</button></form>
      </div>
    </AuthCard>
  );
}
