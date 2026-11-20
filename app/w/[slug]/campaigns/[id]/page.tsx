import Link from "next/link";
import { EmailToolbar } from "@/components/email-toolbar";
import { emailDocument, previewHtml } from "@/lib/mail";
import { uploadEmailImage } from "@/app/actions/email";
import { zoneOffset, hour12 } from "@/lib/pure";
import { Mail as MailIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { isUnlimited, limitsFor, usageFor } from "@/lib/billing";
import { campaignAudience, mergeVars } from "@/lib/domain";
import { fmtDate, personalize, toLocalInput } from "@/lib/pure";
import { Area, Badge, Card, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionForm, EmailFrame } from "@/components/client";
import { saveCampaign } from "@/app/actions/email";

export const metadata = { title: "Campaign" };

export default async function Campaign({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "campaigns.manage");
  const ws = ctx.ws, tz = ws.timezone;
  const c = await one("SELECT * FROM campaigns WHERE id=? AND workspace_id=?", [Number(id) || 0, ws.id]);
  if (!c) notFound();
  const draft = c.status === "draft";
  const segments = await q("SELECT id, name FROM segments WHERE workspace_id=? ORDER BY name", [ws.id]);
  const { where, params: p } = await campaignAudience(ws.id, c.segment_id);
  const audience = Number((await one(`SELECT COUNT(*) n FROM leads l WHERE ${where}`, p))!.n);
  const excluded = Number((await one("SELECT COUNT(*) n FROM leads l WHERE l.workspace_id=? AND (l.consent=0 OR l.unsubscribed_at IS NOT NULL OR l.bounced_at IS NOT NULL)", [ws.id]))!.n);
  const [lim, use] = [await limitsFor(ws.id), await usageFor(ws.id)];
  // Best time to send: the weekday and hour your students bought most in the last 90 days; schedule about an hour before it.
  const peak = await one(`SELECT DAYOFWEEK(CONVERT_TZ(created_at, '+00:00', ?)) wd, HOUR(CONVERT_TZ(created_at, '+00:00', ?)) h, COUNT(*) n FROM inbound_events
    WHERE workspace_id=? AND source='appx' AND event='purchase' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY) GROUP BY wd, h ORDER BY n DESC LIMIT 1`, [zoneOffset(tz), zoneOffset(tz), ws.id]);
  const bestTime = peak ? `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][Number(peak.wd) - 1]} around ${hour12(Number(peak.h) + 23)}` : "";
  const sample = await one(`SELECT l.* FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT 1`, p);
  const vars = await mergeVars(ws, sample ?? { name: ctx.user.name, email: ctx.user.email }, {});
  const st = (await one(
    `SELECT COUNT(*) total, SUM(status='sent') sent, SUM(status='queued' OR status='sending') queued, SUM(status='bounced') bounced, SUM(status='failed') failed, SUM(status='skipped') skipped,
            SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked FROM messages WHERE campaign_id=? AND workspace_id=?`, [c.id, ws.id]))!;
  const unsub = Number((await one("SELECT COUNT(*) n FROM messages m JOIN leads l ON l.id=m.lead_id WHERE m.campaign_id=? AND l.unsubscribed_at >= m.sent_at", [c.id]))!.n);
  const problems = draft ? [] : await q("SELECT to_email, status, error FROM messages WHERE campaign_id=? AND workspace_id=? AND status IN ('bounced','failed','skipped') ORDER BY id DESC LIMIT 25", [c.id, ws.id]);
  const canSend = ctx.can("campaigns.send");

  return (
    <>
      <Link href={`/w/${slug}/campaigns`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All campaigns</Link>
      <PageHeader icon={<MailIcon />} tone="pink" title={c.name} desc={c.status === "sent" ? `Sent ${fmtDate(c.sent_at, tz, true)}` : c.status === "scheduled" ? `Scheduled for ${fmtDate(c.scheduled_at, tz, true)}` : "Draft"}><Badge>{c.status}</Badge></PageHeader>
      {!draft && (
        <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
          <Stat label="Delivered to server" value={Number(st.sent ?? 0)} />
          <Stat label="In queue" value={Number(st.queued ?? 0)} />
          <Stat label="Opened" value={Number(st.opened ?? 0)} />
          <Stat label="Clicked" value={Number(st.clicked ?? 0)} />
          <Stat label="Bounced" value={Number(st.bounced ?? 0)} />
          <Stat label="Unsubscribed" value={unsub} />
          <Stat label="Failed / skipped" value={Number(st.failed ?? 0) + Number(st.skipped ?? 0)} />
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={draft ? "Compose" : "Content"}>
          <ActionForm action={saveCampaign.bind(null, slug)} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <Field label="Campaign name" name="name" defaultValue={c.name} disabled={!draft} maxLength={160} />
            <Select label="Audience" name="segment_id" blank="All leads who can be emailed" defaultValue={c.segment_id ?? ""} disabled={!draft} options={segments.map((s) => [s.id, s.name] as [number, string])}
              hint={`${audience.toLocaleString("en-IN")} recipients right now. ${excluded} leads in this workspace are excluded for missing consent, unsubscribes or bounces. Save to refresh the count after changing the audience.`} />
            <Field label="Subject" name="subject" defaultValue={c.subject} disabled={!draft} maxLength={190} />
            <div data-email-editor>{draft && <EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={ctx.brand.color} />}
            <Area label="Content (HTML + CSS)" name="html" defaultValue={c.html ?? ""} rows={11} disabled={!draft} className="font-mono text-[12px]" hint="Full HTML and CSS: <style> blocks, tables and inline styles all work. Use {{first_name|there}}, {{course|our courses}}, {{institute}}. Scripts are removed; your branding and an unsubscribe link are added automatically." />
            </div>
            {draft && (
              <>
                <div className="flex flex-wrap gap-2">
                  <button name="intent" value="save" className="btn">Save draft</button>
                  <button name="intent" value="test" className="btn">Send test to me</button>
                  {canSend && <button name="intent" value="send" className="btn-primary">Send now to {audience.toLocaleString("en-IN")}</button>}
                </div>
                {canSend && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
                    <Field label={`Or schedule (${tz})`} name="scheduled_at" type="datetime-local" min={toLocalInput(new Date(), tz)} wrap="flex-1 min-w-[190px]" />
                    <button name="intent" value="schedule" className="btn">Schedule</button>
                    {bestTime && <p className="w-full rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[12px] text-indigo-900">Best time to send: <b>{bestTime}</b>, an hour before your students usually buy (last 90 days).</p>}
                  </div>
                )}
                <p className="hint">{isUnlimited(lim.sends) ? "Unlimited sends this month." : `${Math.max(0, lim.sends - use.sends).toLocaleString("en-IN")} of ${lim.sends.toLocaleString("en-IN")} sends left this month.`}{!canSend && " Your role can prepare campaigns but not send them."}</p>
              </>
            )}
            {c.status === "scheduled" && canSend && <button name="intent" value="cancel" className="btn-danger">Cancel schedule</button>}
          </ActionForm>
        </Card>
        <div className="space-y-3">
          <Card title="Preview">
            <p className="mb-2 text-[11.5px] text-mute">Shown as {sample ? `${sample.name || sample.email} would` : "you would"} see it. Reflects the last saved version.</p>
            <div className="rounded-lg border border-line">
              <div className="border-b border-line bg-gray-50 px-3 py-2 text-[12.5px]"><span className="text-mute">Subject: </span><b className="break-words text-ink">{personalize(c.subject || "(no subject)", vars, false)}</b></div>
              {/* Content was sanitised on save; personalize() escapes merged values. */}
              <EmailFrame html={emailDocument(previewHtml(personalize(c.html ?? "", vars), ws))} />
              <div className="border-t border-line px-3 py-2 text-[11px] text-mute">You are receiving this because you asked {ws.name} for information. Unsubscribe</div>
            </div>
          </Card>
          {problems.length > 0 && (
            <Card title="Not delivered" pad={false}>
              <Table head={["Recipient", "Result", "Reason"]}>
                {problems.map((m, i) => <tr key={i}><td className="max-w-[180px] truncate">{m.to_email}</td><td><Badge>{m.status}</Badge></td><td className="max-w-[260px] truncate" title={m.error}>{m.error}</td></tr>)}
              </Table>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
