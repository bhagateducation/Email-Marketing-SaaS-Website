// Plan limits that pages show as text. No database imports, so any component (server or client) can use them.
/** storage is in MB. */
export type Limits = { contacts: number; seats: number; sends: number; pages: number; workflows: number; storage: number };
/** What a workspace without a live subscription may use: enough to try the panel, not to run on it. */
export const FREE_LIMITS: Limits = { contacts: 100, seats: 1, sends: 1_000_000_000, pages: 1, workflows: 0, storage: 100 };
