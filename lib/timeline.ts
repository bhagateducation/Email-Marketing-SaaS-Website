// A student's activity timeline (student profile): the kinds of events, the filter chips, and grouping by day. Pure: no database here.

/** The filter chips, in this order (?kind=). "other" events (notes, tests, edits) show under All only. */
export const TIMELINE_KINDS = ["signup", "video", "demo", "purchase", "email", "whatsapp", "call"] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number] | "other";
export const KIND_LABEL: Record<TimelineKind, string> = { signup: "Signups", video: "Videos", demo: "Demo leads", purchase: "Purchases", email: "Emails", whatsapp: "WhatsApp", call: "Calls", other: "Other" };

export type TimelineEvent = { kind: TimelineKind; at: Date; title: string; detail?: string; amount?: number };

/**
 * The timeline kind of a stored activity (lead_activities.type). Returns null for activities shown from their own table instead:
 * purchases come from enrollments (with the amount), so "appx.purchase" and "enrolled" would only repeat them.
 */
export function activityKind(type: string): TimelineKind | null {
  switch (type) {
    case "appx.signup": case "lead.created": case "form.submitted": return "signup";
    case "appx.demo": return "demo";
    case "appx.video": return "video";
    case "appx.payment_cancelled": case "appx.refund": return "purchase";
    case "appx.purchase": case "enrolled": return null;
    default: return "other";
  }
}

export const kindParam = (v: string | undefined): (typeof TIMELINE_KINDS)[number] | null => ((TIMELINE_KINDS as readonly string[]).includes(v ?? "") ? (v as (typeof TIMELINE_KINDS)[number]) : null);

/** The chip kinds that have at least one event, in chip order, with how many. */
export function kindsPresent(events: TimelineEvent[]): { kind: (typeof TIMELINE_KINDS)[number]; n: number }[] {
  return TIMELINE_KINDS.map((kind) => ({ kind, n: events.filter((e) => e.kind === kind).length })).filter((k) => k.n > 0);
}

/** Events grouped by calendar day in the timezone, newest day first and newest event first within a day. */
export function byDay(events: TimelineEvent[], tz: string): { day: string; events: TimelineEvent[] }[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const days = new Map<string, TimelineEvent[]>();
  for (const e of [...events].sort((a, b) => +b.at - +a.at)) {
    const d = fmt.format(e.at), list = days.get(d);
    if (list) list.push(e); else days.set(d, [e]);
  }
  return [...days].map(([day, evs]) => ({ day, events: evs }));
}
