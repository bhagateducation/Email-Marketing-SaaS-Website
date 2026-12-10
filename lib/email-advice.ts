// What to do next for email, worked out from the panel's own numbers. Pure, so tests run it directly.
export type EmailFacts = { sent: number; opened: number; clicked: number; failed: number; retry: number; used: number; limit: number; waiting: number; halted: boolean;
  audience?: { key: string; label: string; mailable: number; recent: number } | null };
export type Advice = { key: string; tone: "red" | "orange" | "green" | "blue"; title: string; detail: string; act: "retry" | "failed" | "settings" | "switch" | "draft" | "clicks" };
const n = (v: number) => v.toLocaleString("en-IN");
const share = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Most urgent first, four at most. Rates are judged only from 100 emails up: below that one student changes everything. */
export function emailAdvice(f: EmailFacts): Advice[] {
  const out: Advice[] = [], tried = f.sent + f.failed, bad = share(f.failed, tried), clicks = share(f.clicked, f.sent);
  if (f.halted) out.push({ key: "off", tone: "red", act: "switch", title: "Email sending is switched off", detail: "No student gets an email, not even payment reminders, until you switch it on." });
  if (tried >= 100 && bad >= 5) out.push({ key: "bounce", tone: "red", act: "failed", title: `${bad}% of emails did not arrive`, detail: "Over 5%, Gmail and others start to put your emails in spam. Archive addresses that do not exist and correct the ones you know." });
  if (f.limit && !f.halted && f.waiting > Math.max(0, f.limit - f.used)) out.push({ key: "quota", tone: "orange", act: "settings", title: "Today's quota will not cover the queue", detail: `${n(f.waiting)} emails wait and ${n(Math.max(0, f.limit - f.used))} are left for today. The rest go out tomorrow.` });
  if (f.retry > 0) out.push({ key: "retry", tone: "orange", act: "retry", title: `${n(f.retry)} failed emails can be sent again`, detail: "The address was not refused, so a second try can reach these students." });
  if (f.audience && f.audience.mailable - f.audience.recent > 0) out.push({ key: "audience", tone: "green", act: "draft", title: `Email “${f.audience.label}” next`, detail: `${n(f.audience.mailable - f.audience.recent)} students in this group got no email in the last 3 days. You get a ready draft; nothing is sent until you press Send.` });
  if (f.sent >= 100 && clicks < 2) out.push({ key: "clicks", tone: "blue", act: "clicks", title: `Only ${clicks}% of emails were clicked`, detail: "Put one clear button near the top and say what the student gets. Sales come after a click." });
  return out.slice(0, 4);
}

/** The audiences most likely to buy, best first. */
const BEST = ["cancelled_not_bought", "hot_score_not_bought", "hot_not_bought", "demo_not_bought", "high_score_not_bought", "signup_not_bought"];
export function bestAudience(rows: { key: string; def: { label: string }; mailable: number; recent: number }[]) {
  const r = BEST.map((k) => rows.find((x) => x.key === k)).find((x) => x && x.mailable > x.recent);
  return r ? { key: r.key, label: r.def.label, mailable: r.mailable, recent: r.recent } : null;
}
