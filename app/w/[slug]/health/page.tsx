import Link from "next/link";
import type { ReactNode } from "react";
import { Activity, CircleCheck, Cog, HeartPulse, Hourglass, Mail, MessageCircle, Send, ShoppingCart, Server, TriangleAlert, OctagonAlert } from "lucide-react";
import { wsPage } from "@/lib/auth";
import { loadHealth } from "@/lib/health-db";
import { cardStatus, summarize, type Health } from "@/lib/health";
import { AutoRefresh } from "@/components/client";
import { cx, PageHeader } from "@/components/ui";

export const metadata = { title: "Health" };

const COLOR: Record<Health, string> = { ok: "var(--ok)", warn: "var(--warn)", down: "var(--bad)", waiting: "var(--mute, #94a3b8)" };
const WORD: Record<Health, string> = { ok: "OK", warn: "WARNING", down: "DOWN", waiting: "WAITING" };
const TONE: Record<Health, string> = { ok: "tone-green", warn: "tone-amber", down: "tone-red", waiting: "tone-gray" };
const ICON: Record<string, ReactNode> = { appx: <Activity />, email: <Mail />, "wa-out": <Send />, "wa-in": <MessageCircle />, purchases: <ShoppingCart />, worker: <Cog />, system: <Server /> };
const Dot = ({ s }: { s: Health }) => <span aria-hidden className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ background: COLOR[s] }} />;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default async function HealthPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "settings.manage");
  const now = new Date(), tz = ctx.ws.timezone || "Asia/Kolkata";
  const cards = await loadHealth(ctx.ws, now);
  const all = summarize(cards.flatMap((c) => c.lines.map((l) => l.status)));
  const noData = cards[0].lines.slice(0, -1).every((l) => l.status === "waiting");
  const at = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).format(now).replace(/\b(am|pm)\b/, (x) => x.toUpperCase());
  const head = all.down ? plural(all.down, "check") + " down" : all.warn ? plural(all.warn, "warning") : noData ? "Waiting for the first webhooks" : "All systems normal";
  const BannerIcon = all.down ? OctagonAlert : all.warn ? TriangleAlert : noData ? Hourglass : CircleCheck;
  return (
    <>
      <AutoRefresh minutes={1} />
      <PageHeader title="System Health" desc={`Live status · auto-refresh 60s · ${at}`} icon={<HeartPulse />} />
      <section role="status" className="card mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-4 px-5 py-4" style={{ borderLeftColor: COLOR[all.overall === "waiting" ? "waiting" : all.overall] }}>
        <BannerIcon className="h-5 w-5 shrink-0" style={{ color: COLOR[all.overall] }} aria-hidden />
        <span className="text-xl font-extrabold tracking-[-.01em]">{head}</span>
        <span className="text-sm text-mute">{all.down} down · {plural(all.warn, "warning")} · {all.ok} ok{all.waiting ? ` · ${all.waiting} waiting` : ""}</span>
      </section>
      <div className="grid gap-3.5 lg:grid-cols-2">
        {cards.map((c) => {
          const s = cardStatus(c.lines.map((l) => l.status));
          return (
            <section key={c.key} className="card min-w-0">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3 max-[479px]:px-3.5">
                <h2 className="flex min-w-0 items-center gap-2 text-base font-extrabold"><span className="flex shrink-0 text-brand [&>svg]:h-[17px] [&>svg]:w-[17px]">{ICON[c.key]}</span><span className="truncate">{c.title}</span></h2>
                <span className={cx("chip shrink-0", TONE[s])}>{WORD[s]}</span>
              </div>
              <ul className="divide-y divide-line px-5 max-[479px]:px-3.5">
                {c.lines.map((l) => (
                  <li key={l.label} className="flex items-start gap-2.5 py-2.5">
                    <Dot s={l.status} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-ink">{l.label}</div>
                      <div className="text-xs text-mute">{l.sub}</div>
                    </div>
                    <div className="shrink-0 text-right text-sm font-semibold tabular-nums text-ink">{l.value}</div>
                  </li>
                ))}
              </ul>
              {c.note && <p className="border-t border-line px-5 py-2.5 text-xs text-mute max-[479px]:px-3.5">{c.note}</p>}
              {c.key === "appx" && noData && (
                <p className="border-t border-line px-5 py-2.5 text-xs text-mute max-[479px]:px-3.5">
                  No Appx webhooks have arrived yet, so nothing can be down.{" "}
                  <Link href={`/${slug}/integrations/appx`} className="font-semibold text-brand">Set up Appx webhooks</Link>
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
