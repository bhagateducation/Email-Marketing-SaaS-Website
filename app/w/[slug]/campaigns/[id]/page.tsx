import Link from "next/link";
import { EmailEditor } from "@/components/email-editor";
import { emailDocument, previewHtml } from "@/lib/mail";
import { uploadEmailImage } from "@/app/actions/email";
import { zoneOffsetSql, hour12 } from "@/lib/pure";
import { ArrowLeft, CircleX, Clock, Eye, Mail as MailIcon, MailCheck, MousePointerClick, PenLine, UserMinus } from "lucide-react";
import { notFound } from "next/navigation";
import { wsPage } from "@/lib/auth";
import { layoutOverrides } from "@/lib/email-layouts";
import { one, q } from "@/lib/db";
import { campaignAudience, mergeVars } from "@/lib/domain";
import { fmtDate, personalize, toLocalInput } from "@/lib/pure";
import { Chart, Funnel } from "@/components/charts";
import { Area, Badge, Card, Field, PageHeader, Select, Stat, Table } from "@/components/ui";
import { ActionButton, ActionForm, EmailFrame } from "@/components/client";
import { sendControl } from "@/app/actions/sendcontrol";
import { saveCampaign } from "@/app/actions/email";

export const metadata = { title: "Campaign" };

export default async function Campaign({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await wsPage(slug, "campaigns.manage");
  const ws = ctx.ws, tz = ws.timezone;
  // Independent reads run side by side (each one is a round trip to the database).
  const [layouts, c] = await Promise.all([layoutOverrides(), one("SELECT * FROM campaigns WHERE id=? AND workspace_id=?", [Number(id) || 0, ws.id])]);
  if (!c) notFound();
  const draft = c.status === "draft";
  // Best time to send: the weekday and hour your students bought most in the last 90 days; schedule about an hour before it.
  const offset = zoneOffsetSql(tz, "created_at", new Date(Date.now() - 91 * 86400000), new Date());
  const [segments, { audience, sample, vars }, excluded, peak, st, unsub, problems, t0] = await Promise.all([
    q("SELECT id, name FROM segments WHERE workspace_id=? ORDER BY name", [ws.id]),
    (async () => {
      const { where, params: p } = await campaignAudience(ws.id, c.segment_id);
      const [aud, sample] = await Promise.all([
        one(`SELECT COUNT(*) n FROM leads l WHERE ${where}`, p),
        one(`SELECT l.* FROM leads l WHERE ${where} ORDER BY l.id DESC LIMIT 1`, p),
      ]);
      return { audience: Number(aud!.n), sample, vars: await mergeVars(ws, sample ?? { name: ctx.user.name, email: ctx.user.email }, {}) };
    })(),
    one("SELECT COUNT(*) n FROM leads l WHERE l.workspace_id=? AND (l.consent=0 OR l.unsubscribed_at IS NOT NULL OR l.bounced_at IS NOT NULL)", [ws.id]).then((r) => Number(r!.n)),
    one(`SELECT DAYOFWEEK(CONVERT_TZ(created_at, '+00:00', ${offset})) wd, HOUR(CONVERT_TZ(created_at, '+00:00', ${offset})) h, COUNT(*) n FROM inbound_events
    WHERE workspace_id=? AND source='appx' AND event='purchase' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY) GROUP BY wd, h ORDER BY n DESC LIMIT 1`, [ws.id]),
    one(
      `SELECT COUNT(*) total, SUM(status='sent') sent, SUM(status='queued' OR status='sending') queued, SUM(status='bounced') bounced, SUM(status='failed') failed, SUM(status='skipped') skipped,
            SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked FROM messages WHERE campaign_id=? AND workspace_id=?`, [c.id, ws.id]).then((r) => r!),
    one("SELECT COUNT(DISTINCT l.id) n FROM messages m JOIN leads l ON l.id=m.lead_id AND l.workspace_id=m.workspace_id WHERE m.campaign_id=? AND m.workspace_id=? AND l.unsubscribed_at >= m.sent_at", [c.id, ws.id]).then((r) => Number(r!.n)),
    draft ? [] : q("SELECT to_email, status, error FROM messages WHERE campaign_id=? AND workspace_id=? AND status IN ('bounced','failed','skipped') ORDER BY id DESC LIMIT 25", [c.id, ws.id]),
    // Results over time start at the first email that went out (none while nothing is sent: MIN over no rows is NULL).
    draft ? null : one("SELECT MIN(sent_at) t FROM messages WHERE campaign_id=? AND workspace_id=? AND status='sent'", [c.id, ws.id]).then((r) => (r?.t as Date | null) ?? null),
  ]);
  const bestTime = peak ? `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][Number(peak.wd) - 1]} around ${hour12(Number(peak.h) + 23)}` : "";
  const sent = Number(st.sent ?? 0), rate = (v: unknown) => (sent ? Math.round((Number(v ?? 0) / sent) * 1000) / 10 : 0);
  const canSend = ctx.can("campaigns.send");
  // Results over time: opens and clicks in each hour after the first email went out (first 48 hours), and students credited as enrolled by this campaign.
  const [hourly, enrolled] = t0 && sent > 0 ? await Promise.all([
    Promise.all((["opened_at", "clicked_at"] as const).map(async (col) => new Map((await q(`SELECT FLOOR(TIMESTAMPDIFF(MINUTE, ?, ${col}) / 60) h, COUNT(*) n FROM messages WHERE campaign_id=? AND workspace_id=? AND ${col} IS NOT NULL AND ${col} >= ? GROUP BY h HAVING h < 48`, [t0, c.id, ws.id, t0])).map((r) => [Number(r.h), Number(r.n)] as const)))),
    one("SELECT COUNT(DISTINCT lead_id) n FROM enrollments WHERE campaign_id=? AND workspace_id=? AND status='active'", [c.id, ws.id]).then((r) => Number(r?.n ?? 0)),
  ]) : [null, 0] as const;
  const lastHour = hourly ? Math.max(5, ...[...hourly[0].keys(), ...hourly[1].keys()]) : 0, hours = Array.from({ length: Math.min(47, lastHour) + 1 }, (_, h) => h);

  return (
    <>
      <Link href={`/${slug}/campaigns`} className="mb-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All campaigns</Link>
      <PageHeader icon={<MailIcon />} tone="pink" title={c.name} desc={c.status === "sent" ? `Sent ${fmtDate(c.sent_at, tz, true)}` : c.status === "scheduled" ? `Scheduled for ${fmtDate(c.scheduled_at, tz, true)}` : "Draft"}><Badge>{c.status}</Badge>
        {Number(st.failed ?? 0) > 0 && <ActionButton action={sendControl.bind(null, slug)} fields={{ op: "resend", key: `${c.id}-0` }} className="btn-primary btn-sm" confirm={`Send ${Number(st.failed).toLocaleString("en-IN")} failed emails again? Each is rebuilt from this campaign with today's course name and payment link. Bounced addresses are skipped.`}>Resend failed ({Number(st.failed).toLocaleString("en-IN")})</ActionButton>}</PageHeader>
      {!draft && (
        <div className="stagger mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat icon={<MailCheck />} tone="green" label="Delivered" value={sent.toLocaleString("en-IN")} sub={`of ${Number(st.total ?? 0).toLocaleString("en-IN")} emails`} />
          <Stat icon={<Clock />} tone="blue" label="In queue" value={Number(st.queued ?? 0).toLocaleString("en-IN")} />
          <Stat icon={<Eye />} tone="teal" label="Opened" value={Number(st.opened ?? 0).toLocaleString("en-IN")} sub={`${rate(st.opened)}% of delivered`} />
          <Stat icon={<MousePointerClick />} tone="orange" label="Clicked" value={Number(st.clicked ?? 0).toLocaleString("en-IN")} sub={`${rate(st.clicked)}% of delivered`} />
          <Stat icon={<UserMinus />} tone="gray" label="Unsubscribed" value={unsub.toLocaleString("en-IN")} sub={`${rate(unsub)}% of delivered`} />
          <Stat icon={<CircleX />} tone="red" label="Not delivered" value={(Number(st.bounced ?? 0) + Number(st.failed ?? 0) + Number(st.skipped ?? 0)).toLocaleString("en-IN")} sub={`${Number(st.bounced ?? 0)} bounced · ${Number(st.failed ?? 0)} failed · ${Number(st.skipped ?? 0)} skipped`} />
        </div>
      )}
      {hourly && (
        <div className="mb-3 grid gap-3 xl:grid-cols-[1.6fr_1fr]">
          <Card title="Opens and clicks after sending" icon={<Clock />} sub="Each hour after the first email went out" info={<p>How quickly students reacted. Most opens come in the first hours; a long tail means students read it later. Opens are approximate because some email apps block tracking images.</p>}>
            <Chart per="hour" labels={hours.map((h) => (h === 0 ? "0h" : `${h}h`))} series={[{ name: "Opened", color: "#10b981", values: hours.map((h) => hourly[0].get(h) ?? 0) }, { name: "Clicked", color: "#f59e0b", values: hours.map((h) => hourly[1].get(h) ?? 0) }]} />
          </Card>
          <Card title="Result of this campaign" icon={<MailCheck />} sub="Distinct emails, not repeat opens">
            <Funnel steps={[{ label: "Delivered", value: sent }, { label: "Opened", value: Number(st.opened ?? 0) }, { label: "Clicked", value: Number(st.clicked ?? 0) }, { label: "Enrolled after this campaign", value: enrolled, color: "#10b981", note: "credited to it" }]} />
          </Card>
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title={draft ? "Compose" : "Content"} icon={<PenLine />}>
          <ActionForm action={saveCampaign.bind(null, slug)} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <Field label="Campaign name" name="name" required defaultValue={c.name} disabled={!draft} maxLength={160} />
            <Select label="Audience" name="segment_id" blank="All leads who can be emailed" defaultValue={c.segment_id ?? ""} disabled={!draft} options={segments.map((s) => [s.id, s.name] as [number, string])}
              hint={`${audience.toLocaleString("en-IN")} recipients right now. ${excluded.toLocaleString("en-IN")} leads in this workspace are excluded for missing consent, unsubscribes or bounces. Save to refresh the count after changing the audience.`} />
            <Field label="Subject" name="subject" required defaultValue={c.subject} disabled={!draft} maxLength={190} />
            <EmailEditor name="html" defaultValue={c.html ?? ""} upload={uploadEmailImage.bind(null, slug)} color={ctx.brand.color} brand={{ name: ctx.ws.name, logo: ctx.brand.logo || ctx.brand.icon, phone: ctx.brand.phone, website: ctx.brand.website, tagline: ctx.brand.mail?.foot?.tagline || ctx.brand.tagline }} layouts={layouts} disabled={!draft} label="Email content"
              hint="Use Personal field for each student's name, batch and payment link. Scripts are removed; your branding and an unsubscribe link are added automatically." />
            {draft && (
              <>
                <div className="flex flex-wrap gap-2">
                  <button name="intent" value="save" className="btn" formNoValidate>Save draft</button>
                  <button name="intent" value="test" className="btn">Send test to me</button>
                  {canSend && <button name="intent" value="send" className="btn-primary">Send now to {audience.toLocaleString("en-IN")}</button>}
                </div>
                {canSend && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
                    <Field label={`Or schedule (${tz})`} name="scheduled_at" type="datetime-local" min={toLocalInput(new Date(), tz)} wrap="flex-1 min-w-[190px]" />
                    <button name="intent" value="schedule" className="btn">Schedule</button>
                    {bestTime && <p className="w-full rounded-lg bg-sky-50 px-2.5 py-1.5 text-[12px] text-sky-900">Best time to send: <b>{bestTime}</b>, an hour before your students usually buy (last 90 days).</p>}
                  </div>
                )}
                <p className="hint">Daily quota and sending hours from Email settings apply. Larger campaigns continue automatically over the allowed days.{!canSend && " Your role can prepare campaigns but not send them."}</p>
              </>
            )}
            {c.status === "scheduled" && canSend && <button name="intent" value="cancel" className="btn-danger">Cancel schedule</button>}
          </ActionForm>
        </Card>
        <div className="space-y-3">
          <Card title="Preview" icon={<Eye />}>
            <p className="mb-2 text-[11.5px] text-mute">Shown as {sample ? `${sample.name || sample.email} would` : "you would"} see it. Reflects the last saved version.</p>
            <div className="rounded-lg border border-line">
              <div className="border-b border-line bg-gray-50 px-3 py-2 text-[12.5px]"><span className="text-mute">Subject: </span><b className="break-words text-ink">{personalize(c.subject || "(no subject)", vars, false)}</b></div>
              {/* Content was sanitised on save; personalize() escapes merged values. */}
              <EmailFrame html={emailDocument(previewHtml(personalize(c.html ?? "", vars), ws))} />
              <div className="border-t border-line px-3 py-2 text-[11px] text-mute">You are receiving this because you asked {ws.name} for information. Unsubscribe</div>
            </div>
          </Card>
          {problems.length > 0 && (
            <Card title="Not delivered" icon={<CircleX />} pad={false} sub="Latest 25">
              <Table head={["Recipient", "Result", "Reason"]}>
                {problems.map((m, i) => <tr key={i}><td className="max-w-[180px] truncate" title={m.to_email}>{m.to_email}</td><td><Badge>{m.status}</Badge></td><td className="max-w-[260px] truncate" title={m.error}>{m.error}</td></tr>)}
              </Table>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
