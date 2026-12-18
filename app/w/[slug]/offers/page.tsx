import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { Tag as TagIcon } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate, toLocalInput } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Restricted, Stat, Table, Tabs, Upgrade } from "@/components/ui";
import { ActionButton, SwitchToggle } from "@/components/client";
import { RecordEditor } from "@/components/record-editor";
import { OfferForm } from "@/components/offer-form";
import { reviewScholarship, toggleOffer } from "@/app/actions/content";

export const metadata = { title: "Offers" };

export default async function Offers({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Offers & scholarships" points={["Coupons, offers and scholarship tests"]} />;
  const canManage = ctx.can("offers.manage"), canReview = ctx.can("scholarships.review");
  if (!canManage && !canReview) return <Restricted what="offers" />;
  const tab = (await searchParams).tab === "scholarships" || !canManage ? "scholarships" : "offers";
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/offers`;
  // Only load the visible tab. The pending count covers all applications even when the list stops at 200.
  const [offers, apps, courseRows, count] = await Promise.all([
    tab === "offers" ? q("SELECT o.*, c.name course FROM offers o LEFT JOIN courses c ON c.id=o.course_id AND c.workspace_id=o.workspace_id WHERE o.workspace_id=? ORDER BY o.status='active' DESC, o.id DESC", [id]) : [],
    tab === "scholarships" ? q("SELECT a.*, l.name, l.email, o.name offer, o.max_redemptions, o.claimed_count, u.name reviewer FROM scholarship_applications a JOIN leads l ON l.id=a.lead_id AND l.workspace_id=a.workspace_id JOIN offers o ON o.id=a.offer_id AND o.workspace_id=a.workspace_id LEFT JOIN users u ON u.id=a.reviewer_id WHERE a.workspace_id=? ORDER BY a.status='pending' DESC, a.id DESC LIMIT 200", [id]) : [],
    canManage ? q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [id]) : [],
    q("SELECT COUNT(*) n FROM scholarship_applications WHERE workspace_id=? AND status='pending'", [id]),
  ]);
  const courses = courseRows.map((c) => [c.id, c.name] as [number, string]);
  const pending = Number(count[0]?.n ?? 0);

  return (
    <>
      <PageHeader info={HELP.offers} icon={<TagIcon />} tone="pink" title="Offers" desc="Student discounts and scholarships. These are separate from your subscription coupons.">
        {canManage && <RecordEditor title="New offer"><OfferForm slug={slug} tz={tz} courses={courses} /></RecordEditor>}
      </PageHeader>
      {tab === "offers" && <div className="metric-grid mb-3">
        <Stat label="Total offers" value={offers.length} icon={<TagIcon />} />
        <Stat label="Active offers" value={offers.filter((o) => o.status === "active").length} tone="green" />
        <Stat label="Claims" value={offers.reduce((n, o) => n + Number(o.claimed_count), 0).toLocaleString("en-IN")} tone="purple" />
        <Stat label="Pending reviews" value={pending} tone="orange" />
      </div>}
      {canManage && <Tabs current={tab === "scholarships" ? `${base}?tab=scholarships` : base} items={[[base, "Offers"], [`${base}?tab=scholarships`, `Scholarship review (${pending})`]]} />}
      <Card title={tab === "offers" ? "All offers" : "Scholarship applications"} sub={tab === "offers" ? `${offers.length} ${offers.length === 1 ? "offer" : "offers"}` : `${pending} waiting for a decision`} pad={false}>
        {tab === "offers" ? (
          offers.length === 0 ? <Empty title="No offers yet" desc="Create an early-bird discount, a coupon or a scholarship, then link it to a landing page." /> : (
            <Table head={["Offer", "Discount", "Window", "Claimed", "Confirmed", "Status", ""]}>
              {offers.map((o) => (
                <tr key={o.id}>
                  <td className="max-w-[240px]"><span className="block break-words font-semibold text-ink" title={o.name}>{o.name}</span><span className="block break-words text-[11px] text-mute">{o.type.replace("_", " ")}{o.code ? ` · ${o.code}` : ""}{o.course ? ` · ${o.course}` : ""}</span></td>
                  <td className="whitespace-nowrap">{o.type === "fixed" ? money(o.value) : `${o.value}%`}</td>
                  <td className="text-[12px]">{o.starts_at || o.ends_at ? `${o.starts_at ? fmtDate(o.starts_at, tz) : "now"} to ${o.ends_at ? fmtDate(o.ends_at, tz) : "open"}` : "Always"}</td>
                  <td className="whitespace-nowrap">{o.claimed_count}{o.max_redemptions ? ` / ${o.max_redemptions}` : ""}</td><td>{o.redeemed_count}</td>
                  <td><div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{o.status}</Badge>
                    {["active", "paused"].includes(o.status) && <SwitchToggle action={toggleOffer.bind(null, slug)} fields={{ id: o.id }} on={o.status === "active"} label={`${o.name}: ${o.status === "active" ? "on" : "paused"}`} />}
                  </div></td>
                  <td className="text-right">
                    <RecordEditor title="Edit offer" record={o.name}>
                      <OfferForm slug={slug} tz={tz} courses={courses} offer={{
                        id: o.id, name: o.name, type: o.type, value: o.value, code: o.code, course_id: o.course_id,
                        max_redemptions: o.max_redemptions, starts_at: toLocalInput(o.starts_at, tz),
                        ends_at: toLocalInput(o.ends_at, tz), eligibility: o.eligibility,
                      }} />
                    </RecordEditor>
                  </td>
                </tr>
              ))}
            </Table>
          )
        ) : apps.length === 0 ? <Empty title="No scholarship applications" desc="Applications from scholarship landing pages wait here for a decision."><Link href={`/${slug}/pages`} className="btn btn-sm">Landing pages</Link></Empty> : (
          <Table head={["Applicant", "Scholarship", "Statement", "Applied", "Decision"]}>
            {apps.map((a) => (
              <tr key={a.id}>
                <td className="max-w-[200px]"><Link href={`/${slug}/leads/${a.lead_id}`} className="block break-words font-semibold text-ink hover:text-brand" title={a.name || a.email}>{a.name || a.email}</Link><span className="block break-words text-[11px] text-mute" title={a.email}>{a.email}</span></td>
                <td className="max-w-[170px]"><span className="block break-words" title={a.offer}>{a.offer}</span><span className="text-[11px] text-mute">{a.claimed_count}{a.max_redemptions ? ` of ${a.max_redemptions}` : ""} places given</span></td>
                <td className="max-w-[320px]"><p className="break-words text-[12px]" title={a.statement}>{a.statement}</p></td>
                <td className="whitespace-nowrap">{fmtDate(a.created_at, tz)}</td>
                <td className="whitespace-nowrap">
                  {a.status === "pending" && canReview ? (
                    <div className="flex gap-1.5">
                      <ActionButton action={reviewScholarship.bind(null, slug)} fields={{ id: a.id, decision: "approve" }} className="btn-primary btn-sm">Approve</ActionButton>
                      <ActionButton action={reviewScholarship.bind(null, slug)} fields={{ id: a.id, decision: "reject" }} confirm="Reject this application?" className="btn-danger btn-sm">Reject</ActionButton>
                    </div>
                  ) : <><Badge>{a.status}</Badge>{a.reviewer && <span className="ml-1 text-[11px] text-mute">by {a.reviewer}</span>}</>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
