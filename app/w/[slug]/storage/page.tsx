import { Suspense } from "react";
import Link from "@/components/panel-link";
import { HardDrive, Image as ImageIcon, Database, Trash2, Eraser, CalendarRange, Download, Timer, Cloud } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { limitsFor, isUnlimited } from "@/lib/billing";
import { fmtBytes, fmtMb, storageOf, storageOverride, usedMb } from "@/lib/storage";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, Meter, PageHeader, Stat, Table } from "@/components/ui";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { archiveYearCloud, cleanData, deleteFile, deleteYearData, saveRetentionPolicy } from "@/app/actions/storage";
import { r2Ready } from "@/lib/r2";
import { cloudArchives, type CloudArchive } from "@/lib/cloud-archive";
import { RETENTION_DAYS, retentionOf, yearCounts } from "@/lib/retention";

export const metadata = { title: "Storage" };

export default async function Storage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const id = ctx.ws.id;
  const [use, lim, own] = await Promise.all([storageOf(id), limitsFor(id), storageOverride(id)]);
  const used = usedMb(use), max = lim.storage, unl = isUnlimited(max);
  const pct = unl || !max ? 0 : Math.round((used / max) * 100);
  const parts = Object.entries(use.parts).filter(([, b]) => b > 0).sort((a, b) => b[1] - a[1]);
  const total = use.files + use.data || 1;
  return (
    <>
      <PageHeader icon={<HardDrive />} tone="slate" title="Storage" desc={unl ? "Unlimited storage on your plan" : `${fmtMb(used)} of ${fmtMb(max)} used`}
        info={<><p>Storage counts the images you upload plus everything saved in your panel: students, emails sent, app events, pages and campaigns.</p><ul><li>Uploaded files are counted exactly; saved data is a close estimate, updated every 10 minutes.</li><li>When storage is full, new uploads and new records are blocked. Nothing is ever deleted for you.</li></ul></>} />

      <div className="metric-grid mb-3">
        <Stat icon={<HardDrive />} tone="blue" label="Used" value={fmtMb(used)} sub={unl ? "No limit" : `${pct}% of ${fmtMb(max)}`} />
        <Stat href={`/${slug}/billing`} icon={<HardDrive />} tone="green" label="Your storage" value={fmtMb(max)} sub={own != null ? "Set for you by our team" : "From your plan"} />
        <Stat icon={<ImageIcon />} tone="pink" label="Uploaded files" value={fmtBytes(use.files)} sub={`${use.fileCount.toLocaleString("en-IN")} files`} />
        <Stat icon={<Database />} tone="purple" label="Saved data" value={fmtBytes(use.data)} sub="Students, emails, events" />
      </div>

      <div className="grid min-w-0 items-start gap-2.5 lg:grid-cols-3">
        <Card title="Storage used" icon={<HardDrive />} info={<p>Uploaded files plus saved data against your storage limit, split by what takes the space. At 80% you see a warning; at 100% new uploads and new records are blocked until you free space or upgrade.</p>}>
          <Meter mb label="Storage" used={used} limit={max} sub={unl ? "Unlimited on your plan" : pct >= 100 ? "Full: uploads and new records are blocked." : pct >= 80 ? "Almost full." : "Plenty of room."} />
          {!unl && pct >= 80 && <Link href={`/${slug}/billing`} className="btn-primary btn-sm mt-3">Upgrade for more storage</Link>}
          <ul className="mt-4 space-y-2 text-[12.5px]">
            {parts.length === 0 ? <li className="text-mute">Nothing stored yet.</li> : parts.map(([k, b]) => (
              <li key={k}>
                <div className="flex justify-between gap-2"><span className="font-medium text-ink">{k}</span><span className="tabular-nums text-mute">{fmtBytes(b)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, Math.round((b / total) * 100))}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>

        <Suspense fallback={<Card title="Uploaded files"><p role="status" className="text-sm text-mute">Loading files…</p></Card>}>
          <UploadedFiles id={id} slug={slug} tz={ctx.ws.timezone} />
        </Suspense>
      </div>
      <Suspense fallback={<Card title="Free up space" className="mt-3"><p role="status" className="text-sm text-mute">Loading log counts…</p></Card>}>
        <Cleanup id={id} slug={slug} />
      </Suspense>
      <Suspense fallback={<Card title="Data by year" className="mt-3"><p role="status" className="text-sm text-mute">Loading archive…</p></Card>}>
        <ArchiveSettings id={id} slug={slug} />
      </Suspense>
    </>
  );
}

const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-IN");

async function UploadedFiles({ id, slug, tz }: { id: number; slug: string; tz: string }) {
  const files = await q("SELECT hash, mime, IF(in_r2=1, bytes, LENGTH(data)) size, in_r2, created_at FROM assets WHERE workspace_id=? ORDER BY size DESC LIMIT 60", [id]);
  const del = deleteFile.bind(null, slug);
  return <Card title="Uploaded files" icon={<ImageIcon />} pad={false} className="lg:col-span-2" sub="Largest first · delete files you no longer use to free space" info={<p>Every image and file uploaded to this workspace, largest first. Deleting one frees its space at once, but emails and pages that still use it will show a broken image.</p>}>
          {files.length === 0 ? <Empty title="No uploaded files" desc="Logos and images you upload for emails and pages show here." /> : (
            <Table head={["File", "Type", "Size", "Uploaded", ""]}>
              {files.map((f) => (
                <tr key={f.hash}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td><a href={`/a/${f.hash}`} target="_blank" rel="noreferrer" className="flex items-center gap-2"><img src={`/a/${f.hash}`} alt="" loading="lazy" className="h-9 w-9 rounded-md bg-gray-100 object-cover ring-1 ring-line" /><span className="text-[11.5px] text-mute">{String(f.hash).slice(0, 10)}…</span></a></td>
                  <td><Badge>{String(f.mime).replace("image/", "").toUpperCase()}</Badge>{Number(f.in_r2) === 1 && <span className="ml-1"><Badge tone="blue">Cloud</Badge></span>}</td>
                  <td className="tabular-nums font-semibold text-ink">{fmtBytes(Number(f.size))}</td>
                  <td className="whitespace-nowrap">{fmtDate(f.created_at, tz)}</td>
                  <td><ActionButton action={del} fields={{ hash: String(f.hash) }} className="btn-danger btn-sm" confirm="Delete this file? Emails or pages using it will show no image." title="Delete file"><Trash2 className="h-3.5 w-3.5" /></ActionButton></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>;
}

async function Cleanup({ id, slug }: { id: number; slug: string }) {
  const counts = await one(`SELECT (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND html IS NOT NULL AND status IN ('sent','bounced','skipped')) bodies,
                (SELECT COUNT(*) FROM messages WHERE workspace_id=? AND status IN ('sent','failed','bounced','skipped')) emails,
                (SELECT COUNT(*) FROM inbound_events WHERE workspace_id=? AND status IN ('duplicate','rejected','ignored')) events,
                (SELECT COUNT(*) FROM imports WHERE workspace_id=?) imports`, [id, id, id, id]);
  const clean = cleanData.bind(null, slug);
  const CLEAN: [string, string, string, string][] = [
    ["bodies", "Saved email text", `${n(counts?.bodies)} sent emails still keep their full text`, "Removes the text and pictures of old emails. The email log, opens, clicks and reports stay as they are."],
    ["emails", "Email log", `${n(counts?.emails)} sent, failed, bounced or skipped emails`, "Deletes old emails from the log. Their opens, clicks and report numbers go too, and an old campaign could be sent again to the same students."],
    ["events", "Failed app events", `${n(counts?.events)} rejected, duplicate or ignored app calls`, "Deletes app calls that did not create any data. Your sales and signups are not touched."],
    ["imports", "Import history", `${n(counts?.imports)} past CSV imports`, "Deletes the record of old imports, including their list of invalid rows. Imported students stay."],
  ];
  return <Card title="Free up space" icon={<Eraser />} className="mt-3" sub="Clear old logs you no longer need. Items must be at least 30 days old." info={<p>These clear logs, never your students, courses, sales or pages. Each button shows what goes. Clearing cannot be undone, and the meter above updates within a minute.</p>} pad={false}>
        <ul className="divide-y divide-line/70">
          {CLEAN.map(([kind, title, count, desc]) => (
            <li key={kind} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-[220px] flex-1"><div className="text-[13px] font-semibold text-ink">{title}</div><div className="text-[12px] text-mute">{count}</div><p className="mt-0.5 text-[12px]">{desc}</p></div>
              <Modal title={`Clear ${title.toLowerCase()}`} className="btn-danger btn-sm" label={<><Trash2 className="h-3.5 w-3.5" />Clear</>} resetOnClose>
                <ActionForm action={clean} className="space-y-3">
                  <input type="hidden" name="kind" value={kind} />
                  <p className="text-copy">{desc} Clearing cannot be undone.</p>
                  <label className="block"><span className="label">Older than</span><select name="days" defaultValue="90" className="input" aria-label={`${title}: older than`}>{[30, 90, 180, 365].map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
                  <Submit className="btn-danger"><Trash2 className="h-3.5 w-3.5" />Confirm clear</Submit>
                </ActionForm>
              </Modal>
            </li>
          ))}
        </ul>
      </Card>;
}

async function ArchiveSettings({ id, slug }: { id: number; slug: string }) {
  const ready = r2Ready();
  const [years, keep, cloud] = await Promise.all([yearCounts(id), retentionOf(id), ready ? cloudArchives(id).catch(() => null) : Promise.resolve(null)]);
  const thisYear = new Date().getUTCFullYear(), base = `/${slug}/storage/archive`, saveCloud = archiveYearCloud.bind(null, slug);
  const inCloud = (kind: CloudArchive["kind"], year: number) => cloud?.find((c) => c.kind === kind && c.year === year);
  const age = (d: number) => (d === 0 ? "Keep for ever" : d % 365 === 0 ? `After ${d / 365} year${d > 365 ? "s" : ""}` : `After ${d} days`);
  return <div className="mt-3 grid min-w-0 items-start gap-2.5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Data by year" icon={<CalendarRange />} pad={false} sub={ready ? "Save a year to cloud storage (or download it), then delete it here to free space" : "Download a year to keep it on your computer, then delete it here to free space"}
          info={<ul><li>How many emails and app events each year holds (calendar years, UTC).</li><li><b>Download</b> saves that year as a CSV file you can open in Excel. The email file has the log (who, subject, status, opens, clicks) without the email text.</li><li><b>Delete</b> is for past years only and cannot be undone. Deleting app events also removes that year from Analytics; students, courses and enrollments are never deleted here.</li></ul>}>
          {years.length === 0 ? <Empty title="No emails or app events yet" /> : (
            <ul className="divide-y divide-line/70">
              {years.map((y) => (
                <li key={y.year} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                  <span className="flex min-w-[150px] flex-1 items-baseline gap-3">
                    <b className="text-[14px] text-ink tabular-nums">{y.year}</b>
                    <span className="text-[12px] text-mute">{n(y.emails)} emails · {n(y.events)} app events{y.year === thisYear && " · this year"}</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {y.emails > 0 && <a className="btn btn-sm" href={`${base}?kind=emails&year=${y.year}`} download aria-label={`Download ${y.year} emails as CSV`}><Download className="h-3.5 w-3.5" />Emails</a>}
                    {y.events > 0 && <a className="btn btn-sm" href={`${base}?kind=events&year=${y.year}`} download aria-label={`Download ${y.year} app events as CSV`}><Download className="h-3.5 w-3.5" />Events</a>}
                    {ready && y.year < thisYear && (["emails", "events"] as const).filter((k) => (k === "emails" ? y.emails : y.events) > 0).map((k) => {
                      const c = inCloud(k, y.year);
                      return c
                        ? <a key={k} className="btn btn-sm" href={`/${slug}/storage/cloud?kind=${k}&year=${y.year}`} download title={`Saved in cloud storage (${fmtBytes(c.size)}). Click to download.`}><Cloud className="h-3.5 w-3.5" />{k === "emails" ? "Emails" : "Events"} · {fmtBytes(c.size)}</a>
                        : <ActionButton key={k} action={saveCloud} fields={{ kind: k, year: String(y.year) }} className="btn btn-sm" title={`Save ${y.year} ${k === "emails" ? "email log" : "app events"} to cloud storage`}><Cloud className="h-3.5 w-3.5" />Save {k === "emails" ? "emails" : "events"} to cloud</ActionButton>;
                    })}
                    {y.year < thisYear && (
                      <Modal label={<><Trash2 className="h-3.5 w-3.5" />Delete</>} title={`Delete data from ${y.year}`} className="btn-danger btn-sm">
                        <ActionForm action={deleteYearData.bind(null, slug)} className="space-y-3">
                          <input type="hidden" name="year" value={y.year} />
                          <label className="block"><span className="label">What to delete</span>
                            <select name="kind" className="input" defaultValue={y.emails ? "emails" : "events"}>
                              {y.emails > 0 && <option value="emails">Email log: {n(y.emails)} emails</option>}
                              {y.events > 0 && <option value="events">App events: {n(y.events)} events (Analytics for {y.year} goes too)</option>}
                            </select>
                          </label>
                          <p className="rounded-xl bg-amber-50 p-2.5 text-[12px] text-amber-900">{ready ? "A year is deleted only after it is saved to cloud storage (the Cloud button). This cannot be undone." : "Download the year first if you may need it. This cannot be undone."}</p>
                          {ready && <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="nocopy" value="1" />I already downloaded it, delete without a cloud copy</label>}
                          <label className="block"><span className="label">Type {y.year} to confirm</span><input name="confirm" required inputMode="numeric" autoComplete="off" pattern={String(y.year)} className="input" /></label>
                          <Submit className="btn-danger w-full"><Trash2 className="h-3.5 w-3.5" />Delete permanently</Submit>
                        </ActionForm>
                      </Modal>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Automatic clean-up" icon={<Timer />} sub="Old logs clear themselves every night, so storage and speed stay steady"
          info={<ul><li>Runs once a night in small batches, so the panel never slows down.</li><li>Only logs are cleared. Students, courses, enrollments, sales, signups and pages are always kept.</li><li>Download a year under Data by year before it is cleared if you want a copy.</li></ul>}>
          <ActionForm action={saveRetentionPolicy.bind(null, slug)} className="space-y-3">
            {([["bodies", "Saved email text", "The text and pictures of sent emails. The log, opens and clicks stay."], ["emails", "Email log", "Whole email records, with their opens and clicks."], ["events", "Failed app events", "App calls that created nothing (duplicates, rejected, ignored)."]] as const).map(([k, l, h]) => (
              <label key={k} className="block"><span className="label">{l}</span>
                <select name={k} defaultValue={keep[k]} className="input">{RETENTION_DAYS.map((d) => <option key={d} value={d}>{age(d)}</option>)}</select>
                <span className="hint block">{h}</span>
              </label>
            ))}
            <Submit>Save clean-up</Submit>
          </ActionForm>
        </Card>
      </div>;
}
