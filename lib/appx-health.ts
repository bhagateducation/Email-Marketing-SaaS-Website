import type { AppxEvent } from "./appx-map";

export type Check = "OK" | "Warning" | "Down" | "Waiting";
export type Delivery = { last: Date | null; lastBad: Date | null; received: number; rejected: number; priorWeek: number };

/** Alert on delivery silence for recurring activity only. An occasional refund or
 * unpublished class does not imply an outage. Missing history means unverified. */
export function deliveryCheck(event: AppxEvent, row: Delivery, now = Date.now()): { state: Check; detail: string } {
  if (row.rejected && row.lastBad && (!row.last || +row.lastBad > +row.last))
    return { state: "Down", detail: "Latest delivery rejected" };
  if (!row.last) return { state: "Waiting", detail: "No activity yet" };
  const hours = event.startsWith("test-") ? 6 : event === "payment-cancelled" ? 24 :
    ["signup", "purchase", "demo-lead", "video-watched", "contact"].includes(event) ? 3 : null;
  if (hours && now - +row.last >= hours * 36e5) return { state: "Down", detail: `Quiet for ${hours}h or longer` };
  if (row.rejected) return { state: "Warning", detail: `${row.rejected.toLocaleString("en-IN")} rejected in 24h` };
  if (hours && row.received < row.priorWeek / 7 * 0.4) return { state: "Warning", detail: "Below 40% of daily average" };
  return { state: "OK", detail: "Received" };
}

export function failureCheck(sent: number, failed: number): Check {
  if (!sent && !failed) return "Waiting";
  const rate = failed / (sent + failed);
  return rate >= 0.1 ? "Down" : rate >= 0.03 ? "Warning" : "OK";
}
