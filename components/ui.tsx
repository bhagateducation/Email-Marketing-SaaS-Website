import Link from "next/link";
import type { ComponentType, ReactNode, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { ChevronRight, Inbox, Lock, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { CountUp, DataTable, InfoTip, LinkSpinner, TabsNav, type Bulk } from "./client";
import { LabelIcon, toneOf } from "./icons";
import { fmtMb, sentence } from "@/lib/fmt";
import { Tick } from "@/components/tick";
import { FREE_LIMITS } from "@/lib/plan-limits";
import type { SortLink } from "@/lib/table-sort";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const PRODUCT = process.env.NEXT_PUBLIC_PRODUCT_NAME || "AdmitFlow";

/** The six badge tones: soft background with dark text of the same colour (`.tone-*` in globals.css, light and dark). */
export type Tone = "blue" | "green" | "amber" | "red" | "violet" | "gray";
// Older tone names still used by pages map onto the six.
const TONE_ALIAS: Record<string, Tone> = {
  orange: "amber", purple: "violet", pink: "violet", teal: "green", indigo: "blue", sky: "blue", emerald: "green", rose: "red", slate: "gray", meta: "blue", gads: "gray",
};
const toneKey = (t?: string): Tone => (t && (["blue", "green", "amber", "red", "violet", "gray"] as string[]).includes(t) ? (t as Tone) : (t && TONE_ALIAS[t]) || "gray");
/**
 * Status word -> badge tone. Lead stages each get their own tone so a list reads at a glance:
 *   new = blue · contacted = amber · demo = violet · qualified = gray (checked, not yet paid) · enrolled / paid = green · lost = red.
 * Everything else: done/ok = green, in progress = blue, waiting = amber, stopped/failed = red, neutral = gray.
 */
const STATUS_TONE: Record<string, Tone> = {
  // lead stages (distinct tones)
  new: "blue", contacted: "amber", demo: "violet", qualified: "gray", enrolled: "green", lost: "red",
  // done / ok
  active: "green", published: "green", sent: "green", paid: "green", confirmed: "green", approved: "green", completed: "green", done: "green", processed: "green", delivered: "green",
  // in progress
  trialing: "blue", scheduled: "blue", sending: "blue", running: "blue", claimed: "blue", invited: "blue", upcoming: "blue", queued: "blue", opened: "blue", clicked: "blue", waiting: "blue",
  // waiting on someone
  pending: "amber", paused: "amber", past_due: "amber",
  // stopped / failed
  expired: "red", suspended: "red", cancelled: "red", failed: "red", bounced: "red", rejected: "red", revoked: "red", refunded: "red", unsubscribed: "red", complained: "red",
  // neutral
  draft: "gray", skipped: "gray", ignored: "gray", duplicate: "gray", logged: "gray", archived: "gray", inactive: "gray",
};
export function Badge({ children, tone }: { children: ReactNode; tone?: Tone | (string & {}) }) {
  const t = tone ? toneKey(tone) : STATUS_TONE[String(children)] ?? "gray";
  const done = typeof children === "string" && STATUS_TONE[children] === "green";
  return <span className={cx("chip", `tone-${t}`)}>{done && <Tick className="h-3.5 w-3.5" />}{typeof children === "string" ? sentence(children) : children}</span>;
}


const ICON_TONE: Record<string, string> = {
  blue: "ico-royal", green: "ico-sky", purple: "ico-violet", orange: "ico-peri",
  pink: "ico-rose", teal: "ico-peri", red: "ico-rose", gray: "ico-slate",
  meta: "[--ico:#0866FF]", gads: "!bg-white !shadow-none ring-1 ring-gray-200",
};
// Stat/PageHeader use blue/green/... and Tile uses indigo/emerald/...; either name works in both, so an icon never loses its tile.
const grad = (tone: string, first: Record<string, string>, fallback: string) => first[tone] ?? ICON_TONE[tone] ?? TILE_TONE[tone] ?? fallback;

export function PageHeader({ title, desc, children, icon, tone = "blue", info }: { title: string; desc?: string; children?: ReactNode; icon?: ReactNode; tone?: string; info?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto">
        {icon && <span className={cx("flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] [&>svg]:h-5 [&>svg]:w-5", `tone-${toneKey(tone)}`)}>{icon}</span>}
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold leading-tight tracking-[-.02em] max-[479px]:text-[19px]">{title}{info && <InfoTip title={title}>{info}</InfoTip>}</h1>
          {desc && <p className="mt-0.5 line-clamp-2 text-sm font-medium text-mute">{desc}</p>}
        </div>
      </div>
      {children && <div className="ph-actions flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const TILE_TONE: Record<string, string> = {
  indigo: "ico-royal", emerald: "ico-sky", violet: "ico-violet", amber: "ico-peri",
  sky: "ico-royal", rose: "ico-rose", slate: "ico-slate",
};
/** One tile of a tile row (product types, filters): solid icon, label, big count and a small line. The same everywhere. */
export function Tile({ href, label, icon: Icon, tone = "indigo", count, sub, on }: { href: string; label: string; icon: LucideIcon; tone?: string; count: ReactNode; sub?: ReactNode; on?: boolean }) {
  return (
    <Link href={href} role="tab" aria-selected={on} className={cx("block rounded-2xl border bg-white px-2.5 py-2 transition hover:shadow-md", on ? "border-brand ring-2 ring-brand/25" : "border-line")}>
      <span className="flex items-center gap-2 text-sm font-semibold text-ink">
        <span className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full ico text-white", grad(tone, TILE_TONE, TILE_TONE.indigo))}><Icon className="h-3.5 w-3.5" strokeWidth={2.3} /></span>
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className="mt-1.5 block text-xl font-bold leading-none text-head tabular-nums">{typeof count === "string" || typeof count === "number" ? <CountUp value={count} /> : count}</span>
      {sub && <span className="mt-1 block truncate text-xs text-mute">{sub}</span>}
    </Link>
  );
}

export function Card({ title, actions, children, className, pad = true, icon, sub, info }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; icon?: ReactNode; sub?: ReactNode; info?: ReactNode }) {
  return (
    <section className={cx("card", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-line px-5 py-3 max-[479px]:px-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {icon && <span className="flex shrink-0 text-brand [&>svg]:h-[17px] [&>svg]:w-[17px]">{icon}</span>}
            <div className="min-w-0"><h2 className="flex min-w-0 items-center gap-1.5 text-lg font-extrabold tracking-[-.01em]"><span className="truncate">{title}</span>{info && <InfoTip title={typeof title === "string" ? title : "About this"}>{info}</InfoTip>}</h2>{sub && <div className="truncate text-xs text-mute">{sub}</div>}</div>
          </div>
          {actions && <div className="card-actions ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5">{actions}</div>}
        </div>
      )}
      <div className={pad ? "px-5 py-[18px] max-[479px]:p-3.5" : ""}>{children}</div>
    </section>
  );
}

/** KPI tile: soft icon tile, label, big number, optional change vs the previous period and a sparkline. */
export function Stat({ label, value, sub, icon, tone = "blue", change, spark, isNew, invert, href }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: string; change?: number | null; spark?: ReactNode; isNew?: boolean; invert?: boolean; href?: string }) {
  const body = (
    <div className={cx("card relative flex h-full items-start gap-3 overflow-hidden px-4 py-3.5", href && "transition-colors hover:border-brand hover:bg-[var(--primary-soft)]")}>
      {icon && <span className={cx("flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] [&>svg]:h-[18px] [&>svg]:w-[18px]", `tone-${toneKey(tone)}`)}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 pr-3 text-xs font-semibold text-mute"><span className="line-clamp-2 leading-snug">{label}</span>{isNew && <span className="shrink-0"><NewBadge /></span>}</div>
        <div className="mt-0.5 flex items-end justify-between gap-2">
          <div className="min-w-0 truncate whitespace-nowrap text-2xl font-extrabold leading-tight tracking-tight text-ink tabular-nums">{value}</div>
          {spark}
        </div>
        {(sub || change != null) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-mute">
            {change != null && (Number.isFinite(change) ? <span className={cx("chip px-2 py-0.5", (invert ? change <= 0 : change >= 0) ? "tone-green" : "tone-red")}>{change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}{change > 0 ? "+" : ""}{change}%</span> : <span className={cx("chip px-2 py-0.5", invert ? "tone-amber" : "tone-green")} title="Nothing in the period before">New</span>)}
            {sub && <span className="min-w-0 truncate">{sub}</span>}
          </div>
        )}
      </div>
      {/* Always in the same corner, so it never drops to a line of its own */}
      {href && <ChevronRight className="absolute right-2.5 top-3 h-3.5 w-3.5 text-mute transition group-hover/stat:translate-x-0.5 group-hover/stat:text-brand" />}
    </div>
  );
  return href ? <Link href={href} className="group/stat block h-full rounded-[14px]" title={`Open: ${label}`}>{body}</Link> : body;
}

/** Shown instead of a premium page on the free plan: what the feature does, locked, with the way to unlock it. */
export function Upgrade({ slug, feature, points = [] }: { slug: string; feature: string; points?: string[] }) {
  return (
    <div className="mx-auto mt-6 max-w-xl">
      <section className="card relative overflow-hidden p-6 text-center">
        <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full ico ico-royal opacity-10" />
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full ico ico-royal text-white"><Lock className="h-7 w-7" /></span>
        <h1 className="mt-3 text-xl font-bold text-ink">{feature} is a paid feature</h1>
        <p className="mt-1 text-sm text-copy">You are on the free plan: {FREE_LIMITS.contacts.toLocaleString("en-IN")} students, email sending without a plan cap and {FREE_LIMITS.pages} landing page{FREE_LIMITS.pages === 1 ? "" : "s"}. Choose a plan to unlock {feature.toLowerCase()} and everything else. It opens the moment your payment goes through.</p>
        {points.length > 0 && <ul className="mx-auto mt-3 max-w-sm space-y-1 text-left text-sm text-ink">{points.map((p) => <li key={p} className="flex gap-2"><Tick className="mt-0.5 h-4 w-4" />{p}</li>)}</ul>}
        <div className="mt-4 flex flex-wrap justify-center gap-2"><Link href={`/${slug}/billing`} className="btn-primary">See plans and upgrade</Link><Link href={`/${slug}`} className="btn">Back to dashboard</Link></div>
      </section>
    </div>
  );
}

/** How an option works, behind a small "i" placed right beside that option. Takes no extra line. */
export function Note({ children, title = "How it works", className }: { children: ReactNode; title?: string; className?: string }) {
  return <span className={cx("inline-flex shrink-0 align-middle", className)}><InfoTip title={title}>{children}</InfoTip></span>;
}

export const NewBadge = ({ children = "NEW" }: { children?: ReactNode }) => <span className="chip bg-[#c0265f] px-1.5 py-0 text-[9.5px] text-white">{children}</span>;
/** Percentage change; Infinity (shown as "New") when the period before was empty, null when both are empty. */
export const change = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 100) : now > 0 ? Infinity : null);

export function Empty({ title, desc, children }: { title: string; desc?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-9 text-center">
      <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full ico ico-royal text-white"><Inbox className="h-4 w-4" /></span>
      <div className="text-sm font-semibold text-ink">{title}</div>
      {desc && <p className="mt-0.5 max-w-sm text-sm text-mute">{desc}</p>}
      {children && <div className="mt-3 flex gap-2">{children}</div>}
    </div>
  );
}

export function Restricted({ what = "this area" }: { what?: string }) {
  return (
    <div className="card mx-auto mt-10 max-w-md px-6 py-9 text-center">
      <span className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full ico ico-peri text-white"><Lock className="h-4 w-4" /></span>
      <h1 className="text-lg">You do not have access to {what}</h1>
      <p className="mt-1 text-sm text-mute">Ask a workspace owner or admin to change your role if you need it.</p>
    </div>
  );
}

/** Tables scroll inside their own box so wide data never breaks the page on mobile. Columns can be resized, hidden and made compact. */
/** `sortLinks` (one per column, from lib/table-sort) makes a paged list sort on the server instead of only the rows on screen. */
export function Table({ head, children, empty, start, bulk, numbered, sortLinks }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode; start?: number; bulk?: Bulk; numbered?: boolean; sortLinks?: SortLink[] }) {
  return <DataTable head={head} empty={empty} start={start} bulk={bulk} numbered={numbered} sortLinks={sortLinks}>{children}</DataTable>;
}

type FieldBase = { label: string; hint?: string; wrap?: string };
export function Field({ label, hint, wrap, ...p }: FieldBase & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx("block", wrap)}>
      <span className="label"><LabelIcon text={label} />{label}{p.required && <span className="text-red-600"> *</span>}{hint && <> <InfoTip title={label}>{hint}</InfoTip></>}</span>
      <input {...p} className={cx("input", p.className)} />
    </label>
  );
}
export function Area({ label, hint, wrap, ...p }: FieldBase & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className={cx("block", wrap)}>
      <span className="label"><LabelIcon text={label} />{label}{p.required && <span className="text-red-600"> *</span>}{hint && <> <InfoTip title={label}>{hint}</InfoTip></>}</span>
      <textarea rows={4} {...p} className={cx("input", p.className)} />
    </label>
  );
}
export function Select({ label, hint, wrap, options, blank, ...p }: FieldBase & SelectHTMLAttributes<HTMLSelectElement> & { options: (string | [string | number, string])[]; blank?: string }) {
  return (
    <label className={cx("block", wrap)}>
      <span className="label"><LabelIcon text={label} />{label}{p.required && <span className="text-red-600"> *</span>}{hint && <> <InfoTip title={label}>{hint}</InfoTip></>}</span>
      <select {...p} className={cx("input", p.className)}>
        {blank !== undefined && <option value="">{blank}</option>}
        {options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o.replace(/_/g, " ")]; return <option key={v} value={v}>{l}</option>; })}
      </select>
    </label>
  );
}
/** Checkbox, or an on/off switch with `toggle`. Either way it posts its value only when on. */
export function Check({ label, toggle, ...p }: { label: ReactNode; toggle?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx("flex cursor-pointer gap-2.5 text-sm text-copy", toggle ? "items-center" : "items-start")}>
      <input type="checkbox" role={toggle ? "switch" : undefined} {...p} className={cx(toggle ? "switch" : "mt-px", p.className)} />
      <span>{label}{p.required && <span className="text-red-600"> *</span>}</span>
    </label>
  );
}

export function Meter({ label, used, limit, sub, mb }: { label: string; used: number; limit: number; sub?: string; mb?: boolean }) {
  const unlimited = limit >= 1_000_000_000; // UNLIMITED in lib/billing
  const pct = unlimited ? 0 : limit ? Math.min(100, Math.round((used / limit) * 100)) : used ? 100 : 0;
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="font-semibold text-ink">{label}</span><span>{mb ? fmtMb(used) : used.toLocaleString("en-IN")} / {unlimited ? "Unlimited" : mb ? fmtMb(limit) : limit.toLocaleString("en-IN")}</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cx("h-full rounded-full", pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
      {sub && <div className="hint">{sub}</div>}
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; a: number; b: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.a));
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(90px,30%)_1fr_auto] items-center gap-2 text-xs">
          <span className="truncate text-ink" title={r.label}>{r.label}</span>
          <span className="relative h-3.5 overflow-hidden rounded-full bg-gray-100">
            <span className="absolute inset-y-0 left-0 rounded-full bg-indigo-200" style={{ width: `${(r.a / max) * 100}%` }} />
            <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${(r.b / max) * 100}%` }} />
          </span>
          <span className="tabular-nums">{r.b}/{r.a} <span className="text-mute">({r.a ? Math.round((r.b / r.a) * 100) : 0}%)</span></span>
        </div>
      ))}
    </div>
  );
}

/** One tab of a tab row. `key` is what `active` is matched against (a page's `?tab=` value); it defaults to the href. */
export type TabItem = { key?: string; href: string; label: ReactNode; icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; extra?: ReactNode };
/**
 * The one tab row of the panel (sections of a page, lists of students, integrations, email places...). One active rule
 * everywhere: the item whose key equals `active` exactly, otherwise the first item. `size="sm"` is the smaller second row.
 * Icons are only the ones a page passes; none are picked from the words.
 */
export function Tabs({ items, active, label = "Sections", size = "md", className }: { items: TabItem[]; active?: string; label?: string; size?: "md" | "sm"; className?: string }) {
  const on = (items.find((i) => (i.key ?? i.href) === active) ?? items[0])?.href;
  const sm = size === "sm";
  return (
    <TabsNav className={cx(sm ? "sub-pills" : "seg-tabs", className)} label={label}>
      {items.map(({ key, href, label: l, icon: I, extra }) => (
        <Link key={key ?? href} href={href} aria-current={href === on ? "page" : undefined} className={sm ? "sub-pill" : "seg-tab"}>{I && <I aria-hidden />}{l}{extra}<LinkSpinner /></Link>
      ))}
    </TabsNav>
  );
}

export function Logo({ name = PRODUCT, color = "#1f3fb4", logo }: { name?: string; color?: string; logo?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark name={name} color={color} logo={logo} />
      <span className="truncate text-base font-bold tracking-tight text-ink">{name}</span>
    </span>
  );
}
export function LogoMark({ name = PRODUCT, color = "#1f3fb4", logo }: { name?: string; color?: string; logo?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (logo) return <img src={logo} alt="" className="h-8 w-8 max-w-none shrink-0 object-contain" />;
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white shadow-sm" style={{ background: color }}>{name.slice(0, 1).toUpperCase()}</span>;
}

/** Image field: shows the current image, lets you upload a new one or remove it. Posts `<name>_file`, `<name>` (kept value) and `<name>_clear`. */
export function ImagePick({ label, name, value, hint, wrap = "sm:col-span-2" }: { label: string; name: string; value?: string; hint?: string; wrap?: string }) {
  return (
    <div className={wrap}>
      <span className="label"><LabelIcon text={label} />{label}{hint && <> <InfoTip title={label}>{hint}</InfoTip></>}</span>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line p-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" className="h-12 w-12 rounded-xl bg-white object-contain ring-1 ring-line" /> : <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-gray-50 text-xs text-mute ring-1 ring-line">None</span>}
        <input type="hidden" name={name} value={value ?? ""} />
        <input type="file" name={`${name}_file`} aria-label={`Upload ${label}`} accept="image/png,image/jpeg,image/webp,image/x-icon" className="min-w-0 flex-1 text-sm file:mr-2 file:cursor-pointer file:rounded-full file:border file:border-line file:bg-white file:px-3 file:py-1 file:text-xs file:font-semibold file:text-ink" />
        {value && <Check name={`${name}_clear`} value="1" label="Remove" />}
      </div>
    </div>
  );
}

/** Lead score as Hot / Warm / Cold with the number. */
export function ScoreBadge({ score }: { score: number }) {
  const [l, t] = score >= 50 ? ["Hot", "red"] : score >= 25 ? ["Warm", "amber"] : ["Cold", "gray"];
  return <span title="Lead score: chance of buying soon, from demos, cancelled payments, test scores, email clicks and recency" className={cx("chip tabular-nums", `tone-${t}`)}>{l} · {score}</span>;
}

/** Section heading between cards, with the icon the page passes (none is picked from the words). */
export function SectionTitle({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  const text = typeof children === "string" ? children : Array.isArray(children) && typeof children[0] === "string" ? children[0] : "";
  return <h2 className="mb-3 mt-7 flex items-center gap-3 text-lg after:h-px after:min-w-6 after:flex-1 after:bg-accent/30"><span className="inline-flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface py-1.5 pl-2 pr-4 shadow-soft">{icon && <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full [&>svg]:h-4 [&>svg]:w-4", toneOf(text))}>{icon}</span>}<span className="min-w-0">{children}</span></span></h2>;
}

/** Applies the saved theme (light until the person picks another) before the panel paints, so dark mode never flashes white. See ThemeToggle. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");document.documentElement.dataset.theme=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"}catch(e){}` }} />;
}
