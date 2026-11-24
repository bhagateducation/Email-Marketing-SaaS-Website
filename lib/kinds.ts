// Browser-safe product types (no Node imports), so client components can use them.
export type CourseKind = "course" | "test" | "digital" | "other";
/** Product types: tiles, filters and automations are separated by these. "other" is set by hand on a course. */
export const KINDS: [CourseKind, string][] = [["course", "Courses"], ["test", "Test series"], ["digital", "Digital products"], ["other", "Other"]];

/** Social icons for the email footer. The key is the icon file in /email-icons/<key>.png. */
export const SOCIALS: [string, string][] = [["facebook", "Facebook"], ["instagram", "Instagram"], ["youtube", "YouTube"], ["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["x", "X (Twitter)"], ["linkedin", "LinkedIn"], ["website", "Website or other link"]];
export type Foot = { tagline?: string; copy?: string; note?: string; contact?: boolean; links?: { label: string; url: string }[]; socials?: { k: string; url: string }[] };
