import Link from "next/link";
import { HELP } from "@/components/help";
import { Tag as TagIcon } from "lucide-react";
import { Plus } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { money } from "@/lib/billing";
import { fmtDate, toLocalInput } from "@/lib/pure";
import { Badge, Card, Empty, Field, PageHeader, Restricted, Select, Table, Tabs, Upgrade } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit, SwitchToggle } from "@/components/client";
import { reviewScholarship, saveOffer, toggleOffer } from "@/app/actions/content";

export const metadata = { title: "Offers" };
const TYPES: [string, string][] = [["percent", "Percentage discount"], ["fixed", "Fixed amount off"], ["early_bird", "Early-bird (percentage, ends on a date)"], ["scholarship", "Scholarship (percentage, by application)"]];

export default async function Offers({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug);
  if (ctx.access === "free") return <Upgrade slug={slug} feature="Offers & scholarships" points={["Coupons, offers and scholarship tests"]} />;
  const canManage = ctx.can("offers.manage"), canReview = ctx.can("scholarships.review");
  if (!canManage && !canReview) return <Restricted what="offers" />;
  const tab = (await searchParams).tab === "scholarships" || !canManage ? "scholarships" : "offers";
  const id = ctx.ws.id, tz = ctx.ws.timezone, base = `/${slug}/offers`;
  // Independent reads, side by side.
  const [offers, apps, courses, pending] = await Promise.all([
    q("SELECT o.*, c.name course FROM offers o LEFT JOIN courses c ON c.id=o.course_id WHERE o.workspace_id=? ORDER BY o.status='active' DESC, o.id DESC", [id]),
    q("SELECT a.*, l.name, l.email, o.name offer, o.max_redemptions, o.claimed_count, u.name reviewer FROM scholarship_applications a JOIN leads l ON l.id=a.lead_id JOIN offers o ON o.id=a.offer_id LEFT JOIN users u ON u.id=a.reviewer_id WHERE a.workspace_id=? ORDER BY a.status='pending' DESC, a.id DESC LIMIT 200", [id]),
    q("SELECT id, name FROM courses WHERE workspace_id=? ORDER BY name", [id]).then((rows) => rows.map((c) => [c.id, c.name] as [number, string])),
    // Counted separately: the list above stops at 200 rows.
    q("SELECT COUNT(*) n FROM scholarship_applications WHERE workspace_id=? AND status='pending'", [id]).then((rows) => Number(rows[0]?.n ?? 0)),
  ]);

  const OfferForm = ({ o }: { o?: Row }) => (
    <ActionForm action={saveOffer.bind(null, slug)} reset={!o} className="grid gap-3 sm:grid-cols-2">
      {o && <input type="hidden" name="id" value={o.id} />}
      <Field label="Offer name" name="name" required defaultValue={o?.name} maxLength={160} wrap="sm:col-span-2" />
      <Select label="Type" name="type" defaultValue={o?.type ?? "percent"} options={TYPES} wrap="sm:col-span-2" />
      <Field label="Value" name="value" type="number" min={1} required defaultValue={o?.value} hint="Percent, or rupees for a fixed amount." />
      <Field label="Coupon code" name="code" defaultValue={o?.code ?? ""} maxLength={40} hint="Optional. Letters and numbers." />
      <Select label="Course" name="course_id" blank="Any course" defaultValue={o?.course_id ?? ""} options={courses} />
      <Field label="Redemption limit" name="max_redemptions" type="number" min={1} defaultValue={o?.max_redemptions ?? ""} hint="Empty means no limit." />
      <Field label={`Starts (${tz})`} name="starts_at" type="datetime-local" defaultValue={toLocalInput(o?.starts_at, tz)} />
      <Field label={`Ends (${tz})`} name="ends_at" type="datetime-local" defaultValue={toLocalInput(o?.ends_at, tz)} />
      <Field label="Eligibility" name="eligibility" defaultValue={o?.eligibility ?? ""} maxLength={250} wrap="sm:col-span-2" hint="Shown on the offer page, for example: Scored 85% or above in Class 12." />
      <div className="sm:col-span-2"><Submit>{o ? "Save offer" : "Create offer"}</Submit></div>
    </ActionForm>
  );

  return (
    <>
      <PageHeader info={HELP.offers} icon={<TagIcon />} tone="pink" title="Offers" desc="Student discounts and scholarships. These are separate from your subscription coupons.">
        {canManage && <Modal label={<><Plus className="h-3.5 w-3.5" />New offer</>} title="New offer" className="btn-primary" wide><OfferForm /></Modal>}
      </PageHeader>
      {canManage && <Tabs label="Offers" active={tab} items={[{ key: "offers", href: base, label: "Offers" }, { key: "scholarships", href: `${base}?tab=scholarships`, label: `Scholarship review (${pending})` }]} />}
      <Card title={tab === "offers" ? "All offers" : "Scholarship applications"} sub={tab === "offers" ? `${offers.length} ${offers.length === 1 ? "offer" : "offers"}` : `${pending} waiting for a decision`} pad={false}>
        {tab === "offers" ? (
          offers.length === 0 ? <Empty title="No offers yet" desc="Create an early-bird discount, a coupon or a scholarship, then link it to a landing page." /> : (
            <Table head={["Offer", "Discount", "Window", "Claimed", "Confirmed", "Status", ""]}>
              {offers.map((o) => (
                <tr key={o.id}>
                  <td className="max-w-[240px]"><span className="block truncate font-semibold text-ink" title={o.name}>{o.name}</span><span className="block truncate text-[11px] text-mute">{o.type.replace("_", " ")}{o.code ? ` · ${o.code}` : ""}{o.course ? ` · ${o.course}` : ""}</span></td>
                  <td className="whitespace-nowrap">{o.type === "fixed" ? money(o.value) : `${o.value}%`}</td>
                  <td className="whitespace-nowrap text-[12px]">{o.starts_at || o.ends_at ? `${o.starts_at ? fmtDate(o.starts_at, tz) : "now"} to ${o.ends_at ? fmtDate(o.ends_at, tz) : "open"}` : "Always"}</td>
                  <td className="whitespace-nowrap">{o.claimed_count}{o.max_redemptions ? ` / ${o.max_redemptions}` : ""}</td><td>{o.redeemed_count}</td><td><Badge>{o.status}</Badge></td>
                  <td><div className="flex justify-end gap-1.5">
                    {["active", "paused"].includes(o.status) && <SwitchToggle action={toggleOffer.bind(null, slug)} fields={{ id: o.id }} on={o.status === "active"} label={`${o.name}: ${o.status === "active" ? "on" : "paused"}`} />}
                    <Modal label="Edit" title="Edit offer" wide><OfferForm o={o} /></Modal>
                  </div></td>
                </tr>
              ))}
            </Table>
          )
        ) : apps.length === 0 ? <Empty title="No scholarship applications" desc="Applications from scholarship landing pages wait here for a decision."><Link href={`/${slug}/pages`} className="btn btn-sm">Landing pages</Link></Empty> : (
          <Table head={["Applicant", "Scholarship", "Statement", "Applied", "Decision"]}>
            {apps.map((a) => (
              <tr key={a.id}>
                <td className="max-w-[200px]"><Link href={`/${slug}/leads/${a.lead_id}`} className="block truncate font-semibold text-ink hover:text-brand" title={a.name || a.email}>{a.name || a.email}</Link><span className="block truncate text-[11px] text-mute" title={a.email}>{a.email}</span></td>
                <td className="max-w-[170px]"><span className="block truncate" title={a.offer}>{a.offer}</span><span className="text-[11px] text-mute">{a.claimed_count}{a.max_redemptions ? ` of ${a.max_redemptions}` : ""} places given</span></td>
                <td className="max-w-[320px]"><p className="line-clamp-3 break-words text-[12px]" title={a.statement}>{a.statement}</p></td>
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
