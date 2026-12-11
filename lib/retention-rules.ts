// Pure rules for automatic clean-up (no database), shared by the settings form, the daily sweep and the tests.
/** Ages a business can pick (days). 0 = keep for ever. */
export const RETENTION_DAYS = [0, 90, 180, 365, 730, 1095];
export type Retention = { bodies: number; emails: number; events: number };
/** Reads the form or stored value; anything not on the list means "keep for ever". The email log can never be cleared before its text. */
export function readRetention(v: Partial<Record<keyof Retention, unknown>>): Retention {
  const pick = (x: unknown) => (RETENTION_DAYS.includes(Number(x)) ? Number(x) : 0);
  const r = { bodies: pick(v.bodies), emails: pick(v.emails), events: pick(v.events) };
  if (r.emails && (!r.bodies || r.bodies > r.emails)) r.bodies = r.emails;
  return r;
}
