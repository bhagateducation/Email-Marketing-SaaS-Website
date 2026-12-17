import Link from "@/components/panel-link";
import { BarChart3, Filter, ListChecks } from "lucide-react";
import { emailAudience } from "@/app/actions/email";
import { sendControl } from "@/app/actions/sendcontrol";
import { ActionButton } from "@/components/client";
import { Chart, Funnel } from "@/components/charts";
import { Card } from "@/components/ui";
import type { Advice } from "@/lib/email-advice";
import type { MailBucket } from "@/lib/reports";

const DOT: Record<Advice["tone"], string> = { red: "bg-red-600", orange: "bg-amber-500", green: "bg-emerald-600", blue: "bg-brand" };

/** The few things worth doing now, each with its one button. */
export function NextSteps({ slug, items, audience, retry }: { slug: string; items: Advice[]; audience?: string; retry: number }) {
  const cta = (a: Advice) => a.act === "retry" ? <ActionButton action={sendControl.bind(null, slug)} fields={{ op: "resend", key: "all" }} confirm={`Retry ${retry.toLocaleString("en-IN")} eligible emails?`}>Send again</ActionButton>
    : a.act === "draft" ? <ActionButton action={emailAudience.bind(null, slug)} fields={{ audience: audience ?? "" }} className="btn-primary btn-sm">Draft email</ActionButton>
    : a.act === "failed" ? <a href="#not-delivered" className="btn btn-sm">See them</a>
    : a.act === "settings" ? <Link href={`/${slug}/emails?tab=settings`} className="btn btn-sm">Change quota</Link>
    : a.act === "clicks" ? <Link href={`/${slug}/reports`} className="btn btn-sm">Compare emails</Link> : null;
  return (
    <Card title="What to do next" icon={<ListChecks />} pad={false}>
      {items.length === 0 ? <p className="px-4 py-6 text-center text-[12.5px] text-mute">Nothing needs you now. Emails are arriving and the queue fits today&apos;s quota.</p> : (
        <ul className="grid lg:grid-cols-2">
          {items.map((a) => (
            <li key={a.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/70 px-4 py-3 sm:flex-nowrap">
              <span className={`h-2.5 w-2.5 shrink-0 self-start rounded-full ${DOT[a.tone]} mt-1.5`} aria-hidden />
              <span className="min-w-0 flex-1 basis-[200px]"><b className="block text-[13px] text-ink">{a.title}</b><span className="block text-[12px] leading-snug text-copy">{a.detail}</span></span>
              <span className="shrink-0 max-sm:ml-5">{cta(a)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The chosen period as a picture: emails over time, and how many went from delivered to a sale. */
export function EmailCharts({ period, rows, hourly, total, bought }: { period: string; rows: MailBucket[]; hourly: boolean; total: { sent: number; failed: number; opened: number; clicked: number }; bought: number }) {
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card title={`Emails by ${hourly ? "hour" : "day"}`} icon={<BarChart3 />} sub={period} info={<ul><li>Each column is one {hourly ? "hour" : "day"}: green arrived, red did not.</li><li>The lines show how many of those emails were opened and clicked, also when that happened later.</li><li>Press a name under the chart to hide it. The chart then rescales, so small numbers are easy to read.</li></ul>}>
        <Chart kind="stacked" per={hourly ? "hour" : "day"} height={240} labels={rows.map((r) => r.label)} series={[
          { name: "Delivered", color: "#10b981", values: rows.map((r) => r.sent) }, { name: "Not delivered", color: "#ef4444", values: rows.map((r) => r.failed) },
          { name: "Opened", color: "#2f56d6", type: "line", values: rows.map((r) => r.opened) }, { name: "Clicked", color: "#f59e0b", type: "line", values: rows.map((r) => r.clicked) }]} />
      </Card>
      <Card title="From email to sale" icon={<Filter />} sub={period} info={<ul><li>Every step counts emails, not students.</li><li><b>Led to a sale</b>: the student clicked that email and paid within 7 days.</li><li>The biggest drop shows where to work: few opens = better subject; few clicks = clearer button; few sales = price or course page.</li></ul>}>
        <Funnel steps={[{ label: "Tried to send", value: total.sent + total.failed, color: "#64748b" }, { label: "Delivered", value: total.sent, color: "#10b981" }, { label: "Opened", value: total.opened, color: "#2f56d6" }, { label: "Clicked", value: total.clicked, color: "#f59e0b" }, { label: "Led to a sale", value: bought, color: "#7c3aed" }]} />
      </Card>
    </div>
  );
}
