import Link from "@/components/panel-link";
import { HELP } from "@/components/help";
import { Tag as TagIcon } from "@/components/ico";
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

export default async function Offers({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; status?: string; page?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Offers & scholarships" points={["Coupons, offers and scholarship tests"]} />;
  const canManage = ctx.can("offers.manage"), canReview = ctx.can("scholarships.review");
  if (!canManage && !canReview) return <Restricted what="offers" />;
  const sp = await searchParams;
  const tab = sp.tab === "scholarships" || !canManage ? "scholarships" : "offers";
  const status = ["pending", "approved", "rejected"].includes(sp.status ?? "") ? sp.status! : "";
  const per = 50, page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/offers`;
  // Counts cover the full history. Applications are read one page at a time.
  const [offers, apps, courseRows, count, appCount] = await Promise.all([
    tab === "offers" ? q("SELECT o.*, c.name course FROM offers o LEFT JOIN courses c ON c.id=o.course_id AND c.workspace_id=o.workspace_id WHERE o.workspace_id=? ORDER BY o.status='active' DESC, o.id DESC", [id]) : [],
    tab === "scholarships" ? q(`SELECT a.*, l.name, l.email, o.name offer, o.max_redemptions, o.claimed_count, u.name reviewer FROM scholarship_applications a JOIN leads l ON l.id=a.lead_id AND l.workspace_id=a.workspace_id JOIN offers o ON o.id=a.offer_id AND o.workspace_id=a.workspace_id LEFT JOIN users u ON u.id=a.reviewer_id WHERE a.workspace_id=?${status ? " AND a.status=?" : ""} ORDER BY a.status='pending' DESC, a.id DESC LIMIT ? OFFSET ?`, [id, ...(status ? [status] : []), per, (page - 1) * per]) : [],
    canManage ? q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [id]) : [],
    q("SELECT COUNT(*) n FROM scholarship_applications WHERE workspace_id=? AND status='pending'", [id]),
    tab === "scholarships" ? q(`SELECT COUNT(*) n FROM scholarship_applications WHERE workspace_id=?${status ? " AND status=?" : ""}`, [id, ...(status ? [status] : [])]) : [],
  ]);
  const courses = courseRows.map((c) => [c.id, c.name] as [number, string]);
  const pending = Number(count[0]?.n ?? 0);
  const totalApps = Number(appCount[0]?.n ?? 0), pages = Math.max(1, Math.ceil(totalApps / per));
  const appLink = (filter: string, p = 1) => `${base}?${new URLSearchParams({ tab: "scholarships", ...(filter ? { status: filter } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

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
      {tab === "scholarships" && <nav className="seg-tabs" aria-label="Application status">
        {([["", "All"], ["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"]] as const).map(([key, label]) =>
          <Link key={key} href={appLink(key)} className="seg-tab" aria-current={status === key ? "page" : undefined}>{label}</Link>)}
      </nav>}
      <Card title={tab === "offers" ? "All offers" : "Scholarship applications"} sub={tab === "offers" ? `${offers.length} ${offers.length === 1 ? "offer" : "offers"}` : `${totalApps.toLocaleString("en-IN")} applications · ${pending} pending`} pad={false}>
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
        ) : apps.length === 0 ? <Empty title={status ? "No applications with this status" : "No scholarship applications"} desc={status ? "Choose another status to see more applications." : "Applications from scholarship landing pages wait here for a decision."}>{status ? <Link href={appLink("")} className="btn btn-sm">Show all</Link> : <Link href={`/${slug}/pages`} className="btn btn-sm">Landing pages</Link>}</Empty> : (
          <Table head={["Applicant", "Scholarship", "Statement", "Applied", "Decision"]}>
            {apps.map((a) => (
              <tr key={a.id}>
                <td className="max-w-[200px]"><Link href={`/${slug}/leads/${a.lead_id}`} className="block break-words font-semibold text-ink hover:text-brand" title={a.name || a.email}>{a.name || a.email}</Link><span className="block break-words text-[11px] text-mute" title={a.email}>{a.email}</span></td>
                <td className="max-w-[170px]"><span className="block break-words" title={a.offer}>{a.offer}</span><span className="text-[11px] text-mute">{a.claimed_count}{a.max_redemptions ? ` of ${a.max_redemptions}` : ""} places given</span></td>
                <td className="max-w-[320px]"><details className="text-[12px]">
                  <summary className="cursor-pointer text-brand">Read statement</summary>
                  <p className="mt-1 whitespace-pre-wrap break-words text-copy">{a.statement || "No statement provided"}</p>
                </details></td>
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
        {tab === "scholarships" && pages > 1 && <nav aria-label="Application pages" className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs">
          <span>Page {page} of {pages}</span><div className="flex gap-2">
            {page > 1 && <Link className="btn btn-sm" href={appLink(status, page - 1)}>Previous</Link>}
            {page < pages && <Link className="btn btn-sm" href={appLink(status, page + 1)}>Next</Link>}
          </div>
        </nav>}
      </Card>
    </>
  );
}
