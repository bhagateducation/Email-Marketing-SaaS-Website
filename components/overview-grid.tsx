"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowUpRight, CheckCircle2, ChevronRight, Sparkles, TrendingDown, TrendingUp } from "@/components/ico";
import Link from "@/components/panel-link";
import { Count } from "@/components/count";
import type { DayActivity } from "@/lib/app-activity";

type Day = DayActivity & { date: string };
type Totals = DayActivity & { leads: number; enrollments: number; sent: number; clicks: number };
type Props = {
  days: Day[]; totals: Totals; previous: Totals; period: string; base: string; query: string;
  sources: { name: string; n: number }[]; allLeads: number;
  cohort: [number, number, number, number] | null;
  emailSales: { amount: string; count: number } | null;
  attention: [string, string, string][];
  access: { reports: boolean; email: boolean; leads: boolean; enrollments: boolean };
};
const colors = ["#1b4b85","#b45309","#1d7a4c","#17746e","#a32a2a","#64748b"];
const number = new Intl.NumberFormat("en-IN");
const n = (value: number) => number.format(value);
const pct = (value: number, total: number) => total ? Number((100 * value / total).toFixed(1)) + "%" : "—";
const date = (day: string) => Number(day.slice(8)) + " " + ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(day.slice(5,7))-1];

function Delta({ value, old, inverse = false }: { value: number; old: number; inverse?: boolean }) {
  if (!old && !value) return null;
  const change = old ? Math.round(100 * (value - old) / old) : null;
  const up = value > old;
  const label = change === null ? "New" : change === 0 ? "0%" : Math.abs(change) > 999 ? "999%+" : (change > 0 ? "+" : "−") + n(Math.abs(change)) + "%";
  const Arrow = change === null ? Sparkles : change === 0 ? null : up ? TrendingUp : TrendingDown;
  return <span className="ov-delta" data-result={change === 0 ? "same" : up !== inverse ? "good" : "bad"} data-dir={change === null ? "new" : up ? "up" : "down"}
    title={"Previous period · " + n(old)}>{Arrow && <Arrow className="h-3 w-3" />}{label}</span>;
}

function Title({ children, href, end }: { children: ReactNode; href?: string; end?: ReactNode }) {
  return <div className="ov-title">
    <h2>{href ? <Link href={href}>{children}<ArrowUpRight aria-hidden size={14}/></Link> : children}</h2>
    {end}
  </div>;
}

function Series({ days, field, color, bars = false }: {
  days: Day[]; field: keyof DayActivity; color: string; bars?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map(d => d[field]));
  const x = (i: number) => 2 + 296 * i / Math.max(1, days.length - 1);
  const y = (d: Day) => 94 - 86 * d[field] / max;
  const last = days.length - 1;
  const inspect = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0,Math.min(last,bars ? Math.floor(ratio*days.length) : Math.round(ratio*last))));
  };
  if (last < 0) return null;
  const index = Math.min(last, hover ?? last);
  const value = (d: Day) => (field === "revenue" ? "₹" : "") + n(d[field]);
  // Horizontal tangents stay within each adjacent pair's actual range.
  const path = days.map((d,i) => {
    if (!i) return "M2," + y(d);
    const mid = (x(i - 1) + x(i)) / 2;
    return "C" + mid + "," + y(days[i - 1]) + " " + mid + "," + y(d) + " " + x(i) + "," + y(d);
  }).join("");
  return <div className="ov-series" style={{ color }} tabIndex={0} role="slider"
    aria-label={field + " by day"} aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={index+1}
    aria-valuetext={date(days[index].date) + " · " + value(days[index])}
    onFocus={() => setHover(v => v ?? last)} onBlur={() => setHover(null)}
    onKeyDown={e => {
      if (!["ArrowLeft","ArrowRight","ArrowDown","ArrowUp","Home","End","Escape"].includes(e.key)) return;
      e.preventDefault();
      setHover(e.key === "Escape" ? null : e.key === "Home" ? 0 : e.key === "End" ? last :
        Math.min(last, Math.max(0, index + (["ArrowLeft","ArrowDown"].includes(e.key) ? -1 : 1))));
    }}
    onPointerDown={inspect} onPointerMove={inspect} onPointerLeave={e => { if (e.pointerType === "mouse") setHover(null); }}>
    {bars ? <div className="ov-bars">{days.map((d,i) => <span key={d.date}><i style={{ height: 100*d[field]/max+"%", opacity: hover === null || i === index ? 1 : .5 }}/></span>)}</div>
    : <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <pattern id={id+"dots"} width="3" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="2" r=".63" fill="currentColor" opacity=".42"/></pattern>
        <linearGradient id={id+"wash"} x1="0" x2="0" y1="0" y2="1"><stop stopColor="currentColor" stopOpacity=".18"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient>
      </defs>
      {[25,55,85].map(h => <line key={h} x1="0" x2="300" y1={h} y2={h} stroke="var(--border)" strokeDasharray="2 3" vectorEffect="non-scaling-stroke"/>)}
      <path d={path+"L298,100H2Z"} fill={"url(#"+id+"wash)"} />
      {field === "revenue" && <path d={path+"L298,100H2Z"} fill={"url(#"+id+"dots)"} />}
      <path d={path} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>
    </svg>}
    {!bars && <span className="ov-point" style={{ left:x(index)/3+"%",top:y(days[index])+"%" }}/>}
    {hover !== null && <span className="ov-tip" style={{ left:"clamp(66px," + (bars ? (index+.5)*100/days.length : x(index)/3) + "%,100% - 66px)" }}>
      {date(days[index].date)} · {value(days[index])}</span>}
    <div className="ov-axis"><span>{date(days[0].date)}</span><span>{date(days[last].date)}</span></div>
  </div>;
}

function Timeline({ days }: { days: Day[] }) {
  const [selected, select] = useState<number | null>(null);
  const i = Math.min(selected ?? days.length-1,days.length-1);
  if (i < 0) return null;
  const rows = [["Signups","signups","#1b4b85"],["Orders","purchases","#1d7a4c"],["Cancelled","cancelled","#b45309"]] as const;
  const day = days[i];
  return <div className="ov-timeline">
    <Title end={<b>{date(day.date)}</b>}>Daily activity</Title>
    <div className="ov-lanes">
      {rows.map(([label,field,color]) => {
        const max = Math.max(1,...days.map(d=>d[field]));
        return <div key={field} className="ov-lane">
          <span>{label}</span>
          <div>{days.map((d,j) => <i key={d.date} style={{backgroundColor:d[field] ? color : "var(--line)",opacity:d[field] ? .22+.78*d[field]/max : 1}} data-selected={i===j||undefined} />)}
          </div><b>{n(day[field])}</b>
        </div>;
      })}
      <input aria-label="Inspect daily activity" type="range" min={0} max={days.length-1} value={i}
        aria-valuetext={date(day.date)+", "+day.signups+" signups, "+day.purchases+" orders, "+day.cancelled+" cancelled"}
        onChange={e=>select(Number(e.target.value))}
        onPointerMove={e=>{
          if (e.pointerType !== "mouse") return;
          const rect=e.currentTarget.getBoundingClientRect();
          select(Math.max(0,Math.min(days.length-1,Math.floor(days.length*(e.clientX-rect.left)/rect.width))));
        }}/>
    </div>
    <div className="ov-axis"><span>{date(days[0].date)}</span><span>{date(days.at(-1)!.date)}</span></div>
  </div>;
}

export function OverviewGrid({ days, totals: t, previous: p, period, base, query, sources, allLeads, cohort, attention, emailSales, access: a }: Props) {
  const leads = a.leads ? base + "/leads?" + query : undefined;
  const analytics = a.reports ? base + "/appx-analytics" : undefined;
  const enrollments = a.enrollments ? base + "/enrollments?" + query : analytics;
  const metrics = [
    ["New leads","leads",leads],["Enrollments","enrollments",enrollments],
    ["Emails sent","sent",a.email ? base+"/emails?tab=log&status=sent&"+query : undefined],
    ["Email clicks","clicks",a.email ? base+"/emails?tab=log&status=clicked&"+query : undefined],
  ] as const;
  const [expanded, expand] = useState(false);
  const mix = sources.slice(0,expanded ? sources.length : 4);
  const other = t.leads - mix.reduce((acc,r)=>acc+r.n,0);
  if (other>0) mix.push({name:"Other",n:other});
  const ratio = cohort?.[0] ? 100 * cohort[3] / cohort[0] : 0;
  const delta = (key: keyof Totals) => <Delta value={t[key]} old={p[key]} inverse={key==="cancelled"}/>;
  return <div className="ov-shell">
    <div className="ov-grid" data-reports={a.reports} data-leads={a.leads}>
      {a.reports && <section className="card ov-revenue">
        <Title href={analytics} end={delta("revenue")}>App sales</Title>
        <strong className="ov-big"><Count value={t.revenue} prefix="₹" /></strong>
        <div className="ov-caption"><Count value={t.purchases} /> purchases · {period} · before refunds</div>
        <Series days={days} field="revenue" color="var(--ov-blue)" />
      </section>}
      <section className="card ov-summary">
        <Title end={<span className="ov-period">{period}</span>}>Activity</Title>
        <div className="ov-rows">{metrics.map(([title,key,url])=>{
          const row=<><span>{title}</span><b><Count value={t[key]} /></b>{delta(key)}</>;
          return url ? <Link key={key} href={url}>{row}</Link> : <div key={key}>{row}</div>;
        })}</div>
        <div className="ov-caption">{n(allLeads)} total leads</div>
      </section>
      {a.reports && <section className="card ov-signups">
        <Title href={a.leads ? base+"/leads?source=appx_signup&"+query : analytics} end={delta("signups")}>App signups</Title>
        <strong className="ov-num"><Count value={t.signups} /></strong>
        <Series days={days} field="signups" color="var(--ov-plum)"/>
      </section>}
      {cohort && <section className="card ov-funnel">
        <Title href={leads} end={<span className="ov-period">{period}</span>}>New lead activity</Title>
        <div className="ov-funnel-list">{["Leads added","Emailed","Clicked","Enrolled"].map((label,i)=><div key={label}>
          <span>{label}</span><div><i style={{width:100*cohort[i]/Math.max(cohort[0],1)+"%",background:colors[i]}}/></div><b>{n(cohort[i])}</b>
        </div>)}</div>
        <p className="ov-caption">Each lead counted once per action.</p>
      </section>}
      {cohort && <section className="card ov-convert">
        <Title href={enrollments}>Lead conversion</Title>
        <div className="ov-conversion">
          <span className="ov-ring" style={{background:"conic-gradient(var(--ov-lime) "+ratio+"%,var(--line) 0)"}}><b>{pct(cohort[3],cohort[0])}</b></span>
          <div><div><b>{n(cohort[3])}</b>Enrolled</div><div><b>{n(cohort[0]-cohort[3])}</b>Remaining</div></div>
        </div>
        <div className="ov-caption">Of leads added this period</div>
      </section>}
      {a.reports && <section className="card ov-orders">
        <Title href={enrollments} end={delta("purchases")}>App purchases</Title>
        <strong className="ov-num"><Count value={t.purchases} /></strong>
        <Series days={days} field="purchases" bars color="var(--ov-aqua)"/>
      </section>}
      {a.leads && <section className="card ov-source">
        <Title href={leads} end={<b>{n(t.leads)}</b>}>Lead sources</Title>
        {mix.length ? <>
          <div className="ov-mix">{mix.map((r,i)=><i key={i} style={{flex:r.n,background:colors[i]}} />)}</div>
          <div className="ov-sources">{mix.map((r,i)=><div key={i}><i style={{background:colors[i]}}/><span title={r.name}>{r.name}</span><b>{n(r.n)}</b><span>{pct(r.n,t.leads)}</span></div>)}</div>
          {sources.length>4 && <button className="ov-more" type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded ? "Show fewer" : "View all sources"}</button>}
        </> : <p className="ov-caption">No new leads in this period.</p>}
      </section>}
      <section className="card ov-follow">
        <Title>Follow-up</Title>
        {a.reports && <div className="ov-risk">
          {a.leads ? <Link href={base+"/leads?smart=cancelled_not_bought&"+query}>Cancelled payments</Link> : <span>Cancelled payments</span>}
          <b><Count value={t.cancelled} /></b>{delta("cancelled")}
        </div>}
        {emailSales && <Link className="ov-risk" href={base+"/sales?"+query} title={n(emailSales.count)+" purchases after an email click"}><span>Sales from email</span><b>{emailSales.amount}</b></Link>}
        {attention.length ? attention.map(([text,href,action])=><Link key={href} href={href} className="ov-task" title={action}><i/>{text}<ChevronRight aria-hidden size={14}/></Link>)
          : <div className="ov-cleared"><CheckCircle2 size={15}/>No pending alerts</div>}
      </section>
      {a.reports && <section className="card ov-trace"><Timeline days={days}/></section>}
    </div>
  </div>;
}
