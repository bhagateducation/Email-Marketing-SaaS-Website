import { headers } from "next/headers";
import { adminCtx, ipFrom } from "@/lib/auth";
import { Activity as ActivityIcon } from "@/components/ico";
import { one, pj, q, type Row } from "@/lib/db";
import { providerName } from "@/lib/billing";
import { smtpConfigured } from "@/lib/mail";
import { fmtDate } from "@/lib/pure";
import { Badge, Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "System" };

export default async function System() {
  await adminCtx("audit.view");
  const j = (await one("SELECT SUM(status='pending') pending, SUM(status='running') running, SUM(status='failed') failed, SUM(status='done' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) done24, MIN(IF(status='pending', run_at, NULL)) oldest FROM jobs"))!;
  const m = (await one("SELECT SUM(status='sent') sent, SUM(status='queued') queued, SUM(status='failed') failed, SUM(status='bounced') bounced FROM messages WHERE created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)"))!;
  const tick = await one("SELECT reset_at FROM rate_limits WHERE k='periodic'");
  // Failed subscription checks in the last day, newest first, one line per client.
  const subRows = await q("SELECT e.workspace_id, w.name, e.created_at at, e.detail FROM subscription_events e LEFT JOIN workspaces w ON w.id=e.workspace_id WHERE e.type='reconcile.failed' AND e.created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) ORDER BY e.id DESC LIMIT 200");
  const subFails = [...new Map(subRows.map((r) => [r.workspace_id, { ...(r as Row), n: subRows.filter((x) => x.workspace_id === r.workspace_id).length, last: String(pj<{ error?: string }>(r.detail, {}).error ?? "") }])).values()].slice(0, 20) as Row[];
  const failed = await q("SELECT j.*, w.name ws FROM jobs j LEFT JOIN workspaces w ON w.id=j.workspace_id WHERE j.status='failed' ORDER BY j.id DESC LIMIT 50");
  const lastTick = tick ? new Date(+new Date(tick.reset_at) - 55000) : null;
  const stale = !lastTick || Date.now() - +lastTick > 5 * 60000;
  // What the host's proxy sends about the visitor, so IP_FROM (login rate limits) can be set to the header the proxy controls.
  const h = await headers(), ipHeads = ["x-forwarded-for", "x-real-ip", "cf-connecting-ip", "forwarded", "x-client-ip"].map((k) => [k, h.get(k) ?? "—"] as const);
  return (
    <>
      <PageHeader icon={<ActivityIcon />} tone="teal" title="System health" desc="Background jobs, email delivery and integrations." />
      <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Job runner" value={stale ? "Stalled" : "Running"} sub={`Last scan ${lastTick ? fmtDate(lastTick, "Asia/Kolkata", true) : "never"}`} tone={stale ? "orange" : "green"} />
        <Stat label="Jobs waiting" value={Number(j.pending ?? 0)} sub={j.oldest ? `Oldest due ${fmtDate(j.oldest, "Asia/Kolkata", true)}` : "None due"} />
        <Stat label="Emails in 24h" value={Number(m.sent ?? 0)} sub={`${m.queued ?? 0} queued · ${m.bounced ?? 0} bounced · ${m.failed ?? 0} failed`} />
        <Stat label="Failed jobs" value={Number(j.failed ?? 0)} sub={`${j.done24 ?? 0} completed in 24h`} />
      </div>
      <Card title="Visitor IP check (login rate limits)" className="mb-3" info={<ul><li>Login, sign-up and form limits count tries per visitor IP. Only a header that the hosting proxy sets itself can be trusted; anything else a visitor can fake.</li><li>Open this page from two different networks (Wi-Fi and phone data). The header that shows your real IP each time is the one to use.</li><li>Set the server variable <b>IP_FROM</b> to <b>last</b>, <b>real</b> or <b>cf</b> to match, then restart. Now: <b>{process.env.IP_FROM || "real"}</b>.</li></ul>}>
        <div className="grid gap-1 text-[12.5px] sm:grid-cols-[180px_minmax(0,1fr)]">
          {ipHeads.map(([k, v]) => <div key={k} className="contents"><span className="text-mute">{k}</span><code className="break-all text-ink">{v}</code></div>)}
          {(["first", "last", "real", "cf"] as const).map((m) => <div key={m} className="contents"><span className="text-mute">IP_FROM={m}{m === (process.env.IP_FROM || "real") ? " (in use)" : ""}</span><code className="break-all text-ink">{ipFrom(h, m)}</code></div>)}
        </div>
      </Card>
      {subFails.length > 0 && (
        <Card title={`Subscription checks failing (${subFails.length} client${subFails.length > 1 ? "s" : ""}, last 24 h)`} className="mb-3" info="The daily check that asks Razorpay for each client's subscription failed. The client keeps its current status until a check succeeds; it is tried again on every sweep.">
          <ul className="divide-y divide-line text-[12.5px]">{subFails.map((f) => <li key={f.workspace_id} className="py-1.5"><b className="text-ink">{f.name ?? `Client ${f.workspace_id}`}</b> · {Number(f.n)}× · last {fmtDate(f.at, "Asia/Kolkata", true)}<div className="break-all text-mute">{String(f.last ?? "").slice(0, 300)}</div></li>)}</ul>
        </Card>
      )}
      <Card title="Integrations" className="mb-3">
        <div className="flex flex-wrap gap-2 text-[12.5px]">
          <span>Payments: <Badge tone={providerName() === "razorpay" ? "green" : "orange"}>{{ razorpay: "Razorpay connected", sandbox: "sandbox (test only)", none: "off: add Razorpay keys" }[providerName()]}</Badge></span>
          <span>Email: <Badge tone={smtpConfigured() ? "green" : "orange"}>{smtpConfigured() ? "SMTP connected" : "simulated"}</Badge></span>
          <span>Cron backstop: <Badge tone={process.env.CRON_SECRET ? "green" : "red"}>{process.env.CRON_SECRET ? "secret set" : "CRON_SECRET missing"}</Badge></span>
        </div>
      </Card>
      <Card title="Failed jobs across all clients" pad={false}>
        {failed.length === 0 ? <Empty title="No failed jobs" /> : (
          <Table head={["Job", "Client", "Attempts", "Error", "Created"]}>
            {failed.map((f) => <tr key={f.id}><td className="font-mono text-[11.5px]">{f.type}</td><td className="max-w-[160px] break-words">{f.ws ?? "—"}</td><td>{f.attempts}</td><td className="max-w-[360px] break-words" title={f.last_error}>{f.last_error}</td><td className="whitespace-nowrap">{fmtDate(f.created_at, "Asia/Kolkata", true)}</td></tr>)}
          </Table>
        )}
      </Card>
    </>
  );
}
