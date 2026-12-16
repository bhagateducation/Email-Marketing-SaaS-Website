import { Crown, MailOpen, UserRound, Users } from "lucide-react";
import { Tabs } from "@/components/ui";

/**
 * One tab bar for every list of students, so "Student database" and "Leads" are one place: the same bar on both pages,
 * and the sidebar keeps Student database open on either.
 */
export function StudentTabs({ slug, current, qs = "" }: { slug: string; current: "all" | "leads" | "customers" | "emails"; qs?: string }) {
  const b = `/${slug}`, keep = qs ? `&${qs}` : "";
  return (
    <Tabs label="Student lists" active={current} items={[
      { key: "all", label: "All students", href: `${b}/customers${qs ? `?${qs}` : ""}`, icon: Users },
      { key: "leads", label: "Leads & follow-up", href: `${b}/leads`, icon: UserRound },
      { key: "customers", label: "Paid customers", href: `${b}/customers?tab=customers${keep}`, icon: Crown },
      { key: "emails", label: "Email database", href: `${b}/customers?tab=emails${keep}`, icon: MailOpen },
    ]} />
  );
}
