// An automation in a few words: "1 day", "Email", "Not bought yet"… Pure: no DB, no React.
export type Bit = { t: "email" | "wait" | "check" | "do"; label: string };
type Lite = { type: string; mode?: string; amount?: number; unit?: string; days?: number; time?: string; hours?: number; field?: string; op?: string; value?: string; tag?: string; status?: string };

const count = (v: number, unit: string) => `${v} ${unit.replace(/s$/, "")}${v === 1 ? "" : "s"}`;
/** "2 days", "Day 1, 06:00", "at 09:00", "24 hours before". */
export function waitText(s: Lite): string {
  if (s.mode === "day_at") return `Day ${s.days ?? 1}, ${s.time ?? ""}`.replace(/, $/, "");
  if (s.mode === "until_time") return `At ${s.time ?? "09:00"}`;
  if (s.mode === "before_event") { const h = Number(s.hours ?? 0); return h && h % 24 === 0 ? `${count(h / 24, "days")} before` : `${count(h, "hours")} before`; }
  return count(Number(s.amount ?? 1), s.unit ?? "days");
}
export function checkText(s: Lite): string {
  const not = s.op === "is_not";
  if (s.field === "enrolled") return (s.value !== "no") !== not ? "Has bought" : "Not bought yet";
  if (s.field === "tag") return `${not ? "No tag" : "Tag"} ${s.value ?? ""}`.trim();
  return `${not ? "Not" : "Is"} ${s.value ?? ""}`.trim();
}
/** One step as a chip. */
export function bitOf(s: Lite): Bit {
  if (s.type === "email") return { t: "email", label: "Email" };
  if (s.type === "delay") return { t: "wait", label: waitText(s) };
  if (s.type === "condition") return { t: "check", label: checkText(s) };
  return { t: "do", label: s.type === "tag" ? `Tag ${s.tag ?? ""}`.trim() : `Mark ${s.status ?? ""}`.trim() };
}
export const flowOf = (steps: Lite[]): Bit[] => steps.map(bitOf);

/**
 * How long after the start each step happens, as far as fixed waits tell: "Straight away", "After 1 day", "After 3 days 2 hours".
 * null once a wait depends on a clock time or an event date, because then it differs for every student.
 */
export function startsAfter(steps: Lite[]): (string | null)[] {
  let min: number | null = 0;
  return steps.map((s) => {
    const at = min;
    if (s.type === "delay") min = min == null || (s.mode && s.mode !== "for") ? null : min + Number(s.amount ?? 1) * (s.unit === "minutes" ? 1 : s.unit === "hours" ? 60 : 1440);
    if (at == null) return null;
    if (!at) return "Straight away";
    const d = Math.floor(at / 1440), h = Math.floor((at % 1440) / 60), m = at % 60;
    return "After " + [d && count(d, "days"), h && count(h, "hours"), !d && m && count(m, "minutes")].filter(Boolean).join(" ");
  });
}

/** Rebuilds the light steps from the JSON arrays the list query reads, so a list of 40 automations never loads their email bodies. */
export function liteSteps(types: string[], f: { mode?: string[]; amount?: number[]; unit?: string[]; days?: number[]; time?: string[]; hours?: number[]; field?: string[]; op?: string[]; value?: string[]; tag?: string[]; status?: string[] }): Lite[] {
  const at: Record<string, number> = {}, next = (k: keyof typeof f) => (f[k] ?? [])[(at[k] = (at[k] ?? -1) + 1)] as never;
  return types.map((type) => {
    if (type === "delay") {
      const mode = next("mode") ?? "for";
      return mode === "for" ? { type, mode, amount: next("amount"), unit: next("unit") } : mode === "day_at" ? { type, mode, days: next("days"), time: next("time") } : mode === "until_time" ? { type, mode, time: next("time") } : { type, mode, hours: next("hours") };
    }
    if (type === "condition") return { type, field: next("field"), op: next("op"), value: next("value") };
    if (type === "tag") return { type, tag: next("tag") };
    if (type === "status") return { type, status: next("status") };
    return { type };
  });
}
