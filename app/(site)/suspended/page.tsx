import { AuthCard } from "@/components/site";
import { logout } from "@/app/actions/auth";

export const metadata = { title: "Workspace suspended" };
export default function Suspended() {
  return (
    <AuthCard title="This workspace is suspended" desc="Access has been paused by the platform team. Your data is intact. Please contact support to restore access.">
      <form action={logout}><button className="btn w-full">Sign out</button></form>
    </AuthCard>
  );
}
