import Link from "@/components/panel-link";
import { Crown, MailOpen, UserRound, Users } from "@/components/ico";
import { LinkSpinner } from "@/components/client";

/**
 * One tab bar for every list of students, so "Student database" and "Leads" are one place: the same bar on both pages,
 * and the sidebar keeps Student database open on either.
 */
export function StudentTabs({ slug, current, qs = "" }: { slug: string; current: "all" | "leads" | "customers" | "emails"; qs?: string }) {
  const b = `/${slug}`, keep = qs ? `&${qs}` : "";
  // `short` is the label on phones, where the four tabs share one row with the icon above the name.
  const tabs: [typeof current, string, string, typeof Users, string][] = [
    ["all", "All students", `${b}/customers${qs ? `?${qs}` : ""}`, Users, "All"],
    ["leads", "Leads & follow-up", `${b}/leads`, UserRound, "Leads"],
    ["customers", "Paid customers", `${b}/customers?tab=customers${keep}`, Crown, "Paid"],
    ["emails", "Email database", `${b}/customers?tab=emails${keep}`, MailOpen, "Emails"],
  ];
  return (
    <nav className="seg-tabs student-tabs" aria-label="Student lists">
      {tabs.map(([k, label, href, I, short]) => <Link key={k} href={href} aria-current={current === k ? "page" : undefined} aria-label={label} className="seg-tab"><I /><span className="max-sm:hidden">{label}</span><span className="sm:hidden">{short}</span><LinkSpinner /></Link>)}
    </nav>
  );
}
