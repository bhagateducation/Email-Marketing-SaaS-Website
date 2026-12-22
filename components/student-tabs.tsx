import Link from "@/components/panel-link";
import { Crown, MailOpen, UserRound, Users } from "@/components/ico";
import { LinkSpinner } from "@/components/client";

/**
 * One tab bar for every list of students, so "Student database" and "Leads" are one place: the same bar on both pages,
 * and the sidebar keeps Student database open on either.
 */
export function StudentTabs({ slug, current, qs = "" }: { slug: string; current: "all" | "leads" | "customers" | "emails"; qs?: string }) {
  const b = `/${slug}`, keep = qs ? `&${qs}` : "";
  const tabs: [typeof current, string, string, typeof Users][] = [
    ["all", "All students", `${b}/customers${qs ? `?${qs}` : ""}`, Users],
    ["leads", "Leads & follow-up", `${b}/leads`, UserRound],
    ["customers", "Paid customers", `${b}/customers?tab=customers${keep}`, Crown],
    ["emails", "Email database", `${b}/customers?tab=emails${keep}`, MailOpen],
  ];
  return (
    <nav className="seg-tabs" aria-label="Student lists">
      {tabs.map(([k, label, href, I]) => <Link key={k} href={href} aria-current={current === k ? "page" : undefined} className="seg-tab"><I />{label}<LinkSpinner /></Link>)}
    </nav>
  );
}
